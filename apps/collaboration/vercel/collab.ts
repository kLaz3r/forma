import { createDb } from "@forma/db";
import { loadEnv, loadEnvFiles } from "../src/env";
import { logError } from "../src/observability";
import { createCollabServer } from "../src/rooms/collabServer";

// Vercel Node.js Functions accept an exported `http.Server` and route both
// regular requests and WebSocket upgrades to it. The Hocuspocus server builds
// its own HTTP/upgrade server, so we export that directly.
loadEnvFiles();
const env = loadEnv(process.env, {
  quiet: true,
  // Vercel assigns the listening socket; Hocuspocus never calls listen() here.
  port: 0,
  host: "0.0.0.0",
});

const { db, pool } = createDb(env.databaseUrl, {
  max: 5,
  onPoolError: (error) => {
    logError("idle_database_client_error", error);
  },
});

const handle = createCollabServer({ env, db });
handle.start();

// Failed stores keep their document in memory in Hocuspocus; retry them so a
// transient database outage does not leave changes unpersisted while the
// function instance stays warm.
const retryTimer = setInterval(() => {
  handle.server.hocuspocus.retryFailedStores();
}, env.retryFailedStoresMs);
retryTimer.unref?.();

process.once("SIGTERM", () => {
  clearInterval(retryTimer);
  void handle.dispose().finally(() => {
    void pool.end();
  });
});

export default handle.server.httpServer;
