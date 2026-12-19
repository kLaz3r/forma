"use client";

import Link from "next/link";
import {
  Archive,
  CopyPlus,
  Crown,
  FolderKanban,
  MoreHorizontal,
  Pencil,
  RotateCcw,
  SquarePen,
  Star,
  Trash2,
  Users,
} from "lucide-react";
import type { BoardDto } from "@forma/shared";
import { Badge } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn, formatRelativeTime } from "@/lib/utils";

export function RoleBadge({ role }: { role: BoardDto["role"] }) {
  if (role === "owner") {
    return (
      <Badge variant="primary">
        <Crown /> Owner
      </Badge>
    );
  }
  if (role === "editor") return <Badge variant="outline">Editor</Badge>;
  return <Badge variant="neutral">Viewer</Badge>;
}

const PREVIEW_VARIANTS = [
  { bg: "from-indigo-50 to-white", shapeA: "bg-amber-200 border-amber-300", shapeB: "bg-indigo-100 border-indigo-300" },
  { bg: "from-emerald-50 to-white", shapeA: "bg-sky-200 border-sky-300", shapeB: "bg-rose-100 border-rose-300" },
  { bg: "from-amber-50 to-white", shapeA: "bg-violet-200 border-violet-300", shapeB: "bg-emerald-100 border-emerald-300" },
  { bg: "from-rose-50 to-white", shapeA: "bg-amber-200 border-amber-300", shapeB: "bg-sky-200 border-sky-300" },
] as const;

function previewVariant(id: string): (typeof PREVIEW_VARIANTS)[number] {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) hash = (hash * 31 + id.charCodeAt(i)) | 0;
  return PREVIEW_VARIANTS[Math.abs(hash) % PREVIEW_VARIANTS.length] ?? PREVIEW_VARIANTS[0];
}

/** Deterministic decorative thumbnail derived from the board id. */
export function BoardPreview({ boardId, className }: { boardId: string; className?: string }) {
  const variant = previewVariant(boardId);
  return (
    <div
      className={cn(
        "relative overflow-hidden border-b border-border bg-gradient-to-br",
        variant.bg,
        className,
      )}
      aria-hidden="true"
    >
      <div className="absolute inset-0 forma-dot-grid opacity-40" />
      <div
        className={cn(
          "absolute left-[12%] top-[20%] h-10 w-16 rotate-[-4deg] rounded-md border shadow-xs",
          variant.shapeA,
        )}
      />
      <div
        className={cn(
          "absolute left-[46%] top-[16%] h-8 w-8 rounded-full border shadow-xs",
          variant.shapeB,
        )}
      />
      <div
        className={cn(
          "absolute left-[44%] top-[52%] h-9 w-20 rotate-[3deg] rounded-md border shadow-xs",
          variant.shapeB,
        )}
      />
      <svg className="absolute inset-0 size-full" viewBox="0 0 300 120" preserveAspectRatio="none">
        <path d="M 78 46 C 108 46, 110 32, 138 30" stroke="#94A3B8" strokeWidth="1.5" fill="none" />
        <path d="M 164 74 L 134 76" stroke="#94A3B8" strokeWidth="1.5" fill="none" />
      </svg>
      <div className="absolute right-[10%] top-[54%] h-7 w-14 rounded-md border border-zinc-300 bg-white shadow-xs" />
    </div>
  );
}

export function BoardCard({
  board,
  canManage,
  onRename,
  onDelete,
  onToggleFavorite,
  onDuplicate,
  onArchive,
  onMove,
}: {
  board: BoardDto;
  canManage: boolean;
  onRename: (board: BoardDto) => void;
  onDelete: (board: BoardDto) => void;
  onToggleFavorite: (board: BoardDto) => void;
  onDuplicate: (board: BoardDto) => void;
  onArchive: (board: BoardDto) => void;
  onMove: (board: BoardDto) => void;
}) {
  return (
    <div
      data-testid="board-card"
      className="group relative flex flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xs transition-[box-shadow,transform,border-color] duration-200 hover:-translate-y-0.5 hover:border-border-strong hover:shadow-md"
    >
      <Link
        href={`/boards/${board.id}`}
        className="relative block outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        aria-label={`Open board ${board.title}`}
      >
        <BoardPreview boardId={board.id} className="h-28" />
        {/* Real document preview; falls back to the decorative thumbnail on error. */}
        <img
          src={`/api/boards/${board.id}/preview`}
          alt=""
          width={400}
          height={112}
          loading="lazy"
          decoding="async"
          draggable={false}
          data-testid="board-preview-image"
          className="absolute inset-0 h-28 w-full bg-white object-contain"
          onError={(event) => {
            event.currentTarget.style.display = "none";
          }}
        />
      </Link>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <Link
              href={`/boards/${board.id}`}
              className="block truncate text-[15px] font-semibold text-foreground outline-none hover:text-primary focus-visible:underline"
            >
              {board.title}
            </Link>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">{board.workspaceName}</p>
          </div>
          {canManage || board.role !== "viewer" ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Board actions for ${board.title}`}
                  className="-mr-1 -mt-1 text-muted-foreground opacity-80 sm:opacity-0 sm:group-hover:opacity-100 data-[state=open]:opacity-100"
                >
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem asChild>
                  <Link href={`/boards/${board.id}`}>
                    <SquarePen /> Open board
                  </Link>
                </DropdownMenuItem>
                {board.role !== "viewer" ? (
                  <>
                    <DropdownMenuItem onSelect={() => onRename(board)}>
                      <Pencil /> Rename
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => onDuplicate(board)}>
                      <CopyPlus /> Duplicate
                    </DropdownMenuItem>
                  </>
                ) : null}
                {canManage ? (
                  <>
                    <DropdownMenuItem onSelect={() => onMove(board)}>
                      <FolderKanban /> Move to workspace…
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => onArchive(board)}>
                      {board.archivedAt ? <RotateCcw /> : <Archive />}
                      {board.archivedAt ? "Restore from archive" : "Archive"}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem variant="destructive" onSelect={() => onDelete(board)}>
                      <Trash2 /> Delete
                    </DropdownMenuItem>
                  </>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
        <div className="mt-auto flex items-center justify-between gap-2 pt-2">
          <div className="flex items-center gap-1.5">
            <RoleBadge role={board.role} />
            <button
              type="button"
              aria-label={board.isFavorite ? `Remove ${board.title} from favourites` : `Add ${board.title} to favourites`}
              aria-pressed={board.isFavorite}
              title={board.isFavorite ? "Remove from favourites" : "Add to favourites"}
              data-testid="board-favorite-button"
              onClick={() => onToggleFavorite(board)}
              className="flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground"
            >
              <Star
                className={
                  board.isFavorite ? "size-3.5 fill-amber-400 text-amber-500" : "size-3.5"
                }
              />
            </button>
            {board.archivedAt ? <Badge variant="neutral">Archived</Badge> : null}
          </div>
          <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
            <span className="inline-flex items-center gap-1" title={`${board.memberCount} member${board.memberCount === 1 ? "" : "s"}`}>
              <Users className="size-3" /> {board.memberCount}
            </span>
            <span aria-hidden="true">·</span>
            <span
              title={`Last updated ${new Date(board.updatedAt).toUTCString()}`}
              suppressHydrationWarning
            >
              {formatRelativeTime(board.updatedAt)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
