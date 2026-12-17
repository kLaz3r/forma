import { createDb, type Database } from "@forma/db";
import { getDatabaseUrl } from "./env";

interface DbGlobal {
  __formaWebDb?: {
    db: Database;
    pool: ReturnType<typeof createDb>["pool"];
  };
}

const globalForDb = globalThis as unknown as DbGlobal;

function getInstance() {
  if (!globalForDb.__formaWebDb) {
    const created = createDb(getDatabaseUrl(), {
      max: 8,
      onPoolError: (error) => {
        console.error("[db] idle client error:", error.message);
      },
    });
    globalForDb.__formaWebDb = created;
  }
  return globalForDb.__formaWebDb;
}

export function getDb(): Database {
  return getInstance().db;
}

export async function closeDb(): Promise<void> {
  const instance = globalForDb.__formaWebDb;
  globalForDb.__formaWebDb = undefined;
  if (instance) await instance.pool.end();
}
