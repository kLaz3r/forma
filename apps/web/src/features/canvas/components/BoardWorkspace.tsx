"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { ImagePlus, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { screenToWorld, type Point } from "@forma/canvas-core";
import type { BoardDto, UserDto } from "@forma/shared";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/primitives";
import { errorMessage } from "@/lib/api-client";
import { insertComponent } from "../actions";
import { CommandPalette } from "@/features/command-palette/command-palette";
import { useBoardConnection } from "../hooks/use-board-connection";
import { useKeyboardShortcuts } from "../hooks/use-keyboard-shortcuts";
import { addImageFilesToBoard } from "../lib/add-image";
import {
  COMPONENT_DRAG_TYPE,
  getCachedComponent,
} from "../lib/component-library";
import { BoardRuntimeProvider, useBoardRuntime } from "../runtime";
import { useCanvasStore } from "../store";
import { BoardSearch } from "./BoardSearch";
import { CommentLayer } from "./CommentLayer";
import { ComponentsPanel } from "./ComponentsPanel";
import { ContextToolbar } from "./ContextToolbar";
import { LayersPanel } from "./LayersPanel";
import { SaveComponentDialog } from "./SaveComponentDialog";
import { Minimap } from "./Minimap";
import { OfflineStatus } from "./OfflineStatus";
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

function isImageFile(file: File): boolean {
  return file.type.startsWith("image/");
}

/** Reads image files from clipboard data, preferring `items` for browser support. */
function imageFilesFromClipboard(data: DataTransfer | null): File[] {
  if (!data) return [];
  const files: File[] = [];
  if (data.items) {
    for (let index = 0; index < data.items.length; index += 1) {
      const item = data.items[index];
      if (!item || item.kind !== "file" || !item.type.startsWith("image/")) continue;
      const file = item.getAsFile();
      if (file) files.push(file);
    }
  }
  if (files.length > 0) return files;
  return Array.from(data.files ?? []).filter(isImageFile);
}

