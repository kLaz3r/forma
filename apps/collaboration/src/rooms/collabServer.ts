import { isTransactionOrigin, Server, type Connection } from "@hocuspocus/server";
import { encodeAwarenessUpdate } from "y-protocols/awareness";
import { applyDocumentState, encodePersistedMessage } from "@forma/collaboration";
import { initDocument } from "@forma/canvas-core";
import type { Database } from "@forma/db";
import { canEditBoard } from "@forma/shared";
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
    deps.onError ?? ((error: unknown) => console.error("[collab] background error", error));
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
      const context = await authenticateConnection({
        token,
        documentName,
        jwtSecret: env.jwtSecret,
        db,
      });
      connectionConfig.readOnly = !canEditBoard(context.role);
      return context;
    },

    async connected({ connection, documentName }) {
      registry.add(connection as Connection<ConnectionContext>, documentName);
    },

    async onDisconnect({ socketId, documentName }) {
      registry.remove(socketId, documentName);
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
    },

    async onStoreDocument({ document, documentName, instance }) {
      const result = await storeBoardDocument(db, documentName, document, persistence);
      // A null result means the board was deleted while open; nothing to store.
      if (!result) return;
      instance.documents
        .get(documentName)
        ?.broadcastStateless(encodePersistedMessage(result.version, Date.now()));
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
