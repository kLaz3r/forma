import { and, eq } from "drizzle-orm";
import type { BoardRole, WorkspaceRole } from "@forma/shared";
import type { Database } from "./client";
import { boardMembers, boards } from "./schema/boards";
import { workspaceMembers, workspaces } from "./schema/workspaces";

export interface BoardAccess {
  boardId: string;
  workspaceId: string;
  workspaceOwnerId: string;
  title: string;
  createdBy: string;
  createdAt: Date;
  role: BoardRole;
}

/**
 * Effective board access for a user:
 *  - the workspace owner always has `owner` access to every board inside it;
 *  - everybody else needs an explicit `board_members` row.
 *
 * This is the single source of truth used by both HTTP routes and the
 * collaboration server. Callers must validate the id format first.
 */
export async function resolveBoardAccess(
  db: Database,
  userId: string,
  boardId: string,
): Promise<BoardAccess | null> {
  const rows = await db
    .select({
      boardId: boards.id,
      workspaceId: boards.workspaceId,
      workspaceOwnerId: workspaces.ownerId,
      title: boards.title,
      createdBy: boards.createdBy,
      createdAt: boards.createdAt,
    })
    .from(boards)
    .innerJoin(workspaces, eq(boards.workspaceId, workspaces.id))
    .where(eq(boards.id, boardId))
    .limit(1);
  const row = rows[0];
  if (!row) return null;

  if (row.workspaceOwnerId === userId) {
    return {
      boardId: row.boardId,
      workspaceId: row.workspaceId,
      workspaceOwnerId: row.workspaceOwnerId,
      title: row.title,
      createdBy: row.createdBy,
      createdAt: row.createdAt,
      role: "owner",
    };
  }

  const membership = await db
    .select({ role: boardMembers.role })
    .from(boardMembers)
    .where(and(eq(boardMembers.boardId, boardId), eq(boardMembers.userId, userId)))
    .limit(1);
  const role = membership[0]?.role;
  if (!role) return null;
  return {
    boardId: row.boardId,
    workspaceId: row.workspaceId,
    workspaceOwnerId: row.workspaceOwnerId,
    title: row.title,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
    role,
  };
}

export interface WorkspaceAccess {
  workspaceId: string;
  ownerId: string;
  name: string;
  role: WorkspaceRole;
}

/** Workspace access: the owner, or a row in `workspace_members`. */
export async function resolveWorkspaceAccess(
  db: Database,
  userId: string,
  workspaceId: string,
): Promise<WorkspaceAccess | null> {
  const rows = await db
    .select({ id: workspaces.id, ownerId: workspaces.ownerId, name: workspaces.name })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  if (row.ownerId === userId) {
    return { workspaceId: row.id, ownerId: row.ownerId, name: row.name, role: "owner" };
  }
  const membership = await db
    .select({ role: workspaceMembers.role })
    .from(workspaceMembers)
    .where(
      and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)),
    )
    .limit(1);
  const role = membership[0]?.role;
  if (!role) return null;
  return { workspaceId: row.id, ownerId: row.ownerId, name: row.name, role };
}
