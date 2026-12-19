import { and, eq } from "drizzle-orm";
import { boardMembers, users, type Database } from "@forma/db";
import type {
  BoardMemberDto,
  BoardRole,
  InvitableBoardRole,
} from "@forma/shared";
import { BOARD_ROLE_RANK } from "@forma/shared";
import { ApiError } from "@/lib/server/api";
import { requireBoardAccess } from "@/lib/server/board-access";
import { notifyBoardAccessChanged } from "@/lib/server/collab-notify";
import { recordActivity } from "@/features/activity/server/service";

interface MemberRow {
  userId: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  role: BoardRole;
  createdAt: Date;
}

function toDto(row: MemberRow, implicit = false): BoardMemberDto {
  return {
    userId: row.userId,
    name: row.name,
    email: row.email,
    avatarUrl: row.avatarUrl,
    role: row.role,
    createdAt: row.createdAt.toISOString(),
    ...(implicit ? { implicit: true } : {}),
  };
}

/** Board members, owners first. Includes the implicit workspace owner. */
export async function listBoardMembers(
  db: Database,
  userId: string,
  boardId: string,
): Promise<BoardMemberDto[]> {
  const access = await requireBoardAccess(db, userId, boardId, "viewer");
  const rows = await db
    .select({
      userId: users.id,
      name: users.name,
      email: users.email,
      avatarUrl: users.image,
      role: boardMembers.role,
      createdAt: boardMembers.createdAt,
    })
    .from(boardMembers)
    .innerJoin(users, eq(users.id, boardMembers.userId))
    .where(eq(boardMembers.boardId, boardId));

  // The workspace owner's owner role is implicit, even if they also have an
  // explicit membership row (e.g. they created the board).
  const members: BoardMemberDto[] = rows.map((row) =>
    toDto(row, row.userId === access.workspaceOwnerId),
  );
  if (!rows.some((row) => row.userId === access.workspaceOwnerId)) {
    const ownerRows = await db
      .select({ id: users.id, name: users.name, email: users.email, avatarUrl: users.image })
      .from(users)
      .where(eq(users.id, access.workspaceOwnerId))
      .limit(1);
    const owner = ownerRows[0];
    if (owner) {
      members.unshift({
        userId: owner.id,
        name: owner.name,
        email: owner.email,
        avatarUrl: owner.avatarUrl,
        role: "owner",
        createdAt: access.createdAt.toISOString(),
        implicit: true,
      });
    }
  }
  members.sort((a, b) => {
    const byRole = BOARD_ROLE_RANK[b.role] - BOARD_ROLE_RANK[a.role];
    if (byRole !== 0) return byRole;
    if (a.implicit !== b.implicit) return a.implicit ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
  return members;
}

export interface InviteMemberInput {
  email: string;
  role: InvitableBoardRole;
}

/**
 * Adds an existing Forma user to a board by email (owners only). Membership
 * takes effect immediately; there is no pending-invitation state.
 */
export async function inviteBoardMember(
  db: Database,
  userId: string,
  boardId: string,
  input: InviteMemberInput,
): Promise<BoardMemberDto> {
  const access = await requireBoardAccess(db, userId, boardId, "owner");
  const targetRows = await db
    .select({ id: users.id, name: users.name, email: users.email, avatarUrl: users.image })
    .from(users)
    .where(eq(users.email, input.email))
    .limit(1);
  const target = targetRows[0];
  if (!target) {
    throw new ApiError(
      404,
      "NOT_FOUND",
      "No Forma account uses that email address yet. Ask them to sign up first.",
    );
  }
  if (target.id === access.workspaceOwnerId) {
    throw new ApiError(
      409,
      "CONFLICT",
      "That person already has full access as the workspace owner.",
    );
  }
  const existing = await db
    .select({ id: boardMembers.id })
    .from(boardMembers)
    .where(and(eq(boardMembers.boardId, boardId), eq(boardMembers.userId, target.id)))
    .limit(1);
  if (existing[0]) {
    throw new ApiError(409, "CONFLICT", "That person is already a member of this board.");
  }
  const inserted = await db
    .insert(boardMembers)
    .values({ boardId, userId: target.id, role: input.role })
    .returning({ createdAt: boardMembers.createdAt });
  const createdAt = inserted[0]?.createdAt ?? new Date();
  await recordActivity(db, {
    workspaceId: access.workspaceId,
    boardId,
    actorId: userId,
    action: "board.member_added",
    targetType: "user",
    targetId: target.id,
    targetLabel: target.name,
    metadata: { email: target.email, role: input.role },
  });
  return {
    userId: target.id,
    name: target.name,
    email: target.email,
    avatarUrl: target.avatarUrl,
    role: input.role,
    createdAt: createdAt.toISOString(),
  };
}

/** Changes a member's role (owners only). */
export async function updateBoardMemberRole(
  db: Database,
  userId: string,
  boardId: string,
  targetUserId: string,
  role: BoardRole,
): Promise<BoardMemberDto> {
  const access = await requireBoardAccess(db, userId, boardId, "owner");
  if (targetUserId === access.workspaceOwnerId) {
    throw new ApiError(
      409,
      "CONFLICT",
      "The workspace owner always has full access; their role cannot be changed.",
    );
  }
  const updated = await db
    .update(boardMembers)
    .set({ role })
    .where(and(eq(boardMembers.boardId, boardId), eq(boardMembers.userId, targetUserId)))
    .returning({
      userId: boardMembers.userId,
      role: boardMembers.role,
      createdAt: boardMembers.createdAt,
    });
  const row = updated[0];
  if (!row) throw new ApiError(404, "NOT_FOUND", "Board member not found.");
  await notifyBoardAccessChanged(db, boardId);
  const userRows = await db
    .select({ name: users.name, email: users.email, avatarUrl: users.image })
    .from(users)
    .where(eq(users.id, targetUserId))
    .limit(1);
  const user = userRows[0];
  await recordActivity(db, {
    workspaceId: access.workspaceId,
    boardId,
    actorId: userId,
    action: "board.member_role_changed",
    targetType: "user",
    targetId: targetUserId,
    targetLabel: user?.name ?? null,
    metadata: { role },
  });
  return {
    userId: row.userId,
    name: user?.name ?? "Unknown user",
    email: user?.email ?? "",
    avatarUrl: user?.avatarUrl ?? null,
    role: row.role,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Removes a board member (owners only). The workspace owner cannot be removed. */
export async function removeBoardMember(
  db: Database,
  userId: string,
  boardId: string,
  targetUserId: string,
): Promise<void> {
  const access = await requireBoardAccess(db, userId, boardId, "owner");
  if (targetUserId === access.workspaceOwnerId) {
    throw new ApiError(
      409,
      "CONFLICT",
      "The workspace owner's access cannot be removed from boards in their workspace.",
    );
  }
  const targetRows = await db
    .select({ name: users.name })
    .from(users)
    .where(eq(users.id, targetUserId))
    .limit(1);
  const deleted = await db
    .delete(boardMembers)
    .where(and(eq(boardMembers.boardId, boardId), eq(boardMembers.userId, targetUserId)))
    .returning({ id: boardMembers.id });
  if (deleted.length === 0) throw new ApiError(404, "NOT_FOUND", "Board member not found.");
  await notifyBoardAccessChanged(db, boardId);
  await recordActivity(db, {
    workspaceId: access.workspaceId,
    boardId,
    actorId: userId,
    action: "board.member_removed",
    targetType: "user",
    targetId: targetUserId,
    targetLabel: targetRows[0]?.name ?? null,
  });
}
