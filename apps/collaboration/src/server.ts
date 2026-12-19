import { createDb } from "@forma/db";
import { loadEnv, loadEnvFiles } from "./env";
import { logError, logInfo, reportBackgroundError } from "./observability";
import { createCollabServer } from "./rooms/collabServer";

async function main(): Promise<void> {
  loadEnvFiles();
  const env = loadEnv();
  const { db, pool } = createDb(env.databaseUrl, {
    max: 10,
    onPoolError: (error) => {
      logError("idle_database_client_error", error);
    },
  });

  const handle = createCollabServer({ env, db });
  const hocuspocus = await handle.server.listen();
  handle.start();

  // Failed stores keep their document in memory in Hocuspocus; retry them so
  // a transient database outage does not leave changes unpersisted.
  const retryTimer = setInterval(() => {
    hocuspocus.retryFailedStores();
  }, env.retryFailedStoresMs);
  retryTimer.unref?.();

  logInfo("server_listening", {
    host: env.host,
    port: env.port,
    persistDebounceMs: env.persistDebounceMs,
  });

  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    clearInterval(retryTimer);
    logInfo("shutdown_started", { signal });
    try {
      // `destroy` closes connections, flushes pending stores and unloads docs.
      await handle.dispose();
      await pool.end();
      process.exit(0);
    } catch (error) {
      reportBackgroundError(error, { phase: "shutdown" });
      process.exit(1);
    }
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch((error: unknown) => {
  reportBackgroundError(error, { phase: "startup" });
  process.exit(1);
});
