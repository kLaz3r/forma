/**
 * Removes stored image assets that are no longer referenced by any image
 * element in their board's persisted Yjs document.
 *
 *   pnpm --filter @forma/web cleanup:assets [--dry-run] [--grace-hours=24] [--board=<uuid>]
 *
 * Intended to run on a schedule (e.g. nightly cron). Assets younger than the
 * grace period are skipped so uploads mid-flight are never removed.
 */
import { existsSync } from "node:fs";
import { createDb } from "@forma/db";
import { cleanupOrphanedAssets } from "../src/features/boards/server/asset-cleanup";

for (const file of ["../../.env", ".env"]) {
  if (existsSync(file)) {
    try {
      process.loadEnvFile(file);
    } catch {
      // env already provided
    }
    break;
  }
}

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const graceArg = args.find((arg) => arg.startsWith("--grace-hours="));
const boardArg = args.find((arg) => arg.startsWith("--board="));
const graceHours = graceArg ? Number.parseInt(graceArg.split("=")[1] ?? "", 10) : 24;
const boardId = boardArg?.split("=")[1];

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("DATABASE_URL is not set.");
  process.exit(1);
}

async function main(): Promise<void> {
  const { db, pool } = createDb(databaseUrl as string, { max: 1 });
  try {
    const result = await cleanupOrphanedAssets(db, {
      dryRun,
      ...(Number.isFinite(graceHours) ? { graceHours } : {}),
      ...(boardId ? { boardId } : {}),
    });
    console.log(
      JSON.stringify(
        {
          dryRun,
          scanned: result.scanned,
          referenced: result.referenced,
          [dryRun ? "wouldDelete" : "deleted"]: result.candidates.length,
          freedBytes: dryRun
            ? result.candidates.reduce((sum, item) => sum + item.sizeBytes, 0)
            : result.freedBytes,
          candidates: dryRun ? result.candidates : undefined,
        },
        null,
        2,
      ),
    );
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
