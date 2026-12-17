import { HocuspocusProvider } from "@hocuspocus/provider";
import type * as Y from "yjs";
import type { Awareness } from "y-protocols/awareness";
import {
  collectPresence,
  type PresenceEntry,
} from "../awareness/awareness";
import { decodePersistedMessage } from "../document/protocol";

export type TransportStatus = "connecting" | "connected" | "disconnected";
export type AccessScope = "read-write" | "readonly";

export interface BoardConnectionOptions {
  /** WebSocket URL of the collaboration server, e.g. ws://localhost:1234 */
  url: string;
  boardId: string;
  document: Y.Doc;
  /**
   * Called whenever a (re)connection needs a credential. The token is
   * short-lived and board-scoped; the collaboration server re-checks board
   * membership from the database on every connect.
   */
  getToken: () => Promise<string>;
  onStatus?: (status: TransportStatus) => void;
  onSynced?: (synced: boolean) => void;
  onAuthenticated?: (scope: AccessScope) => void;
  onAuthenticationFailed?: (reason: string) => void;
  onUnsyncedChanges?: (count: number) => void;
  onPersisted?: (version: number, at: number) => void;
  onPresence?: (entries: PresenceEntry[]) => void;
  /** Called when the server closes the collaboration session (e.g. access changed). */
  onServerClose?: (reason: string) => void;
  /** Injectable WebSocket implementation (used by Node integration tests). */
  WebSocketPolyfill?: unknown;
}

export interface BoardConnection {
  readonly provider: HocuspocusProvider;
  readonly awareness: Awareness | null;
  /** Forces an immediate reconnect attempt with a fresh collaboration token. */
  retry(): void;
  destroy(): void;
}

interface RawSocketLike {
  readyState?: number;
  on?: (event: string, handler: (...args: unknown[]) => void) => void;
  addEventListener?: (event: string, handler: (...args: unknown[]) => void) => void;
}

const SOCKET_OPEN = 1;

/**
 * Connects a Y.Doc to the collaboration server for a board. Presence and
 * cursor data travel through Yjs Awareness only and are never written into
 * the shared document.
 */
export function createBoardConnection(options: BoardConnectionOptions): BoardConnection {
  let destroyed = false;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let reconnectPoll: ReturnType<typeof setTimeout> | null = null;

  const clearReconnectTimers = () => {
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (reconnectPoll !== null) {
      clearTimeout(reconnectPoll);
      reconnectPoll = null;
    }
  };

  function scheduleReconnect(delay = 0): void {
    if (destroyed) return;
    clearReconnectTimers();
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      if (destroyed) return;
      try {
        const wsProvider = provider.configuration.websocketProvider as unknown as {
          webSocket?: RawSocketLike | null;
          status?: string;
          disconnect(): void;
          connect(): void;
        };
        const liveRaw = wsProvider.webSocket;
        if (liveRaw) {
          // `ws` emits an unhandled 'error' event if a CONNECTING socket is
          // closed after listeners are removed; keep a no-op listener.
          const ignore = () => undefined;
          if (typeof liveRaw.on === "function") liveRaw.on("error", ignore);
          else liveRaw.addEventListener?.("error", ignore);
        }
        // Closing the still-open socket is asynchronous; the provider's
        // internal reconnect is suppressed because disconnect() flips its
        // shouldConnect flag. Wait for the socket to report "disconnected",
        // then reconnect explicitly so a fresh token is requested.
        wsProvider.disconnect();
        let attempts = 0;
        const tryReconnect = () => {
          reconnectPoll = null;
          if (destroyed) return;
          attempts += 1;
          if (wsProvider.status !== "connected" || attempts > 200) {
            try {
              void wsProvider.connect();
            } catch {
              // Provider was destroyed in the meantime.
            }
            return;
          }
          reconnectPoll = setTimeout(tryReconnect, 10);
        };
        reconnectPoll = setTimeout(tryReconnect, 10);
      } catch {
        // Provider was destroyed in the meantime.
      }
    }, delay);
  }

  const provider = new HocuspocusProvider({
    url: options.url,
    name: options.boardId,
    document: options.document,
    token: options.getToken,
    ...(options.WebSocketPolyfill
      ? { WebSocketPolyfill: options.WebSocketPolyfill as never }
      : {}),
    onClose: ({ event }) => {
      if (destroyed) return;
      // A Hocuspocus CLOSE *message* (access revoked/changed, board deleted…)
      // detaches the provider but leaves the underlying WebSocket OPEN. A real
      // socket close (network drop) sets readyState to CLOSED/CLOSING and is
      // already handled by the provider's own reconnection logic; in that
      // case we do nothing here.
      const socket = provider.configuration.websocketProvider as unknown as {
        webSocket?: RawSocketLike | null;
      };
      const raw = socket.webSocket;
      if (!raw || raw.readyState !== SOCKET_OPEN) return;

      options.onServerClose?.(event?.reason ?? "");
      if (reconnectTimer !== null) return;
      scheduleReconnect(0);
    },
    onStatus: ({ status }) => {
      options.onStatus?.(status);
    },
    onSynced: ({ state }) => {
      options.onSynced?.(state);
    },
    onAuthenticated: ({ scope }) => {
      options.onAuthenticated?.(scope);
    },
    onAuthenticationFailed: ({ reason }) => {
      options.onAuthenticationFailed?.(reason);
    },
    onUnsyncedChanges: ({ number }) => {
      options.onUnsyncedChanges?.(number);
    },
    onStateless: ({ payload }) => {
      const message = decodePersistedMessage(payload);
      if (message) options.onPersisted?.(message.version, message.at);
    },
    onAwarenessChange: ({ states }) => {
      if (!options.onPresence) return;
      const entries = collectPresence(
        states.map((entry) => [entry.clientId, entry] as [number, unknown]),
        { excludeClientId: provider.awareness?.clientID ?? null },
      );
      options.onPresence?.(entries);
    },
  });

  return {
    provider,
    awareness: provider.awareness,
    retry() {
      if (destroyed) return;
      scheduleReconnect(0);
    },
    destroy() {
      destroyed = true;
      clearReconnectTimers();
      provider.destroy();
    },
  };
}

/** Publishes this client's presence fields through Yjs Awareness. */
export function publishPresence(
  awareness: Awareness | null,
  fields: { user?: unknown; cursor?: unknown; selection?: unknown; textCursor?: unknown },
): void {
  if (!awareness) return;
  awareness.setLocalStateField("user", fields.user ?? awareness.getLocalState()?.user ?? null);
  if (fields.cursor !== undefined) awareness.setLocalStateField("cursor", fields.cursor);
  if (fields.selection !== undefined) awareness.setLocalStateField("selection", fields.selection);
  if (fields.textCursor !== undefined) {
    awareness.setLocalStateField("textCursor", fields.textCursor);
  }
}
