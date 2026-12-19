"use client";

import * as React from "react";
import { CloudOff, RefreshCw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Spinner } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { useBoardRuntime } from "../runtime";
import { useCanvasStore } from "../store";

function formatSyncTime(timestamp: number | null): string | null {
  if (!timestamp) return null;
  return new Date(timestamp).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function OfflineStatus() {
  const runtime = useBoardRuntime();
  const status = useCanvasStore((state) => state.status);
  const synced = useCanvasStore((state) => state.synced);
  const saveState = useCanvasStore((state) => state.saveState);
  const accessRevoked = useCanvasStore((state) => state.accessRevoked);
  const unsyncedChanges = useCanvasStore((state) => state.unsyncedChanges);
  const lastSyncedAt = useCanvasStore((state) => state.lastSyncedAt);
  const syncError = useCanvasStore((state) => state.syncError);
  const offlineStorageError = useCanvasStore((state) => state.offlineStorageError);
  const [retryPending, setRetryPending] = React.useState(false);
  const [announcement, setAnnouncement] = React.useState("");

  React.useEffect(() => {
    if (status === "connected" || synced) setRetryPending(false);
  }, [status, synced]);

  React.useEffect(() => {
    if (accessRevoked) {
      setAnnouncement("Your access to this board has changed.");
    } else if (status === "disconnected" || saveState === "offline") {
      setAnnouncement("Connection lost. You are offline; edits will sync when you reconnect.");
    } else if (syncError) {
      setAnnouncement(`Sync error: ${syncError}`);
    } else if (synced) {
      setAnnouncement("Connected. All changes are synced.");
    } else {
      setAnnouncement("Connecting to sync server.");
    }
  }, [status, saveState, synced, syncError, accessRevoked]);

  const retry = () => {
    setRetryPending(true);
    runtime.retryConnection?.();
    window.setTimeout(() => setRetryPending(false), 5_000);
  };

  if (accessRevoked) return null;

  const offline = status === "disconnected" || saveState === "offline";
  const failed = Boolean(syncError) || saveState === "error";
  const connecting = status === "connecting" || !synced;
  const lastSync = formatSyncTime(lastSyncedAt);
  const countLabel = `${unsyncedChanges} unsynced change${unsyncedChanges === 1 ? "" : "s"}`;

  const overlayHeadline = !offline && failed && !syncError?.includes("Reconnecting")
    ? "Sync failed"
    : offline
      ? "You're offline"
      : "Connecting to sync…";

  const errorBanner = synced && (failed || offlineStorageError);

  return (
    <>
      <div
        className="sr-only"
        role="status"
        aria-live="polite"
        aria-atomic="true"
        data-testid="sync-announcement"
      >
        {announcement}
      </div>
      {!synced ? (
        <div
          data-testid="connection-overlay"
          className="pointer-events-none absolute inset-0 z-panel flex items-start justify-center p-4 pt-20"
        >
          <div
            role="status"
            aria-live="polite"
            data-sync-state={offline ? "offline" : failed ? "error" : "connecting"}
            className={cn(
              "pointer-events-auto flex max-w-md flex-col items-center gap-2 rounded-xl border bg-card/95 px-4 py-3 text-sm shadow-md backdrop-blur",
              failed && !offline
                ? "border-destructive/40"
                : offline
                  ? "border-warning/40"
                  : "border-border",
            )}
          >
            <div className="flex flex-wrap items-center justify-center gap-2 font-medium text-foreground">
              {offline ? (
                <CloudOff className="size-4 text-warning" />
              ) : failed ? (
                <TriangleAlert className="size-4 text-destructive" />
              ) : (
                <Spinner className="size-4 text-primary" />
              )}
              <span>{overlayHeadline}</span>
              {unsyncedChanges > 0 ? (
                <Badge
                  variant={offline ? "warning" : "primary"}
                  data-testid="unsynced-count"
                >
                  {countLabel}
                </Badge>
              ) : null}
            </div>
            <p className="text-center text-xs leading-relaxed text-muted-foreground">
              {offline
                ? "Your edits are saved on this device and will sync automatically when the connection returns."
                : failed
                  ? syncError ?? "Synchronization failed. Retry to reconnect."
                  : "Loading the latest board state…"}
            </p>
            {syncError && offline ? (
              <p
                role="alert"
                className="rounded-md bg-warning-soft px-2.5 py-1.5 text-center text-xs text-warning"
              >
                {syncError}
              </p>
            ) : null}
            {offlineStorageError ? (
              <p
                role="alert"
                className="rounded-md bg-destructive-soft px-2.5 py-1.5 text-center text-xs text-destructive"
              >
                {offlineStorageError}
              </p>
            ) : null}
            <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="retry-sync"
                disabled={retryPending}
                onClick={retry}
              >
                {retryPending ? (
                  <Spinner className="size-3.5" />
                ) : (
                  <RefreshCw className="size-3.5" />
                )}
                {retryPending || (connecting && !offline && !failed)
                  ? "Retrying…"
                  : "Retry now"}
              </Button>
              {lastSync ? (
                <span data-testid="last-synced" className="text-[11px] text-muted-foreground">
                  Last synced {lastSync}
                </span>
              ) : null}
            </div>
          </div>
        </div>
      ) : errorBanner ? (
        <div className="pointer-events-none absolute inset-x-0 top-16 z-panel flex justify-center px-4">
          <div
            role="alert"
            data-testid="sync-error-banner"
            className="pointer-events-auto flex max-w-xl flex-wrap items-center gap-2 rounded-xl border border-destructive/40 bg-card/95 px-3 py-2 text-xs text-foreground shadow-md backdrop-blur"
          >
            <TriangleAlert className="size-4 shrink-0 text-destructive" />
            <span className="min-w-0 flex-1">
              {offlineStorageError ?? syncError ?? "Synchronization failed."}
            </span>
            {syncError ? (
              <Button
                type="button"
                variant="outline"
                size="xs"
                data-testid="retry-sync-banner"
                disabled={retryPending}
                onClick={retry}
              >
                <RefreshCw className="size-3" /> Retry
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
}
