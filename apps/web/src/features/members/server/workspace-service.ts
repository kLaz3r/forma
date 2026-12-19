import { and, eq } from "drizzle-orm";
import { users, workspaceMembers, workspaces, type Database } from "@forma/db";
import type { WorkspaceMemberDto, WorkspaceRole } from "@forma/shared";
import { ApiError } from "@/lib/server/api";
import { requireWorkspaceAccess } from "@/features/workspaces/server/service";
import { recordActivity } from "@/features/activity/server/service";

interface WorkspaceMemberRow {
  userId: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  role: WorkspaceRole;
  joinedAt: Date;
}

function toDto(row: WorkspaceMemberRow, ownerId: string): WorkspaceMemberDto {
  return {
    userId: row.userId,
    name: row.name,
    email: row.email,
    avatarUrl: row.avatarUrl,
    role: row.role,
    joinedAt: row.joinedAt.toISOString(),
    ...(row.userId === ownerId ? { implicit: true } : {}),
  };
}

/** Workspace members, owner first. Includes the owner implicitly if no row exists. */
export async function listWorkspaceMembers(
  db: Database,
  userId: string,
  workspaceId: string,
): Promise<WorkspaceMemberDto[]> {
  const access = await requireWorkspaceAccess(db, userId, workspaceId, "member");
  const rows = await db
    .select({
      userId: users.id,
      name: users.name,
      email: users.email,
      avatarUrl: users.image,
      role: workspaceMembers.role,
      joinedAt: workspaceMembers.joinedAt,
    })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(eq(workspaceMembers.workspaceId, workspaceId));

  const members = rows.map((row) => toDto({ ...row, joinedAt: new Date(row.joinedAt) }, access.ownerId));
  if (!rows.some((row) => row.userId === access.ownerId)) {
    const ownerRows = await db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        avatarUrl: users.image,
      })
      .from(users)
      .where(eq(users.id, access.ownerId))
      .limit(1);
    const owner = ownerRows[0];
    if (owner) {
      const workspaceRows = await db
        .select({ createdAt: workspaces.createdAt })
        .from(workspaces)
        .where(eq(workspaces.id, workspaceId))
        .limit(1);
      members.unshift({
        userId: owner.id,
        name: owner.name,
        email: owner.email,
        avatarUrl: owner.avatarUrl,
        role: "owner",
        joinedAt: (workspaceRows[0]?.createdAt ?? new Date()).toISOString(),
        implicit: true,
      });
    }
  }

  members.sort((a, b) => {
    if (a.role !== b.role) return a.role === "owner" ? -1 : 1;
    if (a.implicit !== b.implicit) return a.implicit ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
  return members;
}

/**
 * Adds an existing Forma user to a workspace as a member (owner only).
 * Workspace membership lets them see the workspace and create boards in it;
 * access to individual boards remains explicit.
 */
export async function inviteWorkspaceMember(
  db: Database,
  userId: string,
  workspaceId: string,
  email: string,
): Promise<WorkspaceMemberDto> {
  const access = await requireWorkspaceAccess(db, userId, workspaceId, "owner");
  const targetRows = await db
    .select({ id: users.id, name: users.name, email: users.email, avatarUrl: users.image })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  const target = targetRows[0];
  if (!target) {
    throw new ApiError(
      404,
      "NOT_FOUND",
      "No Forma account uses that email address yet. Ask them to sign up first.",
    );
  }
  if (target.id === access.ownerId) {
    throw new ApiError(409, "CONFLICT", "That person already owns this workspace.");
  }
  const existing = await db
    .select({ id: workspaceMembers.id })
    .from(workspaceMembers)
    .where(
      and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, target.id)),
    )
    .limit(1);
  if (existing[0]) {
    throw new ApiError(409, "CONFLICT", "That person is already a member of this workspace.");
  }
  const inserted = await db
    .insert(workspaceMembers)
    .values({ workspaceId, userId: target.id, role: "member" })
    .returning({ joinedAt: workspaceMembers.joinedAt });
  const joinedAt = inserted[0]?.joinedAt ?? new Date();
  await recordActivity(db, {
    workspaceId,
    actorId: userId,
    action: "workspace.member_added",
    targetType: "user",
    targetId: target.id,
    targetLabel: target.name,
    metadata: { email: target.email, role: "member" },
  });
  return {
    userId: target.id,
    name: target.name,
    email: target.email,
    avatarUrl: target.avatarUrl,
    role: "member",
    joinedAt: joinedAt.toISOString(),
  };
}

/** Removes a workspace member (owner only). The workspace owner cannot be removed. */
export async function removeWorkspaceMember(
  db: Database,
  userId: string,
  workspaceId: string,
  targetUserId: string,
): Promise<void> {
  const access = await requireWorkspaceAccess(db, userId, workspaceId, "owner");
  if (targetUserId === access.ownerId) {
    throw new ApiError(
      409,
      "CONFLICT",
      "The workspace owner cannot be removed from their own workspace.",
    );
  }
  const targetRows = await db
    .select({ name: users.name })
    .from(users)
    .where(eq(users.id, targetUserId))
    .limit(1);
  const deleted = await db
    .delete(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.userId, targetUserId),
      ),
    )
    .returning({ id: workspaceMembers.id });
  if (deleted.length === 0) {
    throw new ApiError(404, "NOT_FOUND", "Workspace member not found.");
  }
  await recordActivity(db, {
    workspaceId,
    actorId: userId,
    action: "workspace.member_removed",
    targetType: "user",
    targetId: targetUserId,
    targetLabel: targetRows[0]?.name ?? null,
  });
}
