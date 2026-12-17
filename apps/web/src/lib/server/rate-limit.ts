import { ApiError } from "./api";

interface Bucket {
  count: number;
  resetAt: number;
}

interface RateLimitGlobal {
  __formaRateLimit?: Map<string, Bucket>;
}

const globalForRateLimit = globalThis as unknown as RateLimitGlobal;

function buckets(): Map<string, Bucket> {
  if (!globalForRateLimit.__formaRateLimit) {
    globalForRateLimit.__formaRateLimit = new Map();
  }
  return globalForRateLimit.__formaRateLimit;
}

export interface RateLimitOptions {
  limit: number;
  windowMs: number;
}

/**
 * Simple in-memory fixed-window rate limiter. Good enough for a single web
 * instance; swap for a shared store (e.g. Postgres/Redis) when scaling out.
 */
export function enforceRateLimit(key: string, options: RateLimitOptions): void {
  const store = buckets();
  const now = Date.now();
  if (store.size > 5_000) {
    for (const [bucketKey, bucket] of store) {
      if (bucket.resetAt <= now) store.delete(bucketKey);
    }
  }
  const existing = store.get(key);
  if (!existing || existing.resetAt <= now) {
    store.set(key, { count: 1, resetAt: now + options.windowMs });
    return;
  }
  existing.count += 1;
  if (existing.count > options.limit) {
    const retryAfter = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
    throw new ApiError(429, "RATE_LIMITED", "Too many requests. Please slow down and try again shortly.", {
      headers: { "Retry-After": String(retryAfter) },
    });
  }
}

export function resetRateLimits(): void {
  buckets().clear();
}
