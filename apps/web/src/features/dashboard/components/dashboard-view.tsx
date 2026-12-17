"use client";

import * as React from "react";
import Link from "next/link";
import {
  ChevronLeft,
  ChevronRight,
  FolderKanban,
  LayoutGrid,
  MoreHorizontal,
  Pencil,
  Plus,
  SquarePen,
  Trash2,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import type { BoardDto, Page, Pagination, UserDto, WorkspaceDto } from "@forma/shared";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Badge, Spinner } from "@/components/ui/primitives";
import { apiFetch, errorMessage } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { BoardCard } from "./board-card";
import {
  CreateBoardDialog,
  CreateWorkspaceDialog,
  DeleteDialog,
  RenameDialog,
} from "./dialogs";
import { WorkspaceMembersDialog } from "./workspace-members-dialog";

const PAGE_LIMIT = 9;

type DialogState =
  | { type: "create-workspace" }
  | { type: "create-board"; workspaceId?: string }
  | { type: "rename-workspace"; workspace: WorkspaceDto }
  | { type: "rename-board"; board: BoardDto }
  | { type: "delete-board"; board: BoardDto }
  | { type: "delete-workspace"; workspace: WorkspaceDto }
  | { type: "workspace-members"; workspace: WorkspaceDto }
  | null;

