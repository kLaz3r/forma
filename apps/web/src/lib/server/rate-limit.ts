import { sql } from "drizzle-orm";
import { ApiError } from "./api";
import { getDb } from "./db";

export interface RateLimitOptions {
  limit: number;
  windowMs: number;
}

let callsSinceCleanup = 0;
const CLEANUP_EVERY = 200;

const RATE_LIMITED_MESSAGE = "Too many requests. Please slow down and try again shortly.";

/** Per-process fallback window used only when Postgres is unreachable. */
interface LocalBucket {
  count: number;
  resetAt: number;
}

const localBuckets = new Map<string, LocalBucket>();
const LOCAL_BUCKET_CAP = 10_000;

function checkLocalBucket(key: string, options: RateLimitOptions, now: number): void {
  if (localBuckets.size >= LOCAL_BUCKET_CAP) {
    for (const [bucketKey, bucket] of localBuckets) {
      if (bucket.resetAt <= now) localBuckets.delete(bucketKey);
      if (localBuckets.size < LOCAL_BUCKET_CAP / 2) break;
    }
    // Still full: evict the oldest insertion to keep memory bounded.
    if (localBuckets.size >= LOCAL_BUCKET_CAP) {
      const first = localBuckets.keys().next().value;
      if (first !== undefined) localBuckets.delete(first);
    }
  }
  const existing = localBuckets.get(key);
  if (!existing || existing.resetAt <= now) {
    localBuckets.set(key, { count: 1, resetAt: now + options.windowMs });
    return;
  }
  existing.count += 1;
  if (existing.count > options.limit) {
    const retryAfter = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
    throw new ApiError(429, "RATE_LIMITED", RATE_LIMITED_MESSAGE, {
      headers: { "Retry-After": String(retryAfter) },
    });
  }
}

function tooManyResponse(resetAt: Date, now: number): ApiError {
  const retryAfter = Math.max(1, Math.ceil((resetAt.getTime() - now) / 1000));
  return new ApiError(429, "RATE_LIMITED", RATE_LIMITED_MESSAGE, {
    headers: { "Retry-After": String(retryAfter) },
  });
}

/**
 * Fixed-window rate limiter backed by the shared `rate_limits` table in
 * Postgres. Counters are updated atomically with a single upsert so limits
 * hold across any number of web instances. Expired rows are cleaned up
 * opportunistically.
 *
 * If the shared store is unavailable, a bounded in-process limiter keeps
 * requests protected on this instance instead of failing fully open.
 */
export async function enforceRateLimit(key: string, options: RateLimitOptions): Promise<void> {
  const db = getDb();
  const now = new Date();
  const windowReset = new Date(now.getTime() + options.windowMs);

  try {
    const result = await db.execute<{ count: number; reset_at: Date | string }>(sql`
      insert into rate_limits (key, count, reset_at)
      values (${key}, 1, ${windowReset})
      on conflict (key) do update set
        count = case when rate_limits.reset_at <= ${now} then 1 else rate_limits.count + 1 end,
        reset_at = case
          when rate_limits.reset_at <= ${now} then ${windowReset}
          else rate_limits.reset_at
        end
      returning count, reset_at
    `);
    const row = result.rows[0];
    if (row && row.count > options.limit) {
      const resetAt = row.reset_at instanceof Date ? row.reset_at : new Date(row.reset_at);
      throw tooManyResponse(resetAt, now.getTime());
    }

    callsSinceCleanup += 1;
    if (callsSinceCleanup >= CLEANUP_EVERY) {
      callsSinceCleanup = 0;
      try {
        await db.execute(sql`delete from rate_limits where reset_at <= ${now}`);
      } catch {
        // Cleanup is best-effort; the next window will try again.
      }
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    console.error("[rate-limit] shared store unavailable, using local fallback:", error);
    checkLocalBucket(key, options, now.getTime());
  }
}

/** Clears all counters (used by tests). */
export async function resetRateLimits(): Promise<void> {
  localBuckets.clear();
  await getDb().execute(sql`delete from rate_limits`);
}
