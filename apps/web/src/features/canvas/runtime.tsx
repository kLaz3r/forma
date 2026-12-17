"use client";

import * as React from "react";
import type * as Y from "yjs";
import type { LocalHistory } from "@forma/canvas-core";
import type { Awareness } from "y-protocols/awareness";

export interface BoardRuntime {
  boardId: string;
  boardTitle: string;
  doc: Y.Doc;
  history: LocalHistory;
  /** Set once the CollaborationProvider is created. */
  awareness: Awareness | null;
  /** Records that a local edit happened (history + save status bookkeeping). */
  notifyLocalEdit: () => void;
  /** Publishes the local cursor in world coordinates (rAF-throttled). */
  publishCursor: (point: { x: number; y: number } | null) => void;
  /** Forces an immediate sync retry after flushing local offline state. */
  retryConnection?: () => void;
  destroy: () => void;
}

const BoardRuntimeContext = React.createContext<BoardRuntime | null>(null);

export const BoardRuntimeProvider = BoardRuntimeContext.Provider;

export function useBoardRuntime(): BoardRuntime {
  const runtime = React.useContext(BoardRuntimeContext);
  if (!runtime) throw new Error("useBoardRuntime must be used inside a board workspace");
  return runtime;
}

/** Variant for components that are also rendered standalone in tests. */
export function useOptionalBoardRuntime(): BoardRuntime | null {
  return React.useContext(BoardRuntimeContext);
}
