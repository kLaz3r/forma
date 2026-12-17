// @vitest-environment jsdom
import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import * as Y from "yjs";
import { createLocalHistory } from "@forma/canvas-core";
import { OfflineStatus } from "@/features/canvas/components/OfflineStatus";
import { BoardRuntimeProvider, type BoardRuntime } from "@/features/canvas/runtime";
import { useCanvasStore } from "@/features/canvas/store";

function makeRuntime(doc: Y.Doc, retryConnection: () => void): BoardRuntime {
  return {
    boardId: "board",
    boardTitle: "Board",
    doc,
    history: createLocalHistory(doc),
    awareness: null,
    notifyLocalEdit: () => undefined,
    publishCursor: () => undefined,
    retryConnection,
    destroy: () => undefined,
  };
}

beforeEach(() => {
  useCanvasStore.getState().reset();
});

describe("offline status UI", () => {
  it("shows a persistent offline panel with unsynced change count and retry action", () => {
    const retry = vi.fn();
    const store = useCanvasStore.getState();
    store.setStatus("disconnected");
    store.setSynced(false);
    store.setSaveState("offline");
    store.setUnsyncedChanges(3);
    store.setLastSyncedAt(Date.UTC(2026, 0, 1, 12, 30, 5));
    render(
      <BoardRuntimeProvider value={makeRuntime(new Y.Doc(), retry)}>
        <OfflineStatus />
      </BoardRuntimeProvider>,
    );
    expect(screen.getByTestId("connection-overlay")).toBeInTheDocument();
    expect(screen.getByTestId("connection-overlay")).toHaveTextContent("You're offline");
    expect(screen.getByTestId("unsynced-count")).toHaveTextContent("3 unsynced changes");
    expect(screen.getByTestId("last-synced")).toHaveTextContent("Last synced");
    fireEvent.click(screen.getByTestId("retry-sync"));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("surfaces synchronization errors with retry feedback", () => {
    const retry = vi.fn();
    const store = useCanvasStore.getState();
    store.setStatus("connected");
    store.setSynced(true);
    store.setSaveState("error");
    store.setSyncError("The sync server rejected the connection.");
    store.setUnsyncedChanges(2);
    render(
      <BoardRuntimeProvider value={makeRuntime(new Y.Doc(), retry)}>
        <OfflineStatus />
      </BoardRuntimeProvider>,
    );
    expect(screen.queryByTestId("connection-overlay")).not.toBeInTheDocument();
    expect(screen.getByTestId("sync-error-banner")).toHaveTextContent(
      "The sync server rejected the connection.",
    );
    fireEvent.click(screen.getByTestId("retry-sync-banner"));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("shows local offline storage failures", () => {
    const store = useCanvasStore.getState();
    store.setStatus("connected");
    store.setSynced(true);
    store.setOfflineStorageError("Offline saving is unavailable: quota exceeded");
    render(
      <BoardRuntimeProvider value={makeRuntime(new Y.Doc(), vi.fn())}>
        <OfflineStatus />
      </BoardRuntimeProvider>,
    );
    expect(screen.getByTestId("sync-error-banner")).toHaveTextContent(
      "Offline saving is unavailable: quota exceeded",
    );
  });
});
