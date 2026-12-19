import { eq, sql } from "drizzle-orm";
import {
  assets,
  boards,
  resolveWorkspaceAccess,
  workspaceMembers,
  workspaces,
  type Database,
  type WorkspaceAccess,
} from "@forma/db";
import type { WorkspaceDto } from "@forma/shared";
import { ApiError } from "@/lib/server/api";
import { notifyBoardAccessChanged } from "@/lib/server/collab-notify";
import { deleteStoredAssets } from "@/lib/server/asset-storage";
import { toIso } from "@/lib/server/dates";
import { recordActivity } from "@/features/activity/server/service";

interface WorkspaceRow {
  id: string;
  name: string;
  owner_id: string;
  created_at: Date | string;
  updated_at: Date | string;
  role: "owner" | "member";
  board_count: number;
  member_count: number;
}

function toDto(row: WorkspaceRow): WorkspaceDto {
  return {
    id: row.id,
    name: row.name,
    ownerId: row.owner_id,
    role: row.role,
    boardCount: row.board_count,
    memberCount: row.member_count,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

/**
 * Accessible workspaces for a user. Board counts only include boards the user
 * can actually open (everything for the owner, explicitly shared boards for
 * workspace members).
 */
export async function listWorkspaces(db: Database, userId: string): Promise<WorkspaceDto[]> {
  const result = await db.execute<WorkspaceRow & Record<string, unknown>>(sql`
    select
      w.id,
      w.name,
      w.owner_id,
      w.created_at,
      w.updated_at,
      case when w.owner_id = ${userId} then 'owner' else 'member' end as role,
      (
        select count(*)::int from boards b
        where b.workspace_id = w.id
          and b.archived_at is null
          and (
            w.owner_id = ${userId}
            or exists (
              select 1 from board_members bm
              where bm.board_id = b.id and bm.user_id = ${userId}
            )
          )
      ) as board_count,
      (select count(*)::int from workspace_members wm2 where wm2.workspace_id = w.id) as member_count
    from workspaces w
    left join workspace_members wm
      on wm.workspace_id = w.id and wm.user_id = ${userId}
    where (w.owner_id = ${userId} or wm.user_id is not null)
    order by w.updated_at desc, w.id desc
  `);
  return result.rows.map(toDto);
}

/** Requires at least `member` (view) or `owner` access to a workspace. */
export async function requireWorkspaceAccess(
  db: Database,
  userId: string,
  workspaceId: string,
  minimumRole: "member" | "owner" = "member",
): Promise<WorkspaceAccess> {
  const access = await resolveWorkspaceAccess(db, userId, workspaceId);
  if (!access) {
    const existing = await db
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId))
      .limit(1);
    if (!existing[0]) throw new ApiError(404, "NOT_FOUND", "Workspace not found.");
    throw new ApiError(403, "FORBIDDEN", "You do not have permission to access this workspace.");
  }
  if (minimumRole === "owner" && access.role !== "owner") {
    throw new ApiError(403, "FORBIDDEN", "Only the workspace owner can do that.");
  }
  return access;
}

export async function getWorkspaceForUser(
  db: Database,
  userId: string,
  workspaceId: string,
): Promise<WorkspaceDto> {
  await requireWorkspaceAccess(db, userId, workspaceId, "member");
  const result = await db.execute<WorkspaceRow & Record<string, unknown>>(sql`
    select
      w.id,
      w.name,
      w.owner_id,
      w.created_at,
      w.updated_at,
      case when w.owner_id = ${userId} then 'owner' else 'member' end as role,
      (
        select count(*)::int from boards b
        where b.workspace_id = w.id
          and b.archived_at is null
          and (
            w.owner_id = ${userId}
            or exists (
              select 1 from board_members bm
              where bm.board_id = b.id and bm.user_id = ${userId}
            )
          )
      ) as board_count,
      (select count(*)::int from workspace_members wm2 where wm2.workspace_id = w.id) as member_count
    from workspaces w
    where w.id = ${workspaceId}
    limit 1
  `);
  const row = result.rows[0];
  if (!row) throw new ApiError(404, "NOT_FOUND", "Workspace not found.");
  return toDto(row);
}

export async function createWorkspace(
  db: Database,
  userId: string,
  name: string,
): Promise<WorkspaceDto> {
  const created = await db.transaction(async (tx) => {
    const rows = await tx
      .insert(workspaces)
      .values({ name, ownerId: userId })
      .returning({
        id: workspaces.id,
        name: workspaces.name,
        ownerId: workspaces.ownerId,
        createdAt: workspaces.createdAt,
        updatedAt: workspaces.updatedAt,
      });
    const workspace = rows[0];
    if (!workspace) throw new ApiError(500, "INTERNAL_ERROR", "Could not create the workspace.");
    await tx
      .insert(workspaceMembers)
      .values({ workspaceId: workspace.id, userId, role: "owner" });
    return workspace;
  });
  await recordActivity(db, {
    workspaceId: created.id,
    actorId: userId,
    action: "workspace.created",
    targetType: "workspace",
    targetId: created.id,
    targetLabel: created.name,
  });
  return {
    id: created.id,
    name: created.name,
    ownerId: created.ownerId,
    role: "owner",
    boardCount: 0,
    memberCount: 1,
    createdAt: created.createdAt.toISOString(),
    updatedAt: created.updatedAt.toISOString(),
  };
}

export async function renameWorkspace(
  db: Database,
  userId: string,
  workspaceId: string,
  name: string,
): Promise<WorkspaceDto> {
  await requireWorkspaceAccess(db, userId, workspaceId, "owner");
  await db
    .update(workspaces)
    .set({ name, updatedAt: new Date() })
    .where(eq(workspaces.id, workspaceId));
  await recordActivity(db, {
    workspaceId,
    actorId: userId,
    action: "workspace.renamed",
    targetType: "workspace",
    targetId: workspaceId,
    targetLabel: name,
  });
  return getWorkspaceForUser(db, userId, workspaceId);
}

/** Deletes a workspace; boards, documents, snapshots and memberships cascade. */
export async function deleteWorkspace(
  db: Database,
  userId: string,
  workspaceId: string,
): Promise<void> {
  await requireWorkspaceAccess(db, userId, workspaceId, "owner");
  const boardRows = await db
    .select({ id: boards.id })
    .from(boards)
    .where(eq(boards.workspaceId, workspaceId));
  const assetRows = await db
    .select({ pathname: assets.pathname })
    .from(assets)
    .innerJoin(boards, eq(boards.id, assets.boardId))
    .where(eq(boards.workspaceId, workspaceId));
  await db.delete(workspaces).where(eq(workspaces.id, workspaceId));
  await notifyBoardAccessChanged(
    db,
    boardRows.map((row) => row.id),
  );
  await deleteStoredAssets(assetRows.map((row) => row.pathname));
}
