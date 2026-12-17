"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { ShieldAlert, WifiOff } from "lucide-react";
import type { BoardDto, UserDto } from "@forma/shared";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/primitives";
import { useBoardConnection } from "../hooks/use-board-connection";
import { useKeyboardShortcuts } from "../hooks/use-keyboard-shortcuts";
import { BoardRuntimeProvider } from "../runtime";
import { useCanvasStore } from "../store";
import { ContextToolbar } from "./ContextToolbar";
import { RemoteCursors } from "./RemoteCursors";
import { TextEditorOverlay } from "./TextEditorOverlay";
import { ToolPalette } from "./ToolPalette";
import { TopBar } from "./TopBar";
import { ZoomControls } from "./ZoomControls";

// Konva touches browser globals at import time, so the stage is client-only.
const CanvasStage = dynamic(
  () => import("./CanvasStage").then((module) => module.CanvasStage),
  {
    ssr: false,
    loading: () => <div className="absolute inset-0 z-canvas bg-canvas" aria-hidden="true" />,
  },
);

function BoardSurface({ board, user }: { board: BoardDto; user: UserDto }) {
  useKeyboardShortcuts();
  const synced = useCanvasStore((state) => state.synced);
  const status = useCanvasStore((state) => state.status);
  const accessRevoked = useCanvasStore((state) => state.accessRevoked);
  const router = useRouter();

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-canvas">
      <TopBar board={board} user={user} />
      <div className="relative min-h-0 flex-1 overflow-hidden">
        <CanvasStage />
        <RemoteCursors />
        <TextEditorOverlay />
        <ToolPalette />
        <ContextToolbar />
        <ZoomControls />

        {accessRevoked ? (
          <div
            className="absolute inset-0 z-panel flex items-center justify-center bg-zinc-950/25 p-4 backdrop-blur-[2px]"
            data-testid="access-revoked"
          >
            <div
              role="alertdialog"
              aria-label="Access changed"
              className="forma-rise w-full max-w-sm rounded-2xl border border-border bg-card p-6 text-center shadow-lg"
            >
              <span className="mx-auto mb-4 inline-flex size-12 items-center justify-center rounded-xl bg-destructive-soft text-destructive">
                <ShieldAlert className="size-6" />
              </span>
              <h2 className="text-lg font-semibold text-foreground">Access changed</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{accessRevoked}</p>
              <Button
                className="mt-5 w-full"
                onClick={() => {
                  router.push("/dashboard");
                  router.refresh();
                }}
              >
                Back to dashboard
              </Button>
            </div>
          </div>
        ) : !synced ? (
          <div
            className="pointer-events-none absolute inset-0 z-panel flex items-start justify-center pt-24"
            data-testid="connection-overlay"
          >
            <div
              role="status"
              className="flex items-center gap-2.5 rounded-full border border-border bg-card/95 px-4 py-2 text-sm font-medium text-foreground shadow-md backdrop-blur"
            >
              {status === "disconnected" ? (
                <>
                  <WifiOff className="size-4 text-warning" /> Offline — changes are kept on this
                  device. Reconnecting…
                </>
              ) : (
                <>
                  <Spinner className="size-4 text-primary" /> Connecting to board…
                </>
              )}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Full-screen board workspace. Mounted with a `key` of the board id so each
 * board gets its own Yjs document, history and collaboration connection.
 */
export function BoardWorkspace({
  board,
  user,
  collabUrl,
}: {
  board: BoardDto;
  user: UserDto;
  collabUrl: string;
}) {
  const { runtime } = useBoardConnection({
    boardId: board.id,
    collabUrl,
    user,
    role: board.role,
  });
  return (
    <BoardRuntimeProvider value={runtime}>
      <BoardSurface board={board} user={user} />
    </BoardRuntimeProvider>
  );
}
