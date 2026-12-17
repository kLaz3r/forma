/**
 * Development helper: drops and recreates the public schema of the database
 * pointed to by DATABASE_URL, then re-applies all migrations.
 * Refuses to run when NODE_ENV=production.
 */
import { existsSync } from "node:fs";
import { sql } from "drizzle-orm";
import { createDb } from "../client";
import { runMigrations } from "../migrate";

for (const file of ["../../../.env", "../../.env", ".env"]) {
  if (existsSync(file)) {
    try {
      process.loadEnvFile(file);
    } catch {
      // ignore
    }
    break;
  }
}

if (process.env.NODE_ENV === "production") {
  console.error("Refusing to reset the database in production.");
  process.exit(1);
}

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set.");
  process.exit(1);
}

const { db, pool } = createDb(url, { max: 1 });
try {
  await db.execute(sql`drop schema if exists drizzle cascade`);
  await db.execute(sql`drop schema if exists public cascade`);
  await db.execute(sql`create schema public`);
  await runMigrations(db);
  console.log("Database reset and migrations applied.");
} finally {
  await pool.end();
}
