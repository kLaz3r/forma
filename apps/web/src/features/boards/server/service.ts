import { randomUUID } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import * as Y from "yjs";
import {
  assets,
  boardDocuments,
  boardFavorites,
  boardMembers,
  boards,
  workspaces,
  type BoardAccess,
  type Database,
} from "@forma/db";
import { createEmptyDocumentState } from "@forma/collaboration";
import { createElements, initDocument, materializeElements } from "@forma/canvas-core";
import { LIMITS, type BoardDto, type BoardRole, type BoardTemplateId, type Page } from "@forma/shared";
import { ApiError } from "@/lib/server/api";
import {
  requireBoardAccess,
  requireBoardAccessForActor,
  toBoardPrincipal,
  type BoardActor,
} from "@/lib/server/board-access";
import { notifyBoardAccessChanged } from "@/lib/server/collab-notify";
import { copyStoredAsset, deleteStoredAssets } from "@/lib/server/asset-storage";
import { listBoardAssetPathnames } from "./assets";
import { toIso } from "@/lib/server/dates";
import { requireWorkspaceAccess } from "@/features/workspaces/server/service";
import { createTemplateDocumentState } from "./templates";
import { recordActivity } from "@/features/activity/server/service";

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
  is_favorite: boolean | null;
  archived_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

function toDto(row: BoardRow, role: BoardRole): BoardDto {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    workspaceName: row.workspace_name,
    title: row.title,
    role,
    createdById: row.created_by,
    createdByName: row.created_by_name,
    memberCount: row.member_count,
    isFavorite: Boolean(row.is_favorite),
    archivedAt: row.archived_at ? toIso(row.archived_at) : null,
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
  q?: string | undefined;
  sort?: "recent" | "name" | "created" | undefined;
  favorite?: "true" | "false" | undefined;
  archived?: "true" | "false" | undefined;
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
  const search = options.q?.trim() ?? "";
  const archivedFilter =
    options.archived === "true"
      ? sql`and b.archived_at is not null`
      : sql`and b.archived_at is null`;
  const searchFilter = search.length > 0 ? sql`and b.title ilike ${`%${search}%`}` : sql``;
  const favoriteFilter =
    options.favorite === "true"
      ? sql`and exists (select 1 from board_favorites f where f.board_id = b.id and f.user_id = ${userId})`
      : options.favorite === "false"
        ? sql`and not exists (select 1 from board_favorites f where f.board_id = b.id and f.user_id = ${userId})`
        : sql``;
  const orderBy =
    options.sort === "name"
      ? sql`lower(b.title) asc, b.id asc`
      : options.sort === "created"
        ? sql`b.created_at desc, b.id desc`
        : sql`b.updated_at desc, b.id desc`;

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
      exists (
        select 1 from board_favorites bf
        where bf.board_id = b.id and bf.user_id = ${userId}
      ) as is_favorite,
      b.archived_at,
      b.created_at,
      b.updated_at
    from boards b
    join workspaces w on w.id = b.workspace_id
    join users u on u.id = b.created_by
    left join board_members bm on bm.board_id = b.id and bm.user_id = ${userId}
    where (w.owner_id = ${userId} or bm.user_id is not null)
      ${workspaceId ? sql`and b.workspace_id = ${workspaceId}` : sql``}
      ${archivedFilter}
      ${searchFilter}
      ${favoriteFilter}
    order by ${orderBy}
    limit ${options.limit} offset ${offset}
  `);

  const countResult = await db.execute<{ total: number } & Record<string, unknown>>(sql`
    select count(*)::int as total
    from boards b
    join workspaces w on w.id = b.workspace_id
    left join board_members bm on bm.board_id = b.id and bm.user_id = ${userId}
    where (w.owner_id = ${userId} or bm.user_id is not null)
      ${workspaceId ? sql`and b.workspace_id = ${workspaceId}` : sql``}
      ${archivedFilter}
      ${searchFilter}
      ${favoriteFilter}
  `);
  const total = countResult.rows[0]?.total ?? 0;
  return {
    data: rowsResult.rows.map((row) => {
      const role: BoardRole =
        row.owner_id === userId ? "owner" : ((row.member_role ?? "viewer") as BoardRole);
      return toDto(row, role);
    }),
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

async function boardRow(
  db: Database,
  favoriteKey: string,
  boardId: string,
): Promise<BoardRow | null> {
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
      exists (
        select 1 from board_favorites bf
        where bf.board_id = b.id and bf.user_id = ${favoriteKey}
      ) as is_favorite,
      b.archived_at,
      b.created_at,
      b.updated_at
    from boards b
    join workspaces w on w.id = b.workspace_id
    join users u on u.id = b.created_by
    left join board_members bm on bm.board_id = b.id and bm.user_id = ${favoriteKey}
    where b.id = ${boardId}
    limit 1
  `);
  return result.rows[0] ?? null;
}

