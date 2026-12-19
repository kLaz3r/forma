import type { IncomingMessage, Server as HttpServer, ServerResponse } from "node:http";
import { sql } from "drizzle-orm";
import { isTransactionOrigin, Server, type Connection } from "@hocuspocus/server";
import { encodeAwarenessUpdate } from "y-protocols/awareness";
import { applyDocumentState, encodePersistedMessage } from "@forma/collaboration";
import { initDocument } from "@forma/canvas-core";
import type { Database } from "@forma/db";
import { canEditBoard } from "@forma/shared";
import {
  collabMetrics,
  logWarn,
  reportBackgroundError,
  uptimeSeconds,
} from "../observability";
import { enforceDocumentLimits } from "./documentLimits";
import {
  authenticateConnection,
  CollabAuthError,
  UUID_PATTERN,
  type ConnectionContext,
} from "../auth/authenticate";
import type { CollabEnv } from "../env";
import {
  loadBoardDocument,
  PERSISTENCE_ORIGIN,
  storeBoardDocument,
  type PersistenceOptions,
} from "../persistence/persistence";
import { ConnectionRegistry } from "./revalidation";
import { PostgresSyncRelay } from "./syncRelay";

export interface CollabServerDeps {
  env: CollabEnv;
  db: Database;
  onError?: (error: unknown) => void;
}

export interface CollabServerHandle {
  server: Server<ConnectionContext>;
  registry: ConnectionRegistry;
  start(): void;
  dispose(): Promise<void>;
}

/**
 * Builds the Hocuspocus collaboration server:
 *  - `onAuthenticate`: verifies the short-lived token, re-reads membership
 *    from Postgres, and marks viewers as read-only connections.
 *  - `onLoadDocument` / `onStoreDocument`: durable Yjs persistence with
 *    merge-before-write and snapshots.
 *  - `connected` / periodic revalidation: access changes close connections so
 *    clients re-authenticate with up-to-date permissions.
 */
export function createCollabServer(deps: CollabServerDeps): CollabServerHandle {
  const { env, db } = deps;
  const onError =
    deps.onError ??
    ((error: unknown) => {
      collabMetrics.inc("background_errors");
      reportBackgroundError(error);
    });
  const persistence: PersistenceOptions = {
    snapshotEveryVersions: env.snapshotEveryVersions,
    snapshotIntervalMs: env.snapshotIntervalMs,
    snapshotRetention: env.snapshotRetention,
  };
  const registry = new ConnectionRegistry({
    db,
    intervalMs: env.revalidateIntervalMs,
    onError,
  });
  let relay: PostgresSyncRelay | null = null;

  const server = new Server<ConnectionContext>({
    port: env.port,
    address: env.host,
    quiet: env.quiet,
    stopOnSignals: false,
    timeout: env.connectionTimeoutMs,
    debounce: env.persistDebounceMs,
    maxDebounce: env.persistMaxDebounceMs,
    unloadImmediately: true,
    websocketOptions: { maxPayload: env.maxPayloadBytes },

    async onAuthenticate({ token, documentName, connectionConfig }) {
      try {
        const context = await authenticateConnection({
          token,
          documentName,
          jwtSecret: env.jwtSecret,
          db,
        });
        connectionConfig.readOnly = !canEditBoard(context.role);
        collabMetrics.inc("auth_successes");
        return context;
      } catch (error) {
        collabMetrics.inc("auth_failures");
        if (error instanceof CollabAuthError) {
          logWarn("auth_failed", { reason: error.reason, boardId: documentName });
        }
        throw error;
      }
    },

    async connected({ connection, documentName }) {
      registry.add(connection as Connection<ConnectionContext>, documentName);
      collabMetrics.inc("connections_total");
      collabMetrics.set("active_connections", registry.size);
    },

    async onDisconnect({ socketId, documentName }) {
      registry.remove(socketId, documentName);
      collabMetrics.set("active_connections", registry.size);
    },

    async onLoadDocument({ document, documentName }) {
      if (!UUID_PATTERN.test(documentName)) {
        throw new CollabAuthError("unknown-board");
      }
      const state = await loadBoardDocument(db, documentName);
      if (state && state.length > 0) {
        applyDocumentState(document, state, PERSISTENCE_ORIGIN);
      }
      initDocument(document, PERSISTENCE_ORIGIN);
      const limits = enforceDocumentLimits(document);
      if (limits.invalidElements > 0 || limits.overLimitElements > 0 || limits.overLimitComments > 0) {
        collabMetrics.inc("document_limits_enforced");
        logWarn("document_limits_enforced", { boardId: documentName, phase: "load", ...limits });
      }
    },

    async onStoreDocument({ document, documentName, instance }) {
      try {
        const limits = enforceDocumentLimits(document);
        if (limits.invalidElements > 0 || limits.overLimitElements > 0 || limits.overLimitComments > 0) {
          collabMetrics.inc("document_limits_enforced");
          logWarn("document_limits_enforced", { boardId: documentName, phase: "store", ...limits });
        }
        const result = await storeBoardDocument(db, documentName, document, persistence);
        // A null result means the board was deleted while open; nothing to store.
        if (!result) {
          collabMetrics.inc("store_skipped_deleted");
          return;
        }
        collabMetrics.inc("store_successes");
        instance.documents
          .get(documentName)
          ?.broadcastStateless(encodePersistedMessage(result.version, Date.now()));
      } catch (error) {
        collabMetrics.inc("store_failures");
        reportBackgroundError(error, { boardId: documentName, phase: "store" });
        throw error;
      }
    },

    async onChange({ documentName, update, transactionOrigin }) {
      if (!isTransactionOrigin(transactionOrigin) || transactionOrigin.source !== "connection") {
        return;
      }
      relay?.publishUpdate(documentName, update);
    },

    async onAwarenessUpdate({
      documentName,
      document,
      added,
      updated,
      removed,
      transactionOrigin,
    }) {
      // Relayed updates come back through the same relay; never echo them.
      if (isTransactionOrigin(transactionOrigin) && transactionOrigin.source === "redis") {
        return;
      }
      const changedClients = [...added, ...updated, ...removed];
      if (changedClients.length === 0) return;
      relay?.publishAwareness(
        documentName,
        encodeAwarenessUpdate(document.awareness, changedClients),
      );
    },
  });

  relay = new PostgresSyncRelay({
    db,
    listenerUrl: env.databaseUrlDirect,
    getHocuspocus: () => server.hocuspocus,
    onInvalidation: (boardId) => {
      void registry.revalidateBoard(boardId);
    },
    onError,
  });

  attachHealthEndpoints(server, db, registry, server.httpServer);

  return {
    server,
    registry,
    start() {
      registry.start();
      relay?.start();
    },
    async dispose() {
      registry.stop();
      await relay?.stop();
      await server.destroy();
    },
  };
}

