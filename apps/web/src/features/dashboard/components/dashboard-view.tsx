"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  Archive,
  ChevronLeft,
  ChevronRight,
  FolderKanban,
  LayoutGrid,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  SquarePen,
  Star,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import type { BoardDto, BoardTemplateId, Page, Pagination, UserDto, WorkspaceDto } from "@forma/shared";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Badge, Spinner } from "@/components/ui/primitives";
import type { InitialBoardFilters } from "@/features/boards/server/filters";
import { apiFetch, errorMessage } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { BoardCard } from "./board-card";
import {
  CreateBoardDialog,
  CreateWorkspaceDialog,
  DeleteDialog,
  MoveBoardDialog,
  RenameDialog,
} from "./dialogs";
import { WorkspaceMembersDialog } from "./workspace-members-dialog";
import { WorkspaceActivityDialog } from "@/features/activity/components/workspace-activity-dialog";

const PAGE_LIMIT = 9;

type DialogState =
  | { type: "create-workspace" }
  | { type: "create-board"; workspaceId?: string; template?: BoardTemplateId }
  | { type: "rename-workspace"; workspace: WorkspaceDto }
  | { type: "rename-board"; board: BoardDto }
  | { type: "delete-board"; board: BoardDto }
  | { type: "move-board"; board: BoardDto }
  | { type: "delete-workspace"; workspace: WorkspaceDto }
  | { type: "workspace-members"; workspace: WorkspaceDto }
  | { type: "workspace-activity"; workspace: WorkspaceDto }
  | null;

