import { drizzle } from "drizzle-orm/node-postgres";
import { Pool, type PoolClient, type PoolConfig } from "pg";
import * as schema from "./schema";

export interface CreateDbOptions {
  max?: number;
  connectionTimeoutMillis?: number;
  /** Called when an idle client errors (e.g. database restarted). */
  onPoolError?: (error: Error) => void;
}

export function createDb(connectionString: string, options: CreateDbOptions = {}) {
  const poolConfig: PoolConfig = {
    connectionString,
    max: options.max ?? 10,
    connectionTimeoutMillis: options.connectionTimeoutMillis ?? 5_000,
  };
  const pool = new Pool(poolConfig);
  if (options.onPoolError) {
    const handler = options.onPoolError;
    pool.on("error", handler);
  }
  const db = drizzle(pool, { schema });
  return { db, pool };
}

export type Database = ReturnType<typeof createDb>["db"];
export type DatabaseClient = PoolClient;
