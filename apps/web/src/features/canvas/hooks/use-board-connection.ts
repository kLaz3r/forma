"use client";

import * as React from "react";
import * as Y from "yjs";
import { createLocalHistory, isLocalOrigin, type LocalHistory } from "@forma/canvas-core";
import {
  createAwarenessState,
  createBoardConnection,
  createPresenceUser,
} from "@forma/collaboration";
import type { BoardRole, CollabTokenResponse, UserDto } from "@forma/shared";
import { apiFetch } from "@/lib/api-client";
import { attachBoardCache, boardCacheKey } from "@/lib/board-cache";
import type { BoardRuntime } from "../runtime";
import { useCanvasStore } from "../store";

export interface UseBoardConnectionOptions {
  boardId: string;
  boardTitle: string;
  collabUrl: string;
  user: UserDto;
  role: BoardRole;
  isGuest?: boolean;
}

interface ConnectionResources {
  doc: Y.Doc;
  history: LocalHistory;
  runtime: BoardRuntime;
  cursor: { pending: { x: number; y: number } | null | undefined; raf: number };
}

/**
 * Owns the Yjs document, undo history, WebSocket connection and awareness for
 * one board and mirrors their state into the canvas UI store. The workspace
 * is keyed by board id, so resources live for the lifetime of the component;
 * the effect wiring (connection + listeners) is safe to re-run under React
 * StrictMode.
 */