/** Replaces Hocuspocus' default plain-text HTTP handler with health routes. */
function attachHealthEndpoints(
  server: Server<ConnectionContext>,
  db: Database,
  registry: ConnectionRegistry,
  httpServer: HttpServer,
): void {
  const fallback = server.requestHandler;
  httpServer.removeAllListeners("request");
  httpServer.on("request", (request: IncomingMessage, response: ServerResponse) => {
    void handleHttpRequest(request, response, fallback, server, db, registry);
  });
}

async function handleHttpRequest(
  request: IncomingMessage,
  response: ServerResponse,
  fallback: (request: IncomingMessage, response: ServerResponse) => Promise<void>,
  server: Server<ConnectionContext>,
  db: Database,
  registry: ConnectionRegistry,
): Promise<void> {
  const pathname = new URL(request.url ?? "/", "http://localhost").pathname;
  if (pathname === "/health" || pathname.endsWith("/health")) {
    const started = Date.now();
    let databaseOk = false;
    let databaseError: string | undefined;
    try {
      await Promise.race([
        db.execute(sql`select 1`),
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
      service: "forma-collaboration",
      release: process.env.VERCEL_GIT_COMMIT_SHA ?? "dev",
      uptimeSeconds: uptimeSeconds(),
      connections: registry.size,
      documents: server.hocuspocus.documents.size,
      checks: {
        database: {
          ok: databaseOk,
          latencyMs: Date.now() - started,
          ...(databaseError ? { error: databaseError } : {}),
        },
      },
      metrics: collabMetrics.snapshot(),
      timestamp: new Date().toISOString(),
    };
    response.writeHead(databaseOk ? 200 : 503, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    });
    response.end(JSON.stringify(body));
    return;
  }
  if (pathname === "/metrics" || pathname.endsWith("/metrics")) {
    response.writeHead(200, {
      "Content-Type": "text/plain; version=0.0.4; charset=utf-8",
      "Cache-Control": "no-store",
    });
    response.end(collabMetrics.toPrometheus());
    return;
  }
  try {
    await fallback(request, response);
  } catch (error) {
    reportBackgroundError(error, { phase: "http" });
    if (!response.headersSent) {
      response.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    }
    response.end("Internal error");
  }
}
