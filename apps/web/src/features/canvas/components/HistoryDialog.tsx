"use client";

import * as React from "react";
import { History, RotateCcw, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import type { BoardSnapshotDto } from "@forma/shared";
import { serializeSvg, type CanvasElement, type ElementType } from "@forma/canvas-core";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/primitives";
import { apiFetch, errorMessage } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { restoreElementsFromSnapshot } from "../actions";
import { useBoardRuntime } from "../runtime";
import { useCanvasStore } from "../store";

const ELEMENT_LABELS: Record<ElementType, [singular: string, plural: string]> = {
  rectangle: ["rectangle", "rectangles"],
  ellipse: ["ellipse", "ellipses"],
  diamond: ["diamond", "diamonds"],
  text: ["text block", "text blocks"],
  sticky: ["sticky note", "sticky notes"],
  connector: ["connector", "connectors"],
  freehand: ["drawing", "drawings"],
  image: ["image", "images"],
  frame: ["frame", "frames"],
};

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function describeElements(elements: CanvasElement[]): string {
  if (elements.length === 0) return "Empty board";
  const counts = new Map<ElementType, number>();
  for (const element of elements) {
    counts.set(element.type, (counts.get(element.type) ?? 0) + 1);
  }
  const parts = [...counts.entries()].map(([type, count]) => {
    const [singular, plural] = ELEMENT_LABELS[type];
    return `${count} ${count === 1 ? singular : plural}`;
  });
  return `${elements.length} ${elements.length === 1 ? "element" : "elements"} · ${parts.join(", ")}`;
}

interface SnapshotDetail {
  snapshot: BoardSnapshotDto;
  elements: CanvasElement[];
}

export function HistoryDialog({
  open,
  onOpenChange,
  boardId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  boardId: string;
}) {
  const runtime = useBoardRuntime();
  const canEdit = useCanvasStore((state) => state.canEdit);
  const [snapshots, setSnapshots] = React.useState<BoardSnapshotDto[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [detail, setDetail] = React.useState<SnapshotDetail | null>(null);
  const [detailLoading, setDetailLoading] = React.useState(false);
  const [detailError, setDetailError] = React.useState<string | null>(null);
  const [confirming, setConfirming] = React.useState(false);
  const [restoring, setRestoring] = React.useState(false);
  const [restoreError, setRestoreError] = React.useState<string | null>(null);
  const detailRequest = React.useRef(0);

  const loadSnapshots = React.useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const response = await apiFetch<{ data: BoardSnapshotDto[] }>(
        `/api/boards/${boardId}/snapshots`,
      );
      setSnapshots(response.data);
    } catch (error) {
      setLoadError(errorMessage(error, "Could not load version history."));
    } finally {
      setLoading(false);
    }
  }, [boardId]);

  React.useEffect(() => {
    if (!open) return;
    detailRequest.current += 1;
    setSelectedId(null);
    setDetail(null);
    setDetailError(null);
    setDetailLoading(false);
    setConfirming(false);
    setRestoreError(null);
    void loadSnapshots();
  }, [open, loadSnapshots]);

  async function selectSnapshot(snapshot: BoardSnapshotDto) {
    if (restoring) return;
    const requestId = detailRequest.current + 1;
    detailRequest.current = requestId;
    setSelectedId(snapshot.id);
    setConfirming(false);
    setRestoreError(null);
    setDetail(null);
    setDetailError(null);
    setDetailLoading(true);
    try {
      const response = await apiFetch<{ data: SnapshotDetail }>(
        `/api/boards/${boardId}/snapshots/${snapshot.id}`,
      );
      if (detailRequest.current !== requestId) return;
      setDetail(response.data);
    } catch (error) {
      if (detailRequest.current !== requestId) return;
      setDetailError(errorMessage(error, "Could not load this snapshot."));
    } finally {
      if (detailRequest.current === requestId) setDetailLoading(false);
    }
  }

  async function handleRestore() {
    if (!detail || restoring || !canEdit) return;
    setRestoring(true);
    setRestoreError(null);
    try {
      const response = await apiFetch<{ data: SnapshotDetail }>(
        `/api/boards/${boardId}/snapshots/${detail.snapshot.id}/restore`,
        { method: "POST" },
      );
      restoreElementsFromSnapshot(runtime, response.data.elements);
      toast.success(`Restored the board to ${formatTimestamp(response.data.snapshot.createdAt)}`);
      onOpenChange(false);
    } catch (error) {
      setRestoreError(
        errorMessage(error, "Could not restore this snapshot. Check your connection and try again."),
      );
    } finally {
      setRestoring(false);
    }
  }

  const selectedSnapshot = snapshots.find((snapshot) => snapshot.id === selectedId) ?? null;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!restoring) onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-lg" data-testid="history-dialog">
        <DialogHeader>
          <DialogTitle>Version history</DialogTitle>
          <DialogDescription>
            Snapshots are saved automatically as this board changes. Restoring replaces the canvas
            for everyone on the board.
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-xl border border-border">
          <div className="flex items-center gap-2 border-b border-border px-3 py-2 text-xs font-medium text-muted-foreground">
            <History className="size-3.5" /> Snapshots
            {loading ? <Spinner className="size-3.5" /> : null}
          </div>
          {loadError ? (
            <div className="space-y-2 px-3 py-4 text-sm">
              <p className="text-destructive">{loadError}</p>
              <Button variant="outline" size="sm" onClick={() => void loadSnapshots()}>
                Try again
              </Button>
            </div>
          ) : snapshots.length === 0 && !loading ? (
            <p className="px-3 py-4 text-sm text-muted-foreground">
              No snapshots yet. Snapshots are created automatically as the board changes.
            </p>
          ) : (
            <ul
              className="scrollbar-thin max-h-56 divide-y divide-border overflow-y-auto"
              data-testid="snapshot-list"
            >
              {snapshots.map((snapshot) => (
                <li key={snapshot.id}>
                  <button
                    type="button"
                    disabled={restoring}
                    aria-pressed={selectedId === snapshot.id}
                    onClick={() => void selectSnapshot(snapshot)}
                    data-testid="snapshot-item"
                    className={cn(
                      "flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm transition-colors hover:bg-surface-muted disabled:opacity-60",
                      selectedId === snapshot.id && "bg-primary-soft text-primary-soft-foreground",
                    )}
                  >
                    <span className="font-medium">{formatTimestamp(snapshot.createdAt)}</span>
                    <span className="text-xs tabular-nums text-muted-foreground">
                      Version {snapshot.version}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {selectedSnapshot ? (
          <div
            className="rounded-xl border border-border p-3 text-sm"
            data-testid="snapshot-preview"
            aria-live="polite"
          >
            {detailLoading ? (
              <div className="flex items-center gap-2 text-muted-foreground">
                <Spinner /> Loading snapshot…
              </div>
            ) : detailError ? (
              <div className="space-y-2">
                <p className="text-destructive">{detailError}</p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void selectSnapshot(selectedSnapshot)}
                >
                  Try again
                </Button>
              </div>
            ) : detail ? (
              <>
                <div className="mb-3 overflow-hidden rounded-lg border border-border bg-white">
                  <img
                    src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(
                      serializeSvg(detail.elements, { padding: 24, background: "#FFFFFF" }),
                    )}`}
                    alt="Snapshot preview"
                    width={640}
                    height={160}
                    decoding="async"
                    data-testid="snapshot-preview-image"
                    className="h-40 w-full object-contain"
                  />
                </div>
                <p className="font-medium text-foreground">{describeElements(detail.elements)}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Saved {formatTimestamp(detail.snapshot.createdAt)}.
                </p>
                {restoreError ? (
                  <p
                    role="alert"
                    className="mt-3 rounded-md bg-destructive-soft px-3 py-2 text-sm text-destructive"
                  >
                    {restoreError}
                  </p>
                ) : null}
                {canEdit ? (
                  confirming ? (
                    <div className="mt-3 space-y-2 rounded-lg border border-warning/30 bg-warning-soft px-3 py-2.5 text-xs text-warning">
                      <p className="flex items-start gap-2 font-medium">
                        <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
                        This replaces everything on the board for every collaborator. The current
                        board is saved as a snapshot first.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="destructive"
                          disabled={restoring}
                          onClick={() => void handleRestore()}
                          data-testid="confirm-restore-button"
                        >
                          {restoring ? <Spinner /> : <RotateCcw />} Replace board
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={restoring}
                          onClick={() => setConfirming(false)}
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      className="mt-3"
                      onClick={() => setConfirming(true)}
                      data-testid="restore-snapshot-button"
                    >
                      <RotateCcw /> Restore this version
                    </Button>
                  )
                ) : (
                  <p className="mt-3 text-xs text-muted-foreground">
                    Only editors and owners can restore snapshots.
                  </p>
                )}
              </>
            ) : null}
          </div>
        ) : snapshots.length > 0 && !loading ? (
          <p className="text-xs text-muted-foreground">
            Select a snapshot to preview and restore it.
          </p>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
