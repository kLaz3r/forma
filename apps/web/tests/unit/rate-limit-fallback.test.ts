import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  execute: vi.fn(),
}));

vi.mock("@/lib/server/db", () => ({
  getDb: () => ({ execute: mocks.execute }),
}));

import { ApiError } from "@/lib/server/api";
import { enforceRateLimit } from "@/lib/server/rate-limit";

describe("rate limiter fallback", () => {
  it("enforces an in-process window when the shared store is unavailable", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.execute.mockRejectedValue(new Error("database down"));
    const key = `fallback-test:${Date.now()}:${Math.random()}`;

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
    errorSpy.mockRestore();
  });
});
