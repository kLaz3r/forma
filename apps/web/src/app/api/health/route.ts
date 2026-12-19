import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/server/db";
import { getErrorCounters, getUptimeSeconds } from "@/lib/server/logger";

export const dynamic = "force-dynamic";

/**
 * Liveness/readiness probe. Verifies the database connection with a short
 * timeout and reports process uptime plus recent error counters.
 */
export async function GET(): Promise<NextResponse> {
  const started = Date.now();
  let databaseOk = false;
  let databaseError: string | undefined;
  try {
    await Promise.race([
      getDb().execute(sql`select 1`),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("database health check timed out")), 3_000),
      ),
    ]);
    databaseOk = true;
  } catch (error) {
    databaseError = error instanceof Error ? error.message : "unknown error";
  }
  const body = {
    status: databaseOk ? "ok" : "degraded",
    service: "forma-web",
    release: process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.npm_package_version ?? "dev",
    uptimeSeconds: getUptimeSeconds(),
    checks: {
      database: {
        ok: databaseOk,
        latencyMs: Date.now() - started,
        ...(databaseError ? { error: databaseError } : {}),
      },
    },
    errors: getErrorCounters(),
    timestamp: new Date().toISOString(),
  };
  return NextResponse.json(body, {
    status: databaseOk ? 200 : 503,
    headers: { "Cache-Control": "no-store" },
  });
}