export function DashboardView({
  user,
  workspaces,
  initialBoards,
  activeWorkspace,
}: {
  user: UserDto;
  workspaces: WorkspaceDto[];
  initialBoards: Page<BoardDto>;
  activeWorkspace: WorkspaceDto | null;
}) {
  const [dialog, setDialog] = React.useState<DialogState>(null);
  const [page, setPage] = React.useState(1);
  const [fetched, setFetched] = React.useState<{
    page: number;
    boards: BoardDto[];
    pagination: Pagination;
  } | null>(null);
  const [loadingPage, setLoadingPage] = React.useState(false);

  // A server refresh (after create/rename/delete) resets pagination to page 1.
  React.useEffect(() => {
    setPage(1);
    setFetched(null);
  }, [initialBoards]);

  const usingFetched = fetched !== null && fetched.page === page && page !== 1;
  const boards = usingFetched ? fetched.boards : initialBoards.data;
  const pagination: Pagination = usingFetched
    ? fetched.pagination
    : initialBoards.pagination;
  const currentPage = usingFetched ? page : 1;

  async function goToPage(nextPage: number) {
    if (loadingPage || nextPage === currentPage) return;
    if (nextPage < 1 || nextPage > pagination.totalPages) return;
    if (nextPage === 1) {
      setPage(1);
      setFetched(null);
      return;
    }
    setLoadingPage(true);
    try {
      const params = new URLSearchParams({ page: String(nextPage), limit: String(PAGE_LIMIT) });
      if (activeWorkspace) params.set("workspaceId", activeWorkspace.id);
      const result = await apiFetch<Page<BoardDto>>(`/api/boards?${params.toString()}`);
      setFetched({ page: nextPage, boards: result.data, pagination: result.pagination });
      setPage(nextPage);
    } catch (error) {
      toast.error(errorMessage(error, "Could not load that page of boards."));
    } finally {
      setLoadingPage(false);
    }
  }

  const firstName = user.name.split(/\s+/)[0] ?? user.name;
  const hasWorkspaces = workspaces.length > 0;

  return (
    <div className="grid gap-8 lg:grid-cols-[248px_minmax(0,1fr)]">
      {/* Workspace navigation */}
      <aside className="space-y-1 lg:sticky lg:top-24 lg:self-start" aria-label="Workspaces">
        <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-subtle-foreground">
          Workspaces
        </p>
        <Link
          href="/dashboard"
          className={cn(
            "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
            !activeWorkspace
              ? "bg-primary-soft text-primary-soft-foreground"
              : "text-muted-foreground hover:bg-surface-muted hover:text-foreground",
          )}
        >
          <LayoutGrid className="size-4" />
          All boards
        </Link>
        {workspaces.map((workspace) => {
          const active = activeWorkspace?.id === workspace.id;
          return (
            <Link
              key={workspace.id}
              href={`/workspaces/${workspace.id}`}
              data-testid="workspace-link"
              className={cn(
                "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                active
                  ? "bg-primary-soft text-primary-soft-foreground"
                  : "text-muted-foreground hover:bg-surface-muted hover:text-foreground",
              )}
            >
              <FolderKanban className="size-4 shrink-0" />
              <span className="min-w-0 flex-1 truncate">{workspace.name}</span>
              <span className="text-[11px] font-normal tabular-nums opacity-70">
                {workspace.boardCount}
              </span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setDialog({ type: "create-workspace" })}
          className="mt-2 flex w-full items-center gap-2 rounded-lg border border-dashed border-border-strong px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:border-primary/50 hover:bg-primary-soft/50 hover:text-primary-soft-foreground"
        >
          <Plus className="size-4" /> New workspace
        </button>

        {activeWorkspace ? (
          <div className="mt-6 rounded-xl border border-border bg-card p-4 text-xs leading-relaxed text-muted-foreground shadow-xs">
            <p className="font-medium text-foreground">How sharing works</p>
            <p className="mt-1">
              Boards in this workspace are private. Open a board and use{" "}
              <span className="font-medium text-foreground">Share</span> to invite editors or
              viewers by email.
            </p>
          </div>
        ) : null}
      </aside>

      {/* Main content */}
      <section className="min-w-0">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            {activeWorkspace ? (
              <>
                <div className="flex items-center gap-2">
                  <h1 className="truncate text-2xl font-semibold tracking-tight text-foreground">
                    {activeWorkspace.name}
                  </h1>
                  <Badge variant={activeWorkspace.role === "owner" ? "primary" : "outline"}>
                    {activeWorkspace.role === "owner" ? "Owner" : "Member"}
                  </Badge>
                  {activeWorkspace.role === "owner" ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          aria-label="Workspace actions"
                          className="text-muted-foreground"
                        >
                          <MoreHorizontal />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="start">
                        <DropdownMenuItem
                          onSelect={() =>
                            setDialog({ type: "rename-workspace", workspace: activeWorkspace })
                          }
                        >
                          <Pencil /> Rename workspace
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          variant="destructive"
                          onSelect={() =>
                            setDialog({ type: "delete-workspace", workspace: activeWorkspace })
                          }
                        >
                          <Trash2 /> Delete workspace
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  ) : null}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  {pagination.total} {pagination.total === 1 ? "board" : "boards"} you can open ·{" "}
                  {activeWorkspace.memberCount}{" "}
                  {activeWorkspace.memberCount === 1 ? "member" : "members"}
                </p>
              </>
            ) : (
              <>
                <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                  Welcome back, {firstName}
                </h1>
                <p className="mt-1 text-sm text-muted-foreground">
                  {pagination.total > 0
                    ? `${pagination.total} ${pagination.total === 1 ? "board" : "boards"} across your workspaces, ordered by recent activity.`
                    : "Your boards will show up here, ordered by recent activity."}
                </p>
              </>
            )}
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {activeWorkspace ? (
              <Button
                variant="outline"
                onClick={() =>
                  setDialog({ type: "workspace-members", workspace: activeWorkspace })
                }
                data-testid="workspace-members-button"
              >
                <Users /> Members
              </Button>
            ) : null}
            <Button
              onClick={() =>
                setDialog({
                  type: "create-board",
                  ...(activeWorkspace ? { workspaceId: activeWorkspace.id } : {}),
                })
              }
              disabled={!hasWorkspaces}
              data-testid="new-board-button"
            >
              <Plus /> New board
            </Button>
          </div>
        </div>

        <div className="mt-6">
          {!hasWorkspaces ? (
            <EmptyState
              icon={<FolderKanban className="size-6" />}
              title="Create your first workspace"
              description="Workspaces keep related boards together — one for each project, team or idea. You can invite people to individual boards afterwards."
              action={
                <Button onClick={() => setDialog({ type: "create-workspace" })} data-testid="empty-create-workspace">
                  <Plus /> New workspace
                </Button>
              }
            />
          ) : boards.length === 0 ? (
            <EmptyState
              icon={<SquarePen className="size-6" />}
              title={activeWorkspace ? "No boards here yet" : "No boards yet"}
              description={
                activeWorkspace
                  ? "Start with a blank canvas: shapes, sticky notes, connectors and freehand drawing are all a click away."
                  : "Create a board in one of your workspaces, or ask a teammate to invite you to theirs."
              }
              action={
                <Button
                  onClick={() =>
                    setDialog({
                      type: "create-board",
                      ...(activeWorkspace ? { workspaceId: activeWorkspace.id } : {}),
                    })
                  }
                >
                  <Plus /> New board
                </Button>
              }
            />
          ) : (
            <>
              <div
                className={cn(
                  "grid gap-4 sm:grid-cols-2 xl:grid-cols-3",
                  loadingPage && "pointer-events-none opacity-60",
                )}
                data-testid="boards-grid"
              >
                {boards.map((board) => (
                  <BoardCard
                    key={board.id}
                    board={board}
                    canManage={board.role === "owner"}
                    onRename={(target) => setDialog({ type: "rename-board", board: target })}
                    onDelete={(target) => setDialog({ type: "delete-board", board: target })}
                  />
                ))}
              </div>

              {pagination.totalPages > 1 ? (
                <nav
                  className="mt-8 flex items-center justify-between gap-3"
                  aria-label="Board pagination"
                >
                  <p className="text-xs text-muted-foreground">
                    Page {pagination.page} of {pagination.totalPages} · {pagination.total} boards
                  </p>
                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void goToPage(pagination.page - 1)}
                      disabled={pagination.page <= 1 || loadingPage}
                    >
                      <ChevronLeft /> Previous
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void goToPage(pagination.page + 1)}
                      disabled={pagination.page >= pagination.totalPages || loadingPage}
                    >
                      {loadingPage ? <Spinner /> : null} Next <ChevronRight />
                    </Button>
                  </div>
                </nav>
              ) : null}
            </>
          )}
        </div>
      </section>

      {/* Dialogs */}
      {dialog?.type === "create-workspace" ? (
        <CreateWorkspaceDialog
          open
          onOpenChange={(open) => {
            if (!open) setDialog(null);
          }}
        />
      ) : null}
      {dialog?.type === "create-board" ? (
        <CreateBoardDialog
          open
          onOpenChange={(open) => {
            if (!open) setDialog(null);
          }}
          workspaces={workspaces}
          defaultWorkspaceId={dialog.workspaceId ?? activeWorkspace?.id ?? null}
        />
      ) : null}
      {dialog?.type === "rename-workspace" ? (
        <RenameDialog
          open
          onOpenChange={(open) => {
            if (!open) setDialog(null);
          }}
          title="Rename workspace"
          description="The new name is visible to everyone who can access this workspace."
          label="Workspace name"
          initialValue={dialog.workspace.name}
          maxLength={60}
          endpoint={`/api/workspaces/${dialog.workspace.id}`}
          successMessage="Workspace renamed"
        />
      ) : null}
      {dialog?.type === "rename-board" ? (
        <RenameDialog
          open
          onOpenChange={(open) => {
            if (!open) setDialog(null);
          }}
          title="Rename board"
          description="Choose a short, recognisable title for this board."
          label="Board title"
          initialValue={dialog.board.title}
          maxLength={80}
          endpoint={`/api/boards/${dialog.board.id}`}
          successMessage="Board renamed"
        />
      ) : null}
      {dialog?.type === "delete-board" ? (
        <DeleteDialog
          open
          onOpenChange={(open) => {
            if (!open) setDialog(null);
          }}
          title={`Delete “${dialog.board.title}”?`}
          description="This permanently removes the board, its canvas contents, snapshots and member access for everyone. This cannot be undone."
          confirmLabel="Delete board"
          endpoint={`/api/boards/${dialog.board.id}`}
          successMessage="Board deleted"
        />
      ) : null}
      {dialog?.type === "delete-workspace" ? (
        <DeleteWorkspaceDialog
          workspace={dialog.workspace}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog?.type === "workspace-members" ? (
        <WorkspaceMembersDialog
          open
          onOpenChange={(open) => {
            if (!open) setDialog(null);
          }}
          workspace={dialog.workspace}
          currentUserId={user.id}
        />
      ) : null}
    </div>
  );
}

function DeleteWorkspaceDialog({
  workspace,
  onClose,
}: {
  workspace: WorkspaceDto;
  onClose: () => void;
}) {
  return (
    <DeleteDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={`Delete “${workspace.name}”?`}
      description={`This permanently deletes the workspace, all ${workspace.boardCount} of its boards and their canvas contents for every member. This cannot be undone.`}
      confirmLabel="Delete workspace"
      endpoint={`/api/workspaces/${workspace.id}`}
      successMessage="Workspace deleted"
      onDeleted={() => {
        if (typeof window !== "undefined") window.location.assign("/dashboard");
      }}
    />
  );
}

function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action: React.ReactNode;
}) {
  return (
    <div className="forma-rise flex flex-col items-center justify-center rounded-2xl border border-dashed border-border-strong bg-card/60 px-6 py-16 text-center">
      <span className="mb-4 inline-flex size-12 items-center justify-center rounded-xl bg-surface-muted text-muted-foreground">
        {icon}
      </span>
      <h2 className="text-base font-semibold text-foreground">{title}</h2>
      <p className="mt-1.5 max-w-md text-sm leading-relaxed text-muted-foreground">{description}</p>
      <div className="mt-6">{action}</div>
    </div>
  );
}
