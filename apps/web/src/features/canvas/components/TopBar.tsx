"use client";

import * as React from "react";
import Link from "next/link";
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
  Share2,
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
import { Avatar, Spinner } from "@/components/ui/primitives";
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

  let icon: React.ReactNode;
  let label: string;
  let tone: string;
  let testId = "save-status";

  if (scope === "readonly") {
    icon = <Lock className="size-3.5" />;
    label = "View only";
    tone = "text-muted-foreground";
    testId = "view-only-status";
  } else if (status === "disconnected") {
    icon = <CloudOff className="size-3.5" />;
    label = "Offline — reconnecting…";
    tone = "text-warning";
  } else if (status === "connecting" || !synced) {
    icon = <Spinner className="size-3.5" />;
    label = "Connecting…";
    tone = "text-muted-foreground";
  } else if (saveState === "saving") {
    icon = <Spinner className="size-3.5" />;
    label = "Saving…";
    tone = "text-muted-foreground";
  } else if (saveState === "offline") {
    icon = <CloudOff className="size-3.5" />;
    label = "Offline";
    tone = "text-warning";
  } else {
    icon = <Check className="size-3.5" />;
    label = "Saved";
    tone = "text-success";
  }

  return (
    <span
      data-testid={testId}
      title={version ? `Last persisted version: ${version}` : "Changes are saved automatically"}
      className={cn(
        "hidden items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-xs font-medium sm:inline-flex",
        tone,
      )}
    >
      {icon}
      {label}
    </span>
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
  const [busy, setBusy] = React.useState<"png" | "svg" | null>(null);

  const handleExport = async (kind: "png" | "svg") => {
    if (busy) return;
    setBusy(kind);
    const elements = materializeElements(runtime.doc);
    try {
      if (kind === "png") {
        const { exportBoardToPng } = await import("../export/export-png");
        await exportBoardToPng(elements, board.title);
      } else {
        const { exportBoardToSvg } = await import("../export/export-svg");
        exportBoardToSvg(elements, board.title);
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

export function TopBar({ board, user }: { board: BoardDto; user: UserDto }) {
  const boardRole = useCanvasStore((state) => state.boardRole);
  const canEdit = useCanvasStore((state) => state.canEdit);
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
      <SimpleTooltip label={`Back to ${board.workspaceName}`}>
        <Button variant="ghost" size="icon-sm" asChild className="text-muted-foreground">
          <Link href={`/workspaces/${board.workspaceId}`} aria-label={`Back to ${board.workspaceName}`}>
            <ArrowLeft />
          </Link>
        </Button>
      </SimpleTooltip>
      <div className="flex min-w-0 items-center gap-1.5">
        <BoardTitle board={board} />
        <span className="hidden truncate text-xs text-muted-foreground lg:inline">
          in {board.workspaceName}
        </span>
      </div>

      <div className="ml-auto flex items-center gap-2 sm:gap-2.5">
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
        <Button
          variant="outline"
          size="sm"
          onClick={() => setShareOpen(true)}
          data-testid="share-button"
        >
          <Share2 />
          <span className="hidden sm:inline">Share</span>
        </Button>
        <ExportMenu board={board} />
        <UserMenu user={userDto} />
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
        />
      ) : null}
    </header>
  );
}