function BoardSurface({ board, user }: { board: BoardDto; user: UserDto }) {
  useKeyboardShortcuts();
  const runtime = useBoardRuntime();
  const accessRevoked = useCanvasStore((state) => state.accessRevoked);
  const canEdit = useCanvasStore((state) => state.canEdit);
  const isGuest = useCanvasStore((state) => state.isGuest);
  const router = useRouter();
  const surfaceRef = React.useRef<HTMLDivElement>(null);
  const dragDepthRef = React.useRef(0);
  const [uploadingImages, setUploadingImages] = React.useState(false);
  const [dragActive, setDragActive] = React.useState(false);

  const handleImageFiles = React.useCallback(
    async (files: File[], worldPoint: Point | null) => {
      if (files.length === 0) return;
      setUploadingImages(true);
      try {
        const ids = await addImageFilesToBoard(runtime, files, worldPoint);
        if (ids.length > 0) {
          toast.success(`Added ${ids.length} image${ids.length === 1 ? "" : "s"}`);
        }
      } catch (error) {
        toast.error(errorMessage(error, "Could not upload that image."));
      } finally {
        setUploadingImages(false);
      }
    },
    [runtime],
  );

  React.useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const state = useCanvasStore.getState();
      if (!state.canEdit || state.editingId !== null) return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      const files = imageFilesFromClipboard(event.clipboardData);
      if (files.length === 0) return;
      event.preventDefault();
      void handleImageFiles(files, null);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [handleImageFiles]);

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-canvas">
      <TopBar board={board} user={user} />
      <div
        ref={surfaceRef}
        className="relative min-h-0 flex-1 overflow-hidden"
        onDragEnter={(event) => {
          const types = Array.from(event.dataTransfer.types);
          if (types.includes(COMPONENT_DRAG_TYPE)) {
            event.preventDefault();
            return;
          }
          if (!types.includes("Files")) return;
          event.preventDefault();
          dragDepthRef.current += 1;
          if (canEdit) setDragActive(true);
        }}
        onDragOver={(event) => {
          const types = Array.from(event.dataTransfer.types);
          if (types.includes(COMPONENT_DRAG_TYPE)) {
            event.preventDefault();
            event.dataTransfer.dropEffect = canEdit ? "copy" : "none";
            return;
          }
          if (!types.includes("Files")) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = canEdit ? "copy" : "none";
        }}
        onDragLeave={(event) => {
          if (!Array.from(event.dataTransfer.types).includes("Files")) return;
          dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
          if (dragDepthRef.current === 0) setDragActive(false);
        }}
        onDrop={(event) => {
          const componentId = event.dataTransfer.getData(COMPONENT_DRAG_TYPE);
          if (componentId) {
            event.preventDefault();
            dragDepthRef.current = 0;
            setDragActive(false);
            if (!canEdit) return;
            const component = getCachedComponent(componentId);
            if (!component) {
              toast.error("That component could not be loaded.");
              return;
            }
            const rect = surfaceRef.current?.getBoundingClientRect();
            const state = useCanvasStore.getState();
            const world = rect
              ? screenToWorld(
                  { x: event.clientX - rect.left, y: event.clientY - rect.top },
                  state.viewport,
                )
              : null;
            const ids = insertComponent(runtime, component, world);
            if (ids.length > 0) toast.success(`Added ${component.name}`);
            return;
          }
          const allFiles = Array.from(event.dataTransfer.files);
          if (allFiles.length === 0 && !Array.from(event.dataTransfer.types).includes("Files")) {
            return;
          }
          event.preventDefault();
          dragDepthRef.current = 0;
          setDragActive(false);
          if (!canEdit) return;
          const files = allFiles.filter(isImageFile);
          if (files.length === 0) {
            if (allFiles.length > 0) {
              toast.error("Only image files can be dropped onto the board.");
            }
            return;
          }
          const rect = surfaceRef.current?.getBoundingClientRect();
          const state = useCanvasStore.getState();
          const world = rect
            ? screenToWorld(
                { x: event.clientX - rect.left, y: event.clientY - rect.top },
                state.viewport,
              )
            : null;
          void handleImageFiles(files, world);
        }}
      >
        {dragActive && canEdit ? (
          <div
            data-testid="image-drop-overlay"
            className="pointer-events-none absolute inset-0 z-panel flex items-center justify-center p-4"
          >
            <div className="absolute inset-3 rounded-2xl border-2 border-dashed border-primary/60 bg-primary/5" />
            <div className="relative flex items-center gap-2 rounded-full border border-border bg-card/95 px-4 py-2 text-sm font-medium text-foreground shadow-md backdrop-blur">
              <ImagePlus className="size-4 text-primary" /> Drop images to add them
            </div>
          </div>
        ) : null}
        <CanvasStage />
        <RemoteCursors />
        <CommentLayer />
        <TextEditorOverlay />
        <ToolPalette />
        <ContextToolbar />
        <div className="absolute right-3 top-3 z-toolbar flex items-start gap-2 sm:right-4">
          {!isGuest ? <ComponentsPanel /> : null}
          <LayersPanel />
        </div>
        {!isGuest ? <SaveComponentDialog /> : null}
        <BoardSearch />
        <Minimap />
        <ZoomControls />
        <OfflineStatus />
        {uploadingImages ? (
          <div className="pointer-events-none absolute bottom-16 left-1/2 z-panel flex -translate-x-1/2 items-center gap-2 rounded-full border border-border bg-card/95 px-4 py-2 text-sm font-medium text-foreground shadow-md backdrop-blur">
            <Spinner /> Uploading image…
          </div>
        ) : null}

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
                  router.push(isGuest ? "/" : "/dashboard");
                  router.refresh();
                }}
              >
                {isGuest ? "Back to home" : "Back to dashboard"}
              </Button>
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
  isGuest = false,
}: {
  board: BoardDto;
  user: UserDto;
  collabUrl: string;
  isGuest?: boolean;
}) {
  const { runtime } = useBoardConnection({
    boardId: board.id,
    boardTitle: board.title,
    collabUrl,
    user,
    role: board.role,
    isGuest,
  });
  return (
    <BoardRuntimeProvider value={runtime}>
      <BoardSurface board={board} user={user} />
      {!isGuest ? <CommandPalette /> : null}
    </BoardRuntimeProvider>
  );
}
