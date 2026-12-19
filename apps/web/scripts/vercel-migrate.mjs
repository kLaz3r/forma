import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

// On Vercel, apply committed database migrations before building so deploys
// never serve code that expects schema changes the database does not have yet.
if (process.env.VERCEL === "1") {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
  const result = spawnSync("pnpm", ["--filter", "@forma/db", "db:migrate"], {
    cwd: repoRoot,
    stdio: "inherit",
    env: process.env,
  });
  if (result.error) {
    console.error("[vercel-migrate] failed to run migrations:", result.error);
    process.exit(1);
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}
