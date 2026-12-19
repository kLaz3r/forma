"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  CloudOff,
  Download,
  FileCode,
  History,
  Image as ImageIcon,
  Lock,
  Redo2,
  Share2,
  TriangleAlert,
  Undo2,
} from "lucide-react";
import { toast } from "sonner";
import { materializeElements } from "@forma/canvas-core";
import type { BoardDto, PresenceUser, UserDto } from "@forma/shared";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ThemeToggle } from "@/components/theme-toggle";
import { useTheme } from "@/components/theme-provider";
import { CommandPaletteButton } from "@/features/command-palette/command-palette";
import { Avatar, Badge, Spinner } from "@/components/ui/primitives";
import { SimpleTooltip } from "@/components/ui/tooltip";
import { UserMenu } from "@/features/shell/components/app-header";
import { apiFetch, errorMessage } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { useBoardRuntime } from "../runtime";
import { useCanvasStore } from "../store";
import { HistoryDialog } from "./HistoryDialog";
import { ShareDialog } from "./ShareDialog";

function BoardTitle({ board }: { board: BoardDto }) {
  const canEdit = useCanvasStore((state) => state.canEdit);
  const [title, setTitle] = React.useState(board.title);
  const [editing, setEditing] = React.useState(false);
  const [draft, setDraft] = React.useState(board.title);
  const [saving, setSaving] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    setTitle(board.title);
  }, [board.title]);

  React.useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editing]);

  const save = async () => {
    if (saving) return;
    const next = draft.trim();
    if (!next || next === title) {
      setDraft(title);
      setEditing(false);
      return;
    }
    setSaving(true);
    try {
      const response = await apiFetch<{ data: BoardDto }>(`/api/boards/${board.id}`, {
        method: "PATCH",
        json: { title: next },
      });
      setTitle(response.data.title);
      setEditing(false);
      toast.success("Board renamed");
    } catch (error) {
      toast.error(errorMessage(error, "Could not rename the board."));
      setDraft(title);
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  if (editing) {
    return (
      <input
        ref={inputRef}
        value={draft}
        maxLength={80}
        disabled={saving}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => void save()}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            event.currentTarget.blur();
          } else if (event.key === "Escape") {
            event.preventDefault();
            setDraft(title);
            setEditing(false);
          }
        }}
        aria-label="Board title"
        data-testid="board-title-input"
        className="h-8 w-56 rounded-md border border-ring bg-card px-2 text-[15px] font-semibold text-foreground shadow-xs outline-none ring-2 ring-ring/20"
      />
    );
  }

  return (
    <button
      type="button"
      disabled={!canEdit}
      onClick={() => {
        if (!canEdit) return;
        setDraft(title);
        setEditing(true);
      }}
      title={canEdit ? "Click to rename" : title}
      data-testid="board-title"
      className="max-w-[36vw] truncate rounded-md px-2 py-1 text-left text-[15px] font-semibold text-foreground transition-colors hover:bg-surface-muted disabled:cursor-default disabled:hover:bg-transparent"
    >
      {title}
    </button>
  );
}

