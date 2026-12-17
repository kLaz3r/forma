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
  collabUrl: string;
  user: UserDto;
  role: BoardRole;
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
export function useBoardConnection({ boardId, collabUrl, user, role }: UseBoardConnectionOptions) {
  const resourcesRef = React.useRef<ConnectionResources | null>(null);

  if (!resourcesRef.current) {
    const doc = new Y.Doc();
    const history = createLocalHistory(doc);
    const cursor = { pending: undefined as { x: number; y: number } | null | undefined, raf: 0 };
    const runtime: BoardRuntime = {
      boardId,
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
      },
    });

    let active = true;

    const connection = createBoardConnection({
      url: collabUrl,
      boardId,
      document: doc,
      getToken: async () => {
        const response = await apiFetch<{ data: CollabTokenResponse }>(
          `/api/boards/${boardId}/collab-token`,
          { method: "POST" },
        );
        return response.data.token;
      },
      onStatus: (status) => {
        if (!active) return;
        const s = useCanvasStore.getState();
        s.setStatus(status);
        if (status === "disconnected") {
          s.setSynced(false);
          s.setSaveState("offline");
        } else if (status === "connected") {
          if (s.saveState === "offline") s.setSaveState("saving");
        }
      },
      onSynced: (synced) => {
        if (!active) return;
        const s = useCanvasStore.getState();
        s.setSynced(synced);
        if (synced && s.saveState !== "saving") s.setSaveState("saved");
      },
      onAuthenticated: (scope) => {
        if (!active) return;
        const s = useCanvasStore.getState();
        s.setScope(scope);
        s.setCanEdit(scope === "read-write");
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
          s.setAccessRevoked(
            reason === "forbidden"
              ? "You no longer have access to this board. Ask a board owner to invite you again."
              : "This board is no longer available. It may have been deleted.",
          );
        } else {
          s.setSaveState("offline");
        }
      },
      onUnsyncedChanges: (count) => {
        if (!active) return;
        if (count > 0) useCanvasStore.getState().setSaveState("saving");
      },
      onPersisted: (version) => {
        if (!active) return;
        const s = useCanvasStore.getState();
        s.setPersistedVersion(version);
        s.setSaveState("saved");
      },
      onPresence: (entries) => {
        if (!active) return;
        useCanvasStore.getState().setPresence(entries);
      },
      onServerClose: () => {
        if (!active) return;
        useCanvasStore.getState().setSynced(false);
      },
    });

    runtime.awareness = connection.awareness;
    if (connection.awareness) {
      connection.awareness.setLocalState(createAwarenessState(selfUser));
    }

    const onDocUpdate = (_update: Uint8Array, origin: unknown) => {
      if (!active) return;
      if (isLocalOrigin(origin)) {
        const s = useCanvasStore.getState();
        if (s.saveState !== "offline") s.setSaveState("saving");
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
      connection.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boardId, collabUrl, user.id, user.name, user.avatarUrl, role]);

  return { runtime, doc, history };
}
