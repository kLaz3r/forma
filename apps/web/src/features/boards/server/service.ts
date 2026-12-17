import { eq, sql } from "drizzle-orm";
import {
  boardDocuments,
  boardMembers,
  boards,
  type BoardAccess,
  type Database,
} from "@forma/db";
import { createEmptyDocumentState } from "@forma/collaboration";
import type { BoardDto, BoardRole, Page } from "@forma/shared";
import { requireBoardAccess } from "@/lib/server/board-access";
import { toIso } from "@/lib/server/dates";
import { requireWorkspaceAccess } from "@/features/workspaces/server/service";

interface BoardRow {
  id: string;
  workspace_id: string;
  workspace_name: string;
  title: string;
  owner_id: string;
  member_role: BoardRole | null;
  created_by: string;
  created_by_name: string;
  member_count: number;
  created_at: Date | string;
  updated_at: Date | string;
}

function effectiveRole(row: BoardRow, userId: string): BoardRole {
  if (row.owner_id === userId) return "owner";
  return row.member_role ?? "viewer";
}

function toDto(row: BoardRow, userId: string): BoardDto {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    workspaceName: row.workspace_name,
    title: row.title,
    role: effectiveRole(row, userId),
    createdById: row.created_by,
    createdByName: row.created_by_name,
    memberCount: row.member_count,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

/**
 * Member count including the implicit workspace owner (who always has owner
 * access even without a board_members row).
 */
const MEMBER_COUNT_SQL = sql`(
  (select count(*)::int from board_members m where m.board_id = b.id)
  + (case when exists (
      select 1 from board_members m2
      where m2.board_id = b.id and m2.user_id = w.owner_id
    ) then 0 else 1 end)
)`;

export interface ListBoardsOptions {
  workspaceId?: string | undefined;
  page: number;
  limit: number;
}

/**
 * Lists boards the user can open, newest activity first.
 *  - with `workspaceId`: requires access to that workspace (403/404 otherwise)
 *    and returns the boards inside it that the user may open;
 *  - without: every board the user owns or was invited to, across workspaces.
 */
export async function listBoards(
  db: Database,
  userId: string,
  options: ListBoardsOptions,
): Promise<Page<BoardDto>> {
  const { workspaceId } = options;
  if (workspaceId) {
    await requireWorkspaceAccess(db, userId, workspaceId, "member");
  }
  const offset = (options.page - 1) * options.limit;

  const rowsResult = await db.execute<BoardRow & Record<string, unknown>>(sql`
    select
      b.id,
      b.workspace_id,
      w.name as workspace_name,
      b.title,
      w.owner_id,
      bm.role as member_role,
      b.created_by,
      u.name as created_by_name,
      ${MEMBER_COUNT_SQL} as member_count,
      b.created_at,
      b.updated_at
    from boards b
    join workspaces w on w.id = b.workspace_id
    join users u on u.id = b.created_by
    left join board_members bm on bm.board_id = b.id and bm.user_id = ${userId}
    where (w.owner_id = ${userId} or bm.user_id is not null)
      ${workspaceId ? sql`and b.workspace_id = ${workspaceId}` : sql``}
    order by b.updated_at desc, b.id desc
    limit ${options.limit} offset ${offset}
  `);

  const countResult = await db.execute<{ total: number } & Record<string, unknown>>(sql`
    select count(*)::int as total
    from boards b
    join workspaces w on w.id = b.workspace_id
    left join board_members bm on bm.board_id = b.id and bm.user_id = ${userId}
    where (w.owner_id = ${userId} or bm.user_id is not null)
      ${workspaceId ? sql`and b.workspace_id = ${workspaceId}` : sql``}
  `);
  const total = countResult.rows[0]?.total ?? 0;
  return {
    data: rowsResult.rows.map((row) => toDto(row, userId)),
    pagination: {
      page: options.page,
      limit: options.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / options.limit)),
    },
  };
}

export interface BoardDetail {
  board: BoardDto;
  access: BoardAccess;
}

async function boardRow(db: Database, userId: string, boardId: string): Promise<BoardRow | null> {
  const result = await db.execute<BoardRow & Record<string, unknown>>(sql`
    select
      b.id,
      b.workspace_id,
      w.name as workspace_name,
      b.title,
      w.owner_id,
      bm.role as member_role,
      b.created_by,
      u.name as created_by_name,
      ${MEMBER_COUNT_SQL} as member_count,
      b.created_at,
      b.updated_at
    from boards b
    join workspaces w on w.id = b.workspace_id
    join users u on u.id = b.created_by
    left join board_members bm on bm.board_id = b.id and bm.user_id = ${userId}
    where b.id = ${boardId}
    limit 1
  `);
  return result.rows[0] ?? null;
}

/** Board metadata + effective role; throws 404/403 via requireBoardAccess. */
export async function getBoardDetail(
  db: Database,
  userId: string,
  boardId: string,
  minimumRole: BoardRole = "viewer",
): Promise<BoardDetail> {
  const access = await requireBoardAccess(db, userId, boardId, minimumRole);
  const row = await boardRow(db, userId, boardId);
  if (!row) {
    // Board was deleted between the access check and the row query.
    const { ApiError } = await import("@/lib/server/api");
    throw new ApiError(404, "NOT_FOUND", "Board not found.");
  }
  return { board: toDto(row, userId), access };
}

export interface CreateBoardInput {
  workspaceId: string;
  title: string;
}

/**
 * Creates a board inside a workspace the user belongs to. The creator becomes
 * an explicit board owner, an empty Yjs document is seeded, and all of it is
 * done in one transaction.
 */
export async function createBoard(
  db: Database,
  userId: string,
  input: CreateBoardInput,
): Promise<BoardDetail> {
  await requireWorkspaceAccess(db, userId, input.workspaceId, "member");
  const boardId = await db.transaction(async (tx) => {
    const inserted = await tx
      .insert(boards)
      .values({ workspaceId: input.workspaceId, createdBy: userId, title: input.title })
      .returning({ id: boards.id });
    const board = inserted[0];
    if (!board) throw new Error("Board insert returned no row");
    await tx.insert(boardMembers).values({ boardId: board.id, userId, role: "owner" });
    await tx
      .insert(boardDocuments)
      .values({
        boardId: board.id,
        state: Buffer.from(createEmptyDocumentState()),
        version: 0,
      })
      .onConflictDoNothing();
    return board.id;
  });
  return getBoardDetail(db, userId, boardId, "viewer");
}

/** Renames a board (editors and owners). */
export async function renameBoard(
  db: Database,
  userId: string,
  boardId: string,
  title: string,
): Promise<BoardDetail> {
  await requireBoardAccess(db, userId, boardId, "editor");
  await db.update(boards).set({ title, updatedAt: new Date() }).where(eq(boards.id, boardId));
  return getBoardDetail(db, userId, boardId, "viewer");
}

/**
 * Deletes a board (board owners and the workspace owner). Memberships, the
 * persisted document and snapshots are removed by cascading foreign keys; the
 * collaboration server closes remaining connections on its next revalidation.
 */
export async function deleteBoard(db: Database, userId: string, boardId: string): Promise<void> {
  await requireBoardAccess(db, userId, boardId, "owner");
  await db.delete(boards).where(eq(boards.id, boardId));
}