function SaveStatus() {
  const status = useCanvasStore((state) => state.status);
  const synced = useCanvasStore((state) => state.synced);
  const saveState = useCanvasStore((state) => state.saveState);
  const scope = useCanvasStore((state) => state.scope);
  const version = useCanvasStore((state) => state.persistedVersion);
  const unsyncedChanges = useCanvasStore((state) => state.unsyncedChanges);
  const lastSyncedAt = useCanvasStore((state) => state.lastSyncedAt);
  const syncError = useCanvasStore((state) => state.syncError);
  const offlineStorageError = useCanvasStore((state) => state.offlineStorageError);

  const offline = status === "disconnected" || saveState === "offline";
  const failed =
    Boolean(syncError) &&
    !(syncError ?? "").includes("Reconnecting") ||
    saveState === "error" ||
    Boolean(offlineStorageError);

  let icon: React.ReactNode;
  let label: string;
  let tone: string;
  let testId = "save-status";
  let syncState = "saved";
  const countSuffix =
    unsyncedChanges > 0
      ? ` · ${unsyncedChanges} unsynced change${unsyncedChanges === 1 ? "" : "s"}`
      : "";

  if (scope === "readonly" && !offline && !failed) {
    icon = <Lock className="size-3.5" />;
    label = "View only";
    tone = "text-muted-foreground";
    testId = "view-only-status";
    syncState = "view-only";
  } else if (failed && !offline) {
    icon = <TriangleAlert className="size-3.5" />;
    label = `Sync failed${countSuffix}`;
    tone = "text-destructive";
    syncState = "error";
  } else if (offline) {
    icon = <CloudOff className="size-3.5" />;
    label = unsyncedChanges > 0 ? `Offline${countSuffix}` : "Offline";
    tone = "text-warning";
    syncState = "offline";
  } else if (status === "connecting" || !synced) {
    icon = <Spinner className="size-3.5" />;
    label = unsyncedChanges > 0 ? `Connecting${countSuffix}` : "Connecting…";
    tone = "text-muted-foreground";
    syncState = "connecting";
  } else if (saveState === "saving" || unsyncedChanges > 0) {
    icon = <Spinner className="size-3.5" />;
    label =
      unsyncedChanges > 0
        ? `Saving ${unsyncedChanges} unsynced change${unsyncedChanges === 1 ? "" : "s"}…`
        : "Saving…";
    tone = "text-muted-foreground";
    syncState = "saving";
  } else {
    icon = <Check className="size-3.5" />;
    label = "Saved";
    tone = "text-success";
  }

  const titleParts = [
    version ? `Last persisted version: ${version}` : "Changes are saved automatically",
    lastSyncedAt
      ? `Last synced ${new Date(lastSyncedAt).toLocaleTimeString()}`
      : null,
    unsyncedChanges > 0
      ? `${unsyncedChanges} unsynced change${unsyncedChanges === 1 ? "" : "s"}`
      : null,
    syncError,
    offlineStorageError,
  ].filter((part): part is string => Boolean(part));

  return (
    <span
      data-testid={testId}
      data-sync-state={syncState}
      title={titleParts.join(" · ")}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-2 py-1 text-[11px] font-medium sm:px-2.5 sm:text-xs",
        tone,
      )}
    >
      {icon}
      <span className="max-w-[10rem] truncate sm:max-w-none">{label}</span>
    </span>
  );
}

function HistoryControls() {
  const runtime = useBoardRuntime();
  const canUndo = useCanvasStore((state) => state.canUndo);
  const canRedo = useCanvasStore((state) => state.canRedo);
  const canEdit = useCanvasStore((state) => state.canEdit);

  return (
    <div className="hidden items-center gap-0.5 sm:flex">
      <SimpleTooltip label="Undo (Ctrl/⌘ Z)">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Undo"
          data-testid="undo-button"
          disabled={!canEdit || !canUndo}
          className="text-muted-foreground"
          onClick={() => {
            runtime.history.undo();
            runtime.notifyLocalEdit();
          }}
        >
          <Undo2 />
        </Button>
      </SimpleTooltip>
      <SimpleTooltip label="Redo (Ctrl/⌘ Shift Z)">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Redo"
          data-testid="redo-button"
          disabled={!canEdit || !canRedo}
          className="text-muted-foreground"
          onClick={() => {
            runtime.history.redo();
            runtime.notifyLocalEdit();
          }}
        >
          <Redo2 />
        </Button>
      </SimpleTooltip>
    </div>
  );
}

function PresenceAvatars() {
  const selfUser = useCanvasStore((state) => state.selfUser);
  const presence = useCanvasStore((state) => state.presence);

  const users = React.useMemo(() => {
    const map = new Map<string, PresenceUser>();
    if (selfUser) map.set(selfUser.id, selfUser);
    for (const entry of presence) {
      if (!map.has(entry.state.user.id)) map.set(entry.state.user.id, entry.state.user);
    }
    return [...map.values()];
  }, [selfUser, presence]);

  const shown = users.slice(0, 4);
  const extra = users.length - shown.length;

  return (
    <div className="hidden items-center sm:flex" data-testid="presence-avatars" aria-label="People on this board">
      <div className="flex -space-x-1.5">
        {shown.map((user) => (
          <SimpleTooltip
            key={user.id}
            label={user.id === selfUser?.id ? `${user.name} (you)` : `${user.name} · online`}
          >
            <span className="rounded-full">
              <Avatar name={user.name} src={user.avatarUrl} seed={user.id} size="sm" />
            </span>
          </SimpleTooltip>
        ))}
        {extra > 0 ? (
          <span className="inline-flex size-7 items-center justify-center rounded-full bg-surface-muted text-[11px] font-medium text-muted-foreground ring-2 ring-card">
            +{extra}
          </span>
        ) : null}
      </div>
    </div>
  );
}

