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

/**
 * Fixed-window rate limiter backed by the shared `rate_limits` table in
 * Postgres. Counters are updated atomically with a single upsert so limits
 * hold across any number of web instances. Expired rows are cleaned up
 * opportunistically.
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
      const retryAfter = Math.max(1, Math.ceil((resetAt.getTime() - now.getTime()) / 1000));
      throw new ApiError(429, "RATE_LIMITED", RATE_LIMITED_MESSAGE, {
        headers: { "Retry-After": String(retryAfter) },
      });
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
    // If the shared limiter store is unavailable, fail open rather than
    // turning every request into a 500 while the database is unhealthy.
    console.error("[rate-limit] shared store unavailable:", error);
  }
}

/** Clears all counters (used by tests). */
export async function resetRateLimits(): Promise<void> {
  await getDb().execute(sql`delete from rate_limits`);
}