export function DashboardView({
  user,
  workspaces,
  initialBoards,
  activeWorkspace,
  initialFilters,
  initialTemplate = null,
}: {
  user: UserDto;
  workspaces: WorkspaceDto[];
  initialBoards: Page<BoardDto>;
  activeWorkspace: WorkspaceDto | null;
  initialFilters: InitialBoardFilters;
  initialTemplate?: BoardTemplateId | null;
}) {
  const router = useRouter();
  const [dialog, setDialog] = React.useState<DialogState>(() =>
    initialTemplate && workspaces.length > 0
      ? { type: "create-board", template: initialTemplate }
      : null,
  );
  const [fetched, setFetched] = React.useState<Page<BoardDto> | null>(null);
  const [loadingBoards, setLoadingBoards] = React.useState(false);
  const [queryInput, setQueryInput] = React.useState(initialFilters.query);
  const [appliedQuery, setAppliedQuery] = React.useState(initialFilters.query);
  const [sort, setSort] = React.useState<"recent" | "name" | "created">(initialFilters.sort);
  const [showFavorites, setShowFavorites] = React.useState(initialFilters.favorites);
  const [showArchived, setShowArchived] = React.useState(initialFilters.archived);
  const mountedRef = React.useRef(false);

  const filtersActive =
    appliedQuery.trim().length > 0 || sort !== "recent" || showFavorites || showArchived;

  const display: Page<BoardDto> = fetched ?? initialBoards;
  const boards = display.data;
  const pagination: Pagination = display.pagination;

  function syncUrl(
    pageNumber: number,
    values: {
      query: string;
      sort: "recent" | "name" | "created";
      favorites: boolean;
      archived: boolean;
    },
  ) {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams();
    const query = values.query.trim();
    if (query.length > 0) params.set("q", query);
    if (values.sort !== "recent") params.set("sort", values.sort);
    if (values.favorites) params.set("favorite", "true");
    if (values.archived) params.set("archived", "true");
    if (pageNumber > 1) params.set("page", String(pageNumber));
    const qs = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
  }

  async function fetchBoards(
    nextPage: number,
    overrides: {
      query?: string;
      sort?: "recent" | "name" | "created";
      favorites?: boolean;
      archived?: boolean;
    } = {},
  ) {
    const query = overrides.query ?? appliedQuery;
    const nextSort = overrides.sort ?? sort;
    const favorites = overrides.favorites ?? showFavorites;
    const archived = overrides.archived ?? showArchived;
    setLoadingBoards(true);
    try {
      const params = new URLSearchParams({
        page: String(nextPage),
        limit: String(PAGE_LIMIT),
        sort: nextSort,
      });
      if (activeWorkspace) params.set("workspaceId", activeWorkspace.id);
      if (query.trim().length > 0) params.set("q", query.trim());
      if (favorites) params.set("favorite", "true");
      if (archived) params.set("archived", "true");
      const result = await apiFetch<Page<BoardDto>>(`/api/boards?${params.toString()}`);
      setFetched(result);
      syncUrl(nextPage, { query, sort: nextSort, favorites, archived });
    } catch (error) {
      toast.error(errorMessage(error, "Could not load boards."));
    } finally {
      setLoadingBoards(false);
    }
  }

  async function refreshAfterMutation() {
    if (filtersActive) await fetchBoards(1);
    else router.refresh();
  }

  function clearFilters() {
    setQueryInput("");
    setAppliedQuery("");
    setSort("recent");
    setShowFavorites(false);
    setShowArchived(false);
    syncUrl(1, { query: "", sort: "recent", favorites: false, archived: false });
    void fetchBoards(1, { query: "", sort: "recent", favorites: false, archived: false });
  }

  // A server refresh (after create/rename/delete/move) resets to page 1.
  React.useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }
    if (filtersActive) {
      void fetchBoards(1);
    } else {
      setFetched(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialBoards]);

  async function goToPage(nextPage: number) {
    if (loadingBoards) return;
    if (nextPage === pagination.page) return;
    if (nextPage < 1 || nextPage > pagination.totalPages) return;
    if (nextPage === 1 && !filtersActive) {
      setFetched(null);
      syncUrl(1, {
        query: appliedQuery,
        sort,
        favorites: showFavorites,
        archived: showArchived,
      });
      return;
    }
    await fetchBoards(nextPage);
  }

  async function handleToggleFavorite(board: BoardDto) {
    try {
      await apiFetch(`/api/boards/${board.id}/favorite`, {
        method: board.isFavorite ? "DELETE" : "POST",
      });
      toast.success(board.isFavorite ? "Removed from favourites" : "Added to favourites");
      if (showFavorites) await fetchBoards(1);
      else router.refresh();
    } catch (error) {
      toast.error(errorMessage(error, "Could not update favourites."));
    }
  }

  async function handleDuplicate(board: BoardDto) {
    try {
      const response = await apiFetch<{ data: BoardDto }>(`/api/boards/${board.id}/duplicate`, {
        method: "POST",
      });
      toast.success(`Created “${response.data.title}”`);
      await refreshAfterMutation();
    } catch (error) {
      toast.error(errorMessage(error, "Could not duplicate the board."));
    }
  }

  async function handleArchive(board: BoardDto) {
    const archive = !board.archivedAt;
    try {
      await apiFetch(`/api/boards/${board.id}/archive`, {
        method: archive ? "POST" : "DELETE",
      });
      toast.success(archive ? "Board archived" : "Board restored");
      await refreshAfterMutation();
    } catch (error) {
      toast.error(errorMessage(error, archive ? "Could not archive the board." : "Could not restore the board."));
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
                        <DropdownMenuItem
                          onSelect={() =>
                            setDialog({ type: "workspace-activity", workspace: activeWorkspace })
                          }
                          data-testid="workspace-activity-menu-item"
                        >
                          <Activity /> Activity log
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

        <div className="mt-6 space-y-5">
          {hasWorkspaces ? (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center" data-testid="board-filters">
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  const nextQuery = queryInput.trim();
                  setAppliedQuery(nextQuery);
                  void fetchBoards(1, { query: nextQuery });
                }}
                className="relative min-w-0 flex-1"
              >
                <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  value={queryInput}
                  onChange={(event) => setQueryInput(event.target.value)}
                  placeholder="Search boards by title…"
                  aria-label="Search boards"
                  data-testid="board-search-input"
                  className="h-9 w-full rounded-md border border-input bg-card pl-8 pr-3 text-sm shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/25"
                />
              </form>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Sort boards"
                  value={sort}
                  onChange={(event) => {
                    const nextSort = event.target.value as "recent" | "name" | "created";
                    setSort(nextSort);
                    void fetchBoards(1, { sort: nextSort });
                  }}
                  className="h-9 rounded-md border border-input bg-card px-2.5 text-sm shadow-xs focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/25"
                >
                  <option value="recent">Recent activity</option>
                  <option value="name">Name A–Z</option>
                  <option value="created">Newest first</option>
                </select>
                <Button
                  variant={showFavorites ? "default" : "outline"}
                  size="sm"
                  aria-pressed={showFavorites}
                  data-testid="filter-favorites"
                  onClick={() => {
                    const next = !showFavorites;
                    setShowFavorites(next);
                    void fetchBoards(1, { favorites: next });
                  }}
                >
                  <Star className={showFavorites ? "fill-current" : undefined} /> Favourites
                </Button>
                <Button
                  variant={showArchived ? "default" : "outline"}
                  size="sm"
                  aria-pressed={showArchived}
                  data-testid="filter-archived"
                  onClick={() => {
                    const next = !showArchived;
                    setShowArchived(next);
                    void fetchBoards(1, { archived: next });
                  }}
                >
                  <Archive /> Archived
                </Button>
                {filtersActive ? (
                  <Button variant="ghost" size="sm" onClick={clearFilters} data-testid="clear-filters">
                    <X /> Clear
                  </Button>
                ) : null}
              </div>
            </div>
          ) : null}

          {!hasWorkspaces ? (
            <EmptyState
              icon={<FolderKanban className="size-6" />}
              title="Create your first workspace"
              description="Workspaces keep related boards together, one for each project, team or idea. You can invite people to individual boards afterwards."
              action={
                <Button onClick={() => setDialog({ type: "create-workspace" })} data-testid="empty-create-workspace">
                  <Plus /> New workspace
                </Button>
              }
            />
          ) : boards.length === 0 ? (
            filtersActive ? (
              <EmptyState
                icon={<Search className="size-6" />}
                title={showArchived ? "No archived boards" : "No boards match these filters"}
                description="Try a different search, or clear the filters to see all boards again."
                action={
                  <Button variant="outline" onClick={clearFilters} data-testid="empty-clear-filters">
                    <X /> Clear filters
                  </Button>
                }
              />
            ) : (
              <EmptyState
                icon={<SquarePen className="size-6" />}
                title={activeWorkspace ? "No boards here yet" : "No boards yet"}
                description={
                  activeWorkspace
                    ? "Start with a blank canvas or pick a template: shapes, sticky notes, connectors and freehand drawing are all a click away."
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
            )
          ) : (
            <>
              <div
                className={cn(
                  "grid gap-4 sm:grid-cols-2 xl:grid-cols-3",
                  loadingBoards && "pointer-events-none opacity-60",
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
                    onToggleFavorite={(target) => void handleToggleFavorite(target)}
                    onDuplicate={(target) => void handleDuplicate(target)}
                    onArchive={(target) => void handleArchive(target)}
                    onMove={(target) => setDialog({ type: "move-board", board: target })}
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
                      disabled={pagination.page <= 1 || loadingBoards}
                    >
                      <ChevronLeft /> Previous
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void goToPage(pagination.page + 1)}
                      disabled={pagination.page >= pagination.totalPages || loadingBoards}
                    >
                      {loadingBoards ? <Spinner /> : null} Next <ChevronRight />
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
            if (!open) {
              setDialog(null);
              if (initialTemplate && typeof window !== "undefined") {
                const url = new URL(window.location.href);
                url.searchParams.delete("newBoard");
                window.history.replaceState(null, "", url.toString());
              }
            }
          }}
          workspaces={workspaces}
          defaultWorkspaceId={dialog.workspaceId ?? activeWorkspace?.id ?? null}
          defaultTemplate={dialog.template}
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
      {dialog?.type === "move-board" ? (
        <MoveBoardDialog
          open
          onOpenChange={(open) => {
            if (!open) setDialog(null);
          }}
          board={dialog.board}
          workspaces={workspaces}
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
      {dialog?.type === "workspace-activity" ? (
        <WorkspaceActivityDialog
          open
          onOpenChange={(open) => {
            if (!open) setDialog(null);
          }}
          workspace={dialog.workspace}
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