function ExportMenu({ board }: { board: BoardDto }) {
  const runtime = useBoardRuntime();
  const { theme } = useTheme();
  const sketchRendering = useCanvasStore((state) => state.sketchRendering);
  const [busy, setBusy] = React.useState<"png" | "svg" | null>(null);

  const handleExport = async (kind: "png" | "svg") => {
    if (busy) return;
    setBusy(kind);
    const elements = materializeElements(runtime.doc).filter((element) => !element.hidden);
    try {
      if (kind === "png") {
        const { exportBoardToPng } = await import("../export/export-png");
        await exportBoardToPng(elements, board.title, theme, sketchRendering);
      } else {
        const { exportBoardToSvg } = await import("../export/export-svg");
        await exportBoardToSvg(elements, board.title, theme, sketchRendering);
      }
      toast.success(
        elements.length === 0
          ? `Exported an empty board as ${kind.toUpperCase()}`
          : `Exported ${elements.length} element${elements.length === 1 ? "" : "s"} as ${kind.toUpperCase()}`,
      );
    } catch (error) {
      console.error("[export] failed", error);
      toast.error("Export failed. Please try again.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" disabled={busy !== null} data-testid="export-menu">
          {busy ? <Spinner /> : <Download />}
          <span className="hidden md:inline">Export</span>
          <ChevronDown className="size-3 text-subtle-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuItem onSelect={() => void handleExport("png")}>
          <ImageIcon /> Export as PNG
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void handleExport("svg")}>
          <FileCode /> Export as SVG
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function GuestControls({ boardId, name }: { boardId: string; name: string }) {
  const router = useRouter();
  const [leaving, setLeaving] = React.useState(false);

  async function leave() {
    if (leaving) return;
    setLeaving(true);
    try {
      await apiFetch("/api/guests/leave", { method: "POST", json: { boardId } });
    } catch {
      // Clearing the local cookie is best-effort; navigating away is enough.
    }
    router.push("/");
    router.refresh();
  }

  return (
    <div className="flex items-center gap-2">
      <Badge variant="outline" data-testid="guest-badge" title={`Guest: ${name}`}>
        Guest · {name}
      </Badge>
      <Button
        variant="outline"
        size="sm"
        disabled={leaving}
        onClick={() => void leave()}
        data-testid="guest-leave-button"
      >
        Leave
      </Button>
    </div>
  );
}

export function TopBar({ board, user }: { board: BoardDto; user: UserDto }) {
  const boardRole = useCanvasStore((state) => state.boardRole);
  const canEdit = useCanvasStore((state) => state.canEdit);
  const isGuest = useCanvasStore((state) => state.isGuest);
  const [shareOpen, setShareOpen] = React.useState(false);
  const [historyOpen, setHistoryOpen] = React.useState(false);

  const userDto: UserDto = {
    id: user.id,
    name: user.name,
    email: user.email,
    avatarUrl: user.avatarUrl,
  };
  const canManage = boardRole === "owner" && canEdit;

  return (
    <header className="relative z-panel flex h-14 shrink-0 items-center gap-2 border-b border-border bg-card/95 px-2.5 backdrop-blur sm:px-3">
      <SimpleTooltip label={isGuest ? "Back to Forma home" : `Back to ${board.workspaceName}`}>
        <Button variant="ghost" size="icon-sm" asChild className="text-muted-foreground">
          <Link
            href={isGuest ? "/" : `/workspaces/${board.workspaceId}`}
            aria-label={isGuest ? "Back to Forma home" : `Back to ${board.workspaceName}`}
          >
            <ArrowLeft />
          </Link>
        </Button>
      </SimpleTooltip>
      <div className="flex min-w-0 items-center gap-1.5">
        <BoardTitle board={board} />
        <span className="hidden truncate text-xs text-muted-foreground lg:inline">
          {isGuest ? "guest access" : `in ${board.workspaceName}`}
        </span>
      </div>

      <div className="ml-auto flex items-center gap-2 sm:gap-2.5">
        <HistoryControls />
        <SaveStatus />
        <PresenceAvatars />
        <Button
          variant="outline"
          size="sm"
          onClick={() => setHistoryOpen(true)}
          aria-label="Version history"
          data-testid="history-button"
        >
          <History />
          <span className="hidden md:inline">History</span>
        </Button>
        {!isGuest || canManage ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShareOpen(true)}
            data-testid="share-button"
          >
            <Share2 />
            <span className="hidden sm:inline">Share</span>
          </Button>
        ) : null}
        <ExportMenu board={board} />
        {!isGuest ? <CommandPaletteButton className="hidden sm:inline-flex" /> : null}
        <ThemeToggle />
        {isGuest ? (
          <GuestControls boardId={board.id} name={user.name} />
        ) : (
          <UserMenu user={userDto} />
        )}
      </div>

      {historyOpen ? (
        <HistoryDialog open={historyOpen} onOpenChange={setHistoryOpen} boardId={board.id} />
      ) : null}
      {shareOpen ? (
        <ShareDialog
          open={shareOpen}
          onOpenChange={setShareOpen}
          board={board}
          currentUserId={user.id}
          canManage={canManage}
          guestMode={isGuest}
        />
      ) : null}
    </header>
  );
}
