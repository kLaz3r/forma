import { and, eq } from "drizzle-orm";
import type { BoardRole, WorkspaceRole } from "@forma/shared";
import type { Database } from "./client";
import { boardInviteLinks, boardMembers, boards } from "./schema/boards";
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
 * An authenticated board participant: either a signed-in user or an
 * unauthenticated guest holding a board-scoped guest invite link session.
 */
export type BoardPrincipal =
  | { kind: "user"; userId: string }
  | { kind: "guest"; guestId: string; linkId: string; name: string };

/** Guest access is authorised by an active (unexpired) guest invite link. */
export async function resolveGuestBoardAccess(
  db: Database,
  linkId: string,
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
      linkRole: boardInviteLinks.role,
      expiresAt: boardInviteLinks.expiresAt,
    })
    .from(boardInviteLinks)
    .innerJoin(boards, eq(boards.id, boardInviteLinks.boardId))
    .innerJoin(workspaces, eq(workspaces.id, boards.workspaceId))
    .where(
      and(
        eq(boardInviteLinks.id, linkId),
        eq(boardInviteLinks.boardId, boardId),
        eq(boardInviteLinks.kind, "guest"),
      ),
    )
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  if (row.expiresAt && row.expiresAt.getTime() <= Date.now()) return null;
  const role: BoardRole =
    row.linkRole === "owner" ? "owner" : row.linkRole === "viewer" ? "viewer" : "editor";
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

/** Effective board access for either an account or a guest principal. */
export async function resolvePrincipalBoardAccess(
  db: Database,
  principal: BoardPrincipal,
  boardId: string,
): Promise<BoardAccess | null> {
  if (principal.kind === "guest") {
    return resolveGuestBoardAccess(db, principal.linkId, boardId);
  }
  return resolveBoardAccess(db, principal.userId, boardId);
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