/** Board metadata + effective role; throws 404/403 via board access checks. */
export async function getBoardDetail(
  db: Database,
  actor: BoardActor,
  boardId: string,
  minimumRole: BoardRole = "viewer",
): Promise<BoardDetail> {
  const principal = toBoardPrincipal(actor);
  const access = await requireBoardAccessForActor(db, principal, boardId, minimumRole);
  const favoriteKey = principal.kind === "user" ? principal.userId : "";
  const row = await boardRow(db, favoriteKey, boardId);
  if (!row) {
    // Board was deleted between the access check and the row query.
    const { ApiError } = await import("@/lib/server/api");
    throw new ApiError(404, "NOT_FOUND", "Board not found.");
  }
  return { board: toDto(row, access.role), access };
}

export interface CreateBoardInput {
  workspaceId: string;
  title: string;
  template?: BoardTemplateId | undefined;
}

/**
 * Creates a board inside a workspace the user belongs to. The creator becomes
 * an explicit board owner, an empty Yjs document is seeded, and all of it is
 * done in one transaction.
 */
async function assertWorkspaceBoardQuota(
  executor: Pick<Database, "execute">,
  workspaceId: string,
): Promise<void> {
  const result = await executor.execute<{ count: number } & Record<string, unknown>>(
    sql`select count(*)::int as count from boards where workspace_id = ${workspaceId}`,
  );
  if ((result.rows[0]?.count ?? 0) >= LIMITS.maxBoardsPerWorkspace) {
    throw new ApiError(
      409,
      "CONFLICT",
      `This workspace has reached the limit of ${LIMITS.maxBoardsPerWorkspace} boards.`,
    );
  }
}

export async function createBoard(
  db: Database,
  userId: string,
  input: CreateBoardInput,
): Promise<BoardDetail> {
  await requireWorkspaceAccess(db, userId, input.workspaceId, "member");
  const boardId = await db.transaction(async (tx) => {
    await assertWorkspaceBoardQuota(tx, input.workspaceId);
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
        state: Buffer.from(
          input.template && input.template !== "blank"
            ? createTemplateDocumentState(input.template)
            : createEmptyDocumentState(),
        ),
        version: 0,
      })
      .onConflictDoNothing();
    await tx
      .update(workspaces)
      .set({ updatedAt: new Date() })
      .where(eq(workspaces.id, input.workspaceId));
    return board.id;
  });
  const detail = await getBoardDetail(db, userId, boardId, "viewer");
  await recordActivity(db, {
    workspaceId: input.workspaceId,
    boardId,
    actorId: userId,
    action: "board.created",
    targetType: "board",
    targetId: boardId,
    targetLabel: detail.board.title,
    ...(input.template ? { metadata: { template: input.template } } : {}),
  });
  return detail;
}

/** Renames a board (editors and owners). */
export async function renameBoard(
  db: Database,
  actor: BoardActor,
  boardId: string,
  title: string,
): Promise<BoardDetail> {
  const access = await requireBoardAccessForActor(db, actor, boardId, "editor");
  await db.update(boards).set({ title, updatedAt: new Date() }).where(eq(boards.id, boardId));
  await db
    .update(workspaces)
    .set({ updatedAt: new Date() })
    .where(eq(workspaces.id, access.workspaceId));
  const principal = toBoardPrincipal(actor);
  await recordActivity(db, {
    workspaceId: access.workspaceId,
    boardId,
    actorId: principal.kind === "user" ? principal.userId : null,
    actorName: principal.kind === "guest" ? principal.name : null,
    action: "board.renamed",
    targetType: "board",
    targetId: boardId,
    targetLabel: title,
  });
  return getBoardDetail(db, actor, boardId, "viewer");
}

/**
 * Deletes a board (board owners and the workspace owner). Memberships, the
 * persisted document and snapshots are removed by cascading foreign keys; the
 * collaboration server closes remaining connections on its next revalidation.
 */
