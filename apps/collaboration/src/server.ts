import { createDb, type DatabaseClient } from "@forma/db";
import { loadEnv, loadEnvFiles } from "./env";
import { createCollabServer } from "./rooms/collabServer";

async function main(): Promise<void> {
  loadEnvFiles();
  const env = loadEnv();
  const { db, pool } = createDb(env.databaseUrl, {
    max: 10,
    onPoolError: (error) => {
      console.error("[collab] idle database client error:", error.message);
    },
  });

  const handle = createCollabServer({ env, db });
  const hocuspocus = await handle.server.listen();
  handle.start();

  // Immediate access invalidation: the web app publishes board ids on this
  // Postgres channel after membership/role/board changes. The periodic sweep
  // remains as a safety net if a notification is missed.
  let listener: DatabaseClient | null = null;
  try {
    listener = await pool.connect();
    await listener.query("LISTEN forma_collab_invalidation");
    listener.on("notification", (message) => {
      if (message.channel === "forma_collab_invalidation" && message.payload) {
        void handle.registry.revalidateBoard(message.payload);
      }
    });
    listener.on("error", (error) => {
      console.error("[collab] invalidation listener error:", error.message);
    });
  } catch (error) {
    console.error("[collab] could not start invalidation listener:", error);
    listener?.release();
    listener = null;
  }

  // Failed stores keep their document in memory in Hocuspocus; retry them so
  // a transient database outage does not leave changes unpersisted.
  const retryTimer = setInterval(() => {
    hocuspocus.retryFailedStores();
  }, env.retryFailedStoresMs);
  retryTimer.unref?.();

  console.log(
    `[collab] Forma collaboration server listening on ws://${env.host}:${env.port} (persist debounce ${env.persistDebounceMs}ms)`,
  );

  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    clearInterval(retryTimer);
    console.log(`[collab] ${signal} received, flushing documents and shutting down`);
    try {
      // `destroy` closes connections, flushes pending stores and unloads docs.
      await handle.dispose();
      listener?.release();
      listener = null;
      await pool.end();
      process.exit(0);
    } catch (error) {
      console.error("[collab] error during shutdown", error);
      process.exit(1);
    }
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch((error: unknown) => {
  console.error("[collab] failed to start:", error);
  process.exit(1);
});
