import { existsSync } from "node:fs";
import { createDb } from "../client";
import { runMigrations } from "../migrate";

for (const file of ["../../../.env", "../../.env", ".env"]) {
  if (existsSync(file)) {
    try {
      process.loadEnvFile(file);
    } catch {
      // ignore — env may already be provided
    }
    break;
  }
}

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set. Copy .env.example to .env first.");
  process.exit(1);
}

const { db, pool } = createDb(url, { max: 1 });
try {
  await runMigrations(db);
  console.log("Migrations applied.");
} finally {
  await pool.end();
}
