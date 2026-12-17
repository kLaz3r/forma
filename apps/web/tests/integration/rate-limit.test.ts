import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { rateLimits } from "@forma/db";
import { ApiError } from "@/lib/server/api";
import { getDb } from "@/lib/server/db";
import { enforceRateLimit, resetRateLimits } from "@/lib/server/rate-limit";
import { resetDatabase } from "./helpers";

beforeAll(async () => {
  await resetDatabase();
});

describe("shared rate limiter", () => {
  it("enforces a fixed window through the database", async () => {
    const key = `rate-limit-test:${Date.now()}`;
    await resetRateLimits();

    await enforceRateLimit(key, { limit: 2, windowMs: 60_000 });
    await enforceRateLimit(key, { limit: 2, windowMs: 60_000 });

    let caught: unknown = null;
    try {
      await enforceRateLimit(key, { limit: 2, windowMs: 60_000 });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(ApiError);
    if (caught instanceof ApiError) {
      expect(caught.status).toBe(429);
      expect(caught.code).toBe("RATE_LIMITED");
      expect(Number(caught.headers?.["Retry-After"])).toBeGreaterThan(0);
    }

    const db = getDb();
    const rows = await db.select().from(rateLimits).where(eq(rateLimits.key, key));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.count).toBe(3);

    // Simulate the window expiring: the next request starts a fresh counter.
    await db
      .update(rateLimits)
      .set({ resetAt: new Date(Date.now() - 1_000) })
      .where(eq(rateLimits.key, key));
    await enforceRateLimit(key, { limit: 2, windowMs: 60_000 });
    const afterReset = await db.select().from(rateLimits).where(eq(rateLimits.key, key));
    expect(afterReset[0]?.count).toBe(1);

    await resetRateLimits();
    const cleared = await db.select().from(rateLimits);
    expect(cleared).toHaveLength(0);
  });
});