export async function deleteBoard(db: Database, userId: string, boardId: string): Promise<void> {
  const access = await requireBoardAccess(db, userId, boardId, "owner");
  const titleRows = await db
    .select({ title: boards.title })
    .from(boards)
    .where(eq(boards.id, boardId))
    .limit(1);
  const assetPathnames = await listBoardAssetPathnames(db, boardId);
  await db.delete(boards).where(eq(boards.id, boardId));
  await notifyBoardAccessChanged(db, boardId);
  await deleteStoredAssets(assetPathnames);
  await recordActivity(db, {
    workspaceId: access.workspaceId,
    boardId: null,
    actorId: userId,
    action: "board.deleted",
    targetType: "board",
    targetId: boardId,
    targetLabel: titleRows[0]?.title ?? null,
  });
}

/** Stars or unstars a board for the current user (any board member). */
export async function setBoardFavorite(
  db: Database,
  userId: string,
  boardId: string,
  favorite: boolean,
): Promise<void> {
  await requireBoardAccess(db, userId, boardId, "viewer");
  if (favorite) {
    await db.insert(boardFavorites).values({ boardId, userId }).onConflictDoNothing();
  } else {
    await db
      .delete(boardFavorites)
      .where(and(eq(boardFavorites.boardId, boardId), eq(boardFavorites.userId, userId)));
  }
}

/** Archives or restores a board (board owner / workspace owner). */
export async function setBoardArchived(
  db: Database,
  userId: string,
  boardId: string,
  archived: boolean,
): Promise<BoardDetail> {
  const access = await requireBoardAccess(db, userId, boardId, "owner");
  const titleRows = await db
    .select({ title: boards.title })
    .from(boards)
    .where(eq(boards.id, boardId))
    .limit(1);
  await db
    .update(boards)
    .set({ archivedAt: archived ? new Date() : null })
    .where(eq(boards.id, boardId));
  await recordActivity(db, {
    workspaceId: access.workspaceId,
    boardId,
    actorId: userId,
    action: archived ? "board.archived" : "board.restored",
    targetType: "board",
    targetId: boardId,
    targetLabel: titleRows[0]?.title ?? null,
  });
  return getBoardDetail(db, userId, boardId, "viewer");
}