export function useBoardConnection({
  boardId,
  boardTitle,
  collabUrl,
  user,
  role,
  isGuest = false,
}: UseBoardConnectionOptions) {
  const resourcesRef = React.useRef<ConnectionResources | null>(null);

  if (!resourcesRef.current) {
    const doc = new Y.Doc();
    const history = createLocalHistory(doc);
    const cursor = { pending: undefined as { x: number; y: number } | null | undefined, raf: 0 };
    const runtime: BoardRuntime = {
      boardId,
      boardTitle,
      doc,
      history,
      awareness: null,
      notifyLocalEdit() {
        const state = useCanvasStore.getState();
        state.setHistoryState(history.canUndo(), history.canRedo());
        if (state.saveState !== "offline") state.setSaveState("saving");
      },
      publishCursor(point) {
        cursor.pending = point;
        if (cursor.raf) return;
        cursor.raf = requestAnimationFrame(() => {
          cursor.raf = 0;
          if (!runtime.awareness) return;
          runtime.awareness.setLocalStateField("cursor", cursor.pending ?? null);
          cursor.pending = undefined;
        });
      },
      retryConnection: () => undefined,
      destroy() {
        if (cursor.raf) cancelAnimationFrame(cursor.raf);
        cursor.raf = 0;
        runtime.awareness = null;
      },
    };
    resourcesRef.current = { doc, history, runtime, cursor };
  }
  const { doc, history, runtime, cursor } = resourcesRef.current;

  React.useEffect(() => {
    const store = useCanvasStore.getState();
    store.reset();
    store.setBoardRole(role);
    store.setIsGuest(isGuest);
    store.setCanEdit(role !== "viewer");
    const selfUser = createPresenceUser({ id: user.id, name: user.name, avatarUrl: user.avatarUrl });
    useCanvasStore.getState().setSelfUser(selfUser);

    // Offline cache: restores the last known document immediately and keeps a
    // local copy of every change, so offline edits survive reloads and merge
    // back through Yjs when the connection returns.
    const cache = attachBoardCache({
      key: boardCacheKey(user.id, boardId),
      doc,
      onError: (error) => {
        console.warn("[board-cache] local persistence unavailable", error);
        const detail = error instanceof Error && error.message ? error.message : "Unknown error";
        useCanvasStore
          .getState()
          .setOfflineStorageError(`Offline saving is unavailable: ${detail}`);
      },
    });

    let active = true;

    const connection = createBoardConnection({
      url: collabUrl,
      boardId,
      document: doc,
      getToken: async () => {
        try {
          const response = await apiFetch<{ data: CollabTokenResponse }>(
            `/api/boards/${boardId}/collab-token`,
            { method: "POST" },
          );
          return response.data.token;
        } catch (error) {
          const message =
            error instanceof Error && error.message
              ? error.message
              : "Could not reach Forma to start sync.";
          useCanvasStore.getState().setSyncError(message);
          throw error;
        }
      },
      onStatus: (status) => {
        if (!active) return;
        const s = useCanvasStore.getState();
        s.setStatus(status);
        if (status === "disconnected") {
          s.setSynced(false);
          if (s.saveState !== "error") s.setSaveState("offline");
        } else if (status === "connected") {
          if (s.saveState === "offline" || s.saveState === "error") {
            s.setSaveState(s.unsyncedChanges > 0 ? "saving" : "saved");
          }
        }
      },
      onSynced: (synced) => {
        if (!active) return;
        const s = useCanvasStore.getState();
        s.setSynced(synced);
        if (synced) {
          s.setSyncError(null);
          if (s.unsyncedChanges > 0) {
            if (s.saveState !== "error") s.setSaveState("saving");
          } else if (s.saveState === "offline" || s.saveState === "error") {
            s.setSaveState("saved");
          }
        }
      },
      onAuthenticated: (scope) => {
        if (!active) return;
        const s = useCanvasStore.getState();
        s.setScope(scope);
        s.setCanEdit(scope === "read-write");
        s.setSyncError(null);
        if (s.saveState === "error") s.setSaveState("saving");
        if (scope === "readonly") {
          if (s.tool !== "select" && s.tool !== "hand") s.setTool("select");
          s.setEditingId(null);
        }
      },
      onAuthenticationFailed: (reason) => {
        if (!active) return;
        const s = useCanvasStore.getState();
        s.setSynced(false);
        if (reason === "forbidden" || reason === "board-mismatch" || reason === "unknown-board") {
          // Access was revoked or the board is gone: do not keep a local copy.
          void cache.clear();
          s.setSyncError(null);
          s.setAccessRevoked(
            reason === "forbidden"
              ? "You no longer have access to this board. Ask a board owner to invite you again."
              : "This board is no longer available. It may have been deleted.",
          );
        } else {
          const message =
            reason === "token-failed"
              ? "Could not verify your session with the sync server. Check your connection and retry."
              : `The sync server rejected the connection${reason ? ` (${reason})` : ""}. Try again in a moment.`;
          s.setSyncError(message);
          s.setSaveState(s.status === "disconnected" ? "offline" : "error");
        }
      },
      onUnsyncedChanges: (count) => {
        if (!active) return;
        const s = useCanvasStore.getState();
        s.setUnsyncedChanges(count);
        if (count > 0 && s.status !== "disconnected" && s.saveState !== "error") {
          s.setSaveState("saving");
        }
      },
      onPersisted: (version, at) => {
        if (!active) return;
        const s = useCanvasStore.getState();
        s.setPersistedVersion(version);
        s.setLastSyncedAt(at || Date.now());
        s.setUnsyncedChanges(0);
        s.setSyncError(null);
        s.setSaveState("saved");
      },
      onPresence: (entries) => {
        if (!active) return;
        // Disambiguate duplicate display names (e.g. guests choosing the same
        // name) with a short stable id suffix so collaborators can tell them apart.
        const selfName = useCanvasStore.getState().selfUser?.name;
        const counts = new Map<string, number>();
        if (selfName) counts.set(selfName, 1);
        for (const entry of entries) {
          counts.set(entry.state.user.name, (counts.get(entry.state.user.name) ?? 0) + 1);
        }
        const disambiguated = entries.map((entry) => {
          const name = entry.state.user.name;
          if ((counts.get(name) ?? 0) <= 1) return entry;
          const suffix = entry.state.user.id.slice(-4);
          return {
            ...entry,
            state: {
              ...entry.state,
              user: { ...entry.state.user, name: `${name} · ${suffix}` },
            },
          };
        });
        useCanvasStore.getState().setPresence(disambiguated);
      },
      onServerClose: () => {
        if (!active) return;
        const s = useCanvasStore.getState();
        s.setSynced(false);
        s.setSaveState("offline");
        s.setSyncError("The sync connection was closed. Reconnecting…");
      },
    });

    runtime.retryConnection = () => {
      const s = useCanvasStore.getState();
      s.setSyncError(null);
      if (s.status !== "connected") s.setStatus("connecting");
      void cache.flush();
      connection.retry();
    };

    runtime.awareness = connection.awareness;
    if (connection.awareness) {
      connection.awareness.setLocalState(createAwarenessState(selfUser));
    }

    const onDocUpdate = (_update: Uint8Array, origin: unknown) => {
      if (!active) return;
      if (isLocalOrigin(origin)) {
        const s = useCanvasStore.getState();
        if (s.saveState !== "offline" && s.saveState !== "error") s.setSaveState("saving");
      }
    };
    doc.on("update", onDocUpdate);

    const onStack = () => {
      const s = useCanvasStore.getState();
      s.setHistoryState(history.canUndo(), history.canRedo());
    };
    history.undoManager.on("stack-item-added", onStack);
    history.undoManager.on("stack-item-popped", onStack);
    history.undoManager.on("stack-cleared", onStack);

    const unsubscribeSelection = useCanvasStore.subscribe((state, previous) => {
      if (state.selection !== previous.selection && runtime.awareness) {
        runtime.awareness.setLocalStateField("selection", [...state.selection].slice(0, 500));
      }
    });

    const flushCache = () => {
      void cache.flush();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") flushCache();
    };
    window.addEventListener("pagehide", flushCache);
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      active = false;
      window.removeEventListener("pagehide", flushCache);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      void cache.destroy();
      unsubscribeSelection();
      doc.off("update", onDocUpdate);
      history.undoManager.off("stack-item-added", onStack);
      history.undoManager.off("stack-item-popped", onStack);
      history.undoManager.off("stack-cleared", onStack);
      if (cursor.raf) {
        cancelAnimationFrame(cursor.raf);
        cursor.raf = 0;
      }
      runtime.awareness = null;
      runtime.retryConnection = () => undefined;
      connection.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boardId, collabUrl, user.id, user.name, user.avatarUrl, role, isGuest]);

  return { runtime, doc, history };
}