/** Copies a board and its persisted content into a new board in the same workspace. */
export async function duplicateBoard(
  db: Database,
  userId: string,
  boardId: string,
): Promise<BoardDetail> {
  const access = await requireBoardAccess(db, userId, boardId, "editor");
  await requireWorkspaceAccess(db, userId, access.workspaceId, "member");
  const sourceRows = await db
    .select({ title: boards.title, workspaceId: boards.workspaceId })
    .from(boards)
    .where(eq(boards.id, boardId))
    .limit(1);
  const source = sourceRows[0];
  if (!source) throw new ApiError(404, "NOT_FOUND", "Board not found.");
  const docRows = await db
    .select({ state: boardDocuments.state })
    .from(boardDocuments)
    .where(eq(boardDocuments.boardId, boardId))
    .limit(1);
  const state = docRows[0]?.state;
  const copyTitle = `${source.title} (copy)`.slice(0, 80);
  const newBoardId = randomUUID();

  // Copy image assets and remap references inside the duplicated document.
  let copiedState = state ?? createEmptyDocumentState();
  const copiedAssets: Array<{
    id: string;
    pathname: string;
    mimeType: string;
    sizeBytes: number;
    width: number;
    height: number;
  }> = [];
  if (state && state.length > 0) {
    const sourceDoc = new Y.Doc();
    Y.applyUpdate(sourceDoc, state);
    const elements = materializeElements(sourceDoc);
    sourceDoc.destroy();
    const imageAssetIds = [
      ...new Set(
        elements
          .filter((element) => element.type === "image")
          .map((element) => (element.type === "image" ? element.assetId : "")),
      ),
    ];
    if (imageAssetIds.length > 0) {
      const assetRows = await db
        .select()
        .from(assets)
        .where(and(eq(assets.boardId, boardId), inArray(assets.id, imageAssetIds)));
      const idMap = new Map<string, string>();
      for (const asset of assetRows) {
        const newAssetId = randomUUID();
        const ext = asset.pathname.split(".").pop() || "img";
        const newPathname = `boards/${newBoardId}/${randomUUID()}.${ext}`;
        await copyStoredAsset(asset.pathname, newPathname);
        idMap.set(asset.id, newAssetId);
        copiedAssets.push({
          id: newAssetId,
          pathname: newPathname,
          mimeType: asset.mimeType,
          sizeBytes: asset.sizeBytes,
          width: asset.width,
          height: asset.height,
        });
      }
      if (idMap.size > 0) {
        const remapped = elements.map((element) =>
          element.type === "image"
            ? { ...element, assetId: idMap.get(element.assetId) ?? element.assetId }
            : element,
        );
        const copyDoc = new Y.Doc();
        try {
          initDocument(copyDoc);
          createElements(copyDoc, remapped);
          copiedState = Y.encodeStateAsUpdate(copyDoc);
        } finally {
          copyDoc.destroy();
        }
      }
    }
  }

  const newBoard = await db.transaction(async (tx) => {
    await assertWorkspaceBoardQuota(tx, source.workspaceId);
    const inserted = await tx
      .insert(boards)
      .values({
        id: newBoardId,
        workspaceId: source.workspaceId,
        createdBy: userId,
        title: copyTitle,
      })
      .returning({ id: boards.id });
    const id = inserted[0]?.id;
    if (!id) throw new ApiError(500, "INTERNAL_ERROR", "Could not duplicate the board.");
    await tx.insert(boardMembers).values({ boardId: id, userId, role: "owner" });
    await tx
      .insert(boardDocuments)
      .values({
        boardId: id,
        state: Buffer.from(copiedState),
        version: 0,
      })
      .onConflictDoNothing();
    for (const asset of copiedAssets) {
      await tx.insert(assets).values({
        id: asset.id,
        boardId: id,
        createdBy: userId,
        pathname: asset.pathname,
        mimeType: asset.mimeType,
        sizeBytes: asset.sizeBytes,
        width: asset.width,
        height: asset.height,
      });
    }
    await tx
      .update(workspaces)
      .set({ updatedAt: new Date() })
      .where(eq(workspaces.id, source.workspaceId));
    return id;
  });
  const detail = await getBoardDetail(db, userId, newBoard, "viewer");
  await recordActivity(db, {
    workspaceId: source.workspaceId,
    boardId: newBoard,
    actorId: userId,
    action: "board.duplicated",
    targetType: "board",
    targetId: newBoard,
    targetLabel: copyTitle,
    metadata: { sourceBoardId: boardId },
  });
  return detail;
}

/** Moves a board into another workspace (board owner, member of target workspace). */
export async function moveBoard(
  db: Database,
  userId: string,
  boardId: string,
  targetWorkspaceId: string,
): Promise<BoardDetail> {
  await requireBoardAccess(db, userId, boardId, "owner");
  await requireWorkspaceAccess(db, userId, targetWorkspaceId, "member");
  const currentRows = await db
    .select({ workspaceId: boards.workspaceId })
    .from(boards)
    .where(eq(boards.id, boardId))
    .limit(1);
  const previousWorkspaceId = currentRows[0]?.workspaceId;
  if (previousWorkspaceId && previousWorkspaceId !== targetWorkspaceId) {
    await assertWorkspaceBoardQuota(db, targetWorkspaceId);
  }
  await db
    .update(boards)
    .set({ workspaceId: targetWorkspaceId, updatedAt: new Date() })
    .where(eq(boards.id, boardId));
  const now = new Date();
  await db
    .update(workspaces)
    .set({ updatedAt: now })
    .where(eq(workspaces.id, targetWorkspaceId));
  if (previousWorkspaceId && previousWorkspaceId !== targetWorkspaceId) {
    await db
      .update(workspaces)
      .set({ updatedAt: now })
      .where(eq(workspaces.id, previousWorkspaceId));
  }
  await notifyBoardAccessChanged(db, boardId);
  const movedDetail = await getBoardDetail(db, userId, boardId, "viewer");
  await recordActivity(db, {
    workspaceId: targetWorkspaceId,
    boardId,
    actorId: userId,
    action: "board.moved",
    targetType: "board",
    targetId: boardId,
    targetLabel: movedDetail.board.title,
    metadata: { fromWorkspaceId: previousWorkspaceId ?? null, toWorkspaceId: targetWorkspaceId },
  });
  return movedDetail;
}
