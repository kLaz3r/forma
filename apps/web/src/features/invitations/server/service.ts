import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, lte } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import {
  boardMembers,
  boards,
  invitations,
  users,
  workspaceMembers,
  workspaces,
  resolveBoardAccess,
  type Database,
} from "@forma/db";
import { BOARD_ROLE_RANK, type BoardRole, type InvitationDto, type InvitationCreatedDto, type InvitationEmailStatus, type InvitationPreviewDto, type InvitationResponseDto, type InvitationScope, type InvitationStatus } from "@forma/shared";
import { ApiError } from "@/lib/server/api";
import { requireBoardAccess } from "@/lib/server/board-access";
import { notifyBoardAccessChanged } from "@/lib/server/collab-notify";
import { toIso } from "@/lib/server/dates";
import { getAuthBaseUrl } from "@/lib/server/env";
import {
  buildInvitationUrl,
  invitationEmailHtml,
  sendEmail,
} from "@/lib/server/email";
import { requireWorkspaceAccess } from "@/features/workspaces/server/service";
import { recordActivity } from "@/features/activity/server/service";

const inviterUsers = alias(users, "inviter_users");
const responderUsers = alias(users, "responder_users");

type InvitationRecord = typeof invitations.$inferSelect;

interface InvitationRow {
  id: string;
  scope: InvitationScope;
  boardId: string | null;
  workspaceId: string | null;
  email: string;
  role: string;
  status: InvitationStatus;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
  respondedAt: Date | null;
  resendCount: number;
  lastSentAt: Date;
  invitedBy: string;
  invitedByName: string | null;
  respondedByName: string | null;
  boardTitle: string | null;
  workspaceName: string | null;
}

function invitationSelection() {
  return {
    id: invitations.id,
    scope: invitations.scope,
    boardId: invitations.boardId,
    workspaceId: invitations.workspaceId,
    email: invitations.email,
    role: invitations.role,
    status: invitations.status,
    expiresAt: invitations.expiresAt,
    createdAt: invitations.createdAt,
    updatedAt: invitations.updatedAt,
    respondedAt: invitations.respondedAt,
    resendCount: invitations.resendCount,
    lastSentAt: invitations.lastSentAt,
    invitedBy: invitations.invitedBy,
    invitedByName: inviterUsers.name,
    respondedByName: responderUsers.name,
    boardTitle: boards.title,
    workspaceName: workspaces.name,
  };
}

function toDto(row: InvitationRow): InvitationDto {
  return {
    id: row.id,
    scope: row.scope,
    boardId: row.boardId,
    workspaceId: row.workspaceId,
    targetName:
      row.scope === "board" ? row.boardTitle ?? "Board" : row.workspaceName ?? "Workspace",
    email: row.email,
    role: row.role,
    status: row.status,
    invitedBy: row.invitedBy,
    invitedByName: row.invitedByName ?? "Unknown user",
    expiresAt: toIso(row.expiresAt),
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
    respondedAt: row.respondedAt ? toIso(row.respondedAt) : null,
    respondedByName: row.respondedByName,
    resendCount: row.resendCount,
    lastSentAt: toIso(row.lastSentAt),
  };
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function newToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashToken(token) };
}

async function expireStaleInvitations(db: Database): Promise<void> {
  await db
    .update(invitations)
    .set({ status: "expired", updatedAt: new Date() })
    .where(
      and(eq(invitations.status, "pending"), lte(invitations.expiresAt, new Date())),
    );
}

async function loadById(db: Database, id: string): Promise<InvitationDto | null> {
  const rows = await db
    .select(invitationSelection())
    .from(invitations)
    .innerJoin(inviterUsers, eq(inviterUsers.id, invitations.invitedBy))
    .leftJoin(boards, eq(boards.id, invitations.boardId))
    .leftJoin(workspaces, eq(workspaces.id, invitations.workspaceId))
    .leftJoin(responderUsers, eq(responderUsers.id, invitations.respondedBy))
    .where(eq(invitations.id, id))
    .limit(1);
  const row = rows[0] as InvitationRow | undefined;
  return row ? toDto(row) : null;
}

async function loadRecordById(db: Database, id: string): Promise<InvitationRecord | null> {
  const rows = await db.select().from(invitations).where(eq(invitations.id, id)).limit(1);
  return rows[0] ?? null;
}

async function loadRecordByTokenHash(
  db: Database,
  tokenHash: string,
): Promise<InvitationRecord | null> {
  const rows = await db
    .select()
    .from(invitations)
    .where(eq(invitations.tokenHash, tokenHash))
    .limit(1);
  return rows[0] ?? null;
}

async function requireInvitationManager(
  db: Database,
  userId: string,
  record: InvitationRecord,
): Promise<void> {
  if (record.scope === "board" && record.boardId) {
    await requireBoardAccess(db, userId, record.boardId, "owner");
    return;
  }
  if (record.scope === "workspace" && record.workspaceId) {
    await requireWorkspaceAccess(db, userId, record.workspaceId, "owner");
    return;
  }
  throw new ApiError(404, "NOT_FOUND", "Invitation target not found.");
}

async function targetDetails(
  db: Database,
  scope: InvitationScope,
  targetId: string,
): Promise<{ targetName: string; boardId: string | null; workspaceId: string | null }> {
  if (scope === "board") {
    const rows = await db
      .select({ title: boards.title })
      .from(boards)
      .where(eq(boards.id, targetId))
      .limit(1);
    const row = rows[0];
    if (!row) throw new ApiError(404, "NOT_FOUND", "Board not found.");
    return { targetName: row.title, boardId: targetId, workspaceId: null };
  }
  const rows = await db
    .select({ name: workspaces.name })
    .from(workspaces)
    .where(eq(workspaces.id, targetId))
    .limit(1);
  const row = rows[0];
  if (!row) throw new ApiError(404, "NOT_FOUND", "Workspace not found.");
  return { targetName: row.name, boardId: null, workspaceId: targetId };
}

function roleLabel(scope: InvitationScope, role: string): string {
  if (scope === "workspace") return "member";
  return role === "viewer" ? "viewer" : "editor";
}

async function sendInvitationMessage(
  db: Database,
  input: {
    invitationId: string;
    to: string;
    inviterName: string;
    scope: InvitationScope;
    targetName: string;
    role: string;
    token: string;
    expiresAt: Date;
  },
): Promise<InvitationEmailStatus> {
  const url = buildInvitationUrl(input.token);
  const targetLabel =
    input.scope === "board" ? `board “${input.targetName}”` : `workspace “${input.targetName}”`;
  const role = roleLabel(input.scope, input.role);
  const expires = input.expiresAt.toUTCString();
  const subject = `${input.inviterName} invited you to ${targetLabel} on Forma`;
  const text = [
    `Hi,`,
    ``,
    `${input.inviterName} invited you to join the ${targetLabel} as ${role}.`,
    ``,
    `Accept or decline this invitation: ${url}`,
    ``,
    `This invitation expires on ${expires}.`,
    `If you weren't expecting this invitation, you can safely ignore this email.`,
  ].join("\n");
  const html = invitationEmailHtml({
    heading: `You've been invited to ${targetLabel}`,
    intro: `${input.inviterName} invited you to join as ${role}.`,
    ctaLabel: "View invitation",
    url,
    footer: `This invitation expires on ${expires}.`,
  });
  const result = await sendEmail(db, {
    invitationId: input.invitationId,
    to: input.to,
    subject,
    text,
    html,
    template: "invitation",
  });
  return result.status;
}

async function notifyInviterResponse(
  db: Database,
  record: InvitationRecord,
  respondentName: string,
  action: "accept" | "reject",
): Promise<void> {
  const inviterRows = await db
    .select({ email: users.email, name: users.name })
    .from(users)
    .where(eq(users.id, record.invitedBy))
    .limit(1);
  const inviter = inviterRows[0];
  if (!inviter) return;
  let targetName = record.scope === "board" ? "a board" : "a workspace";
  let link = `${getAuthBaseUrl().replace(/\/+$/, "")}/dashboard`;
  if (record.scope === "board" && record.boardId) {
    const rows = await db
      .select({ title: boards.title })
      .from(boards)
      .where(eq(boards.id, record.boardId))
      .limit(1);
    if (rows[0]) {
      targetName = `board “${rows[0].title}”`;
      link = `${getAuthBaseUrl().replace(/\/+$/, "")}/boards/${record.boardId}`;
    }
  } else if (record.scope === "workspace" && record.workspaceId) {
    const rows = await db
      .select({ name: workspaces.name })
      .from(workspaces)
      .where(eq(workspaces.id, record.workspaceId))
      .limit(1);
    if (rows[0]) {
      targetName = `workspace “${rows[0].name}”`;
      link = `${getAuthBaseUrl().replace(/\/+$/, "")}/workspaces/${record.workspaceId}`;
    }
  }
  const verb = action === "accept" ? "accepted" : "declined";
  const subject = `${respondentName} ${verb} your invitation to ${targetName}`;
  const text = `${respondentName} (${record.email}) ${verb} your invitation to ${targetName}.\n\nView it here: ${link}`;
  const html = invitationEmailHtml({
    heading: subject,
    intro: text,
    ctaLabel: "Open Forma",
    url: link,
  });
  await sendEmail(db, {
    invitationId: record.id,
    to: inviter.email,
    subject,
    text,
    html,
    template: `invitation_${action}`,
  });
}

export interface CreateInvitationOptions {
  email: string;
  role: string;
  expiresInDays?: number;
}

/** Creates a pending, expiring email invitation for a board or workspace. */
export async function createInvitation(
  db: Database,
  inviter: { id: string; name: string },
  scope: InvitationScope,
  targetId: string,
  options: CreateInvitationOptions,
): Promise<InvitationCreatedDto> {
  const email = options.email.trim().toLowerCase();
  await expireStaleInvitations(db);
  const target = await targetDetails(db, scope, targetId);

  const targetUserRows = await db
    .select({ id: users.id, email: users.email })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  const targetUser = targetUserRows[0];
  let boardWorkspaceId: string | null = null;

  if (scope === "board") {
    const access = await requireBoardAccess(db, inviter.id, targetId, "owner");
    boardWorkspaceId = access.workspaceId;
    if (targetUser && targetUser.id === access.workspaceOwnerId) {
      throw new ApiError(
        409,
        "CONFLICT",
        "That person already has full access as the workspace owner.",
      );
    }
    if (targetUser) {
      const existing = await db
        .select({ id: boardMembers.id })
        .from(boardMembers)
        .where(
          and(eq(boardMembers.boardId, targetId), eq(boardMembers.userId, targetUser.id)),
        )
        .limit(1);
      if (existing[0]) {
        throw new ApiError(409, "CONFLICT", "That person is already a member of this board.");
      }
    }
  } else {
    const access = await requireWorkspaceAccess(db, inviter.id, targetId, "owner");
    if (targetUser && targetUser.id === access.ownerId) {
      throw new ApiError(409, "CONFLICT", "That person already owns this workspace.");
    }
    if (targetUser) {
      const existing = await db
        .select({ id: workspaceMembers.id })
        .from(workspaceMembers)
        .where(
          and(
            eq(workspaceMembers.workspaceId, targetId),
            eq(workspaceMembers.userId, targetUser.id),
          ),
        )
        .limit(1);
      if (existing[0]) {
        throw new ApiError(409, "CONFLICT", "That person is already a member of this workspace.");
      }
    }
  }

  const scopeCondition =
    scope === "board" ? eq(invitations.boardId, targetId) : eq(invitations.workspaceId, targetId);
  const pendingRows = await db
    .select({ id: invitations.id })
    .from(invitations)
    .where(
      and(
        eq(invitations.scope, scope),
        scopeCondition,
        eq(invitations.email, email),
        eq(invitations.status, "pending"),
      ),
    )
    .limit(1);
  if (pendingRows[0]) {
    throw new ApiError(409, "CONFLICT", "An invitation is already pending for that email.");
  }

  const days = options.expiresInDays ?? 7;
  const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  const { token, tokenHash } = newToken();
  const inserted = await db
    .insert(invitations)
    .values({
      scope,
      boardId: target.boardId,
      workspaceId: target.workspaceId,
      email,
      role: roleLabel(scope, options.role),
      invitedBy: inviter.id,
      tokenHash,
      expiresAt,
      status: "pending",
      lastSentAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .returning({ id: invitations.id });
  const id = inserted[0]?.id;
  if (!id) throw new ApiError(500, "INTERNAL_ERROR", "Could not create the invitation.");

  const emailStatus = await sendInvitationMessage(db, {
    invitationId: id,
    to: email,
    inviterName: inviter.name,
    scope,
    targetName: target.targetName,
    role: roleLabel(scope, options.role),
    token,
    expiresAt,
  });
  const dto = await loadById(db, id);
  if (!dto) throw new ApiError(500, "INTERNAL_ERROR", "Could not load the invitation.");
  const activityWorkspaceId = scope === "workspace" ? targetId : boardWorkspaceId;
  if (activityWorkspaceId) {
    await recordActivity(db, {
      workspaceId: activityWorkspaceId,
      boardId: scope === "board" ? targetId : null,
      actorId: inviter.id,
      action: scope === "board" ? "board.invited" : "workspace.invited",
      targetType: "invitation",
      targetId: id,
      targetLabel: email,
      metadata: { role: roleLabel(scope, options.role), scope },
    });
  }
  return { ...dto, token, inviteUrl: buildInvitationUrl(token), emailStatus };
}

export async function listSentInvitations(
  db: Database,
  userId: string,
  scope: InvitationScope,
  targetId: string,
): Promise<InvitationDto[]> {
  if (scope === "board") await requireBoardAccess(db, userId, targetId, "owner");
  else await requireWorkspaceAccess(db, userId, targetId, "owner");
  await expireStaleInvitations(db);
  const condition =
    scope === "board" ? eq(invitations.boardId, targetId) : eq(invitations.workspaceId, targetId);
  const rows = await db
    .select(invitationSelection())
    .from(invitations)
    .innerJoin(inviterUsers, eq(inviterUsers.id, invitations.invitedBy))
    .leftJoin(boards, eq(boards.id, invitations.boardId))
    .leftJoin(workspaces, eq(workspaces.id, invitations.workspaceId))
    .leftJoin(responderUsers, eq(responderUsers.id, invitations.respondedBy))
    .where(and(eq(invitations.scope, scope), condition))
    .orderBy(desc(invitations.createdAt))
    .limit(100);
  return (rows as InvitationRow[]).map(toDto);
}

export async function listReceivedInvitations(
  db: Database,
  email: string,
): Promise<InvitationDto[]> {
  await expireStaleInvitations(db);
  const rows = await db
    .select(invitationSelection())
    .from(invitations)
    .innerJoin(inviterUsers, eq(inviterUsers.id, invitations.invitedBy))
    .leftJoin(boards, eq(boards.id, invitations.boardId))
    .leftJoin(workspaces, eq(workspaces.id, invitations.workspaceId))
    .leftJoin(responderUsers, eq(responderUsers.id, invitations.respondedBy))
    .where(
      and(
        eq(invitations.email, email.trim().toLowerCase()),
        eq(invitations.status, "pending"),
      ),
    )
    .orderBy(desc(invitations.createdAt));
  return (rows as InvitationRow[]).map(toDto);
}

export async function getInvitationPreviewByToken(
  db: Database,
  token: string,
): Promise<InvitationPreviewDto | null> {
  if (!token || token.length > 256) return null;
  await expireStaleInvitations(db);
  const rows = await db
    .select(invitationSelection())
    .from(invitations)
    .innerJoin(inviterUsers, eq(inviterUsers.id, invitations.invitedBy))
    .leftJoin(boards, eq(boards.id, invitations.boardId))
    .leftJoin(workspaces, eq(workspaces.id, invitations.workspaceId))
    .leftJoin(responderUsers, eq(responderUsers.id, invitations.respondedBy))
    .where(eq(invitations.tokenHash, hashToken(token)))
    .limit(1);
  const row = rows[0] as InvitationRow | undefined;
  if (!row) return null;
  return {
    id: row.id,
    scope: row.scope,
    boardId: row.boardId,
    workspaceId: row.workspaceId,
    targetName:
      row.scope === "board" ? row.boardTitle ?? "Board" : row.workspaceName ?? "Workspace",
    email: row.email,
    role: row.role,
    status: row.status,
    inviterName: row.invitedByName ?? "A teammate",
    expiresAt: toIso(row.expiresAt),
  };
}

async function respondToInvitationRecord(
  db: Database,
  user: { id: string; name: string; email: string },
  record: InvitationRecord,
  action: "accept" | "reject",
): Promise<InvitationResponseDto> {
  if (record.email.toLowerCase() !== user.email.trim().toLowerCase()) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "This invitation was sent to a different email address.",
    );
  }
  if (record.status === "pending" && record.expiresAt.getTime() <= Date.now()) {
    await db
      .update(invitations)
      .set({ status: "expired", updatedAt: new Date() })
      .where(eq(invitations.id, record.id));
    throw new ApiError(409, "CONFLICT", "This invitation has expired.");
  }
  if (record.status !== "pending") {
    const message =
      record.status === "expired"
        ? "This invitation has expired."
        : `This invitation has already been ${record.status}.`;
    throw new ApiError(409, "CONFLICT", message);
  }
  const now = new Date();
  if (action === "reject") {
    await db
      .update(invitations)
      .set({
        status: "rejected",
        respondedBy: user.id,
        respondedAt: now,
        updatedAt: now,
      })
      .where(eq(invitations.id, record.id));
    await notifyInviterResponse(db, record, user.name, "reject");
    const dto = await loadById(db, record.id);
    if (!dto) throw new ApiError(500, "INTERNAL_ERROR", "Could not load the invitation.");
    return { invitation: dto, boardId: record.boardId, workspaceId: record.workspaceId };
  }

  if (record.scope === "board" && record.boardId) {
    const role: BoardRole = record.role === "viewer" ? "viewer" : "editor";
    const current = await resolveBoardAccess(db, user.id, record.boardId);
    const changed = !current || BOARD_ROLE_RANK[role] > BOARD_ROLE_RANK[current.role];
    if (!current) {
      await db
        .insert(boardMembers)
        .values({ boardId: record.boardId, userId: user.id, role })
        .onConflictDoNothing();
    } else if (current.role !== "owner" && changed) {
      await db
        .update(boardMembers)
        .set({ role })
        .where(
          and(
            eq(boardMembers.boardId, record.boardId),
            eq(boardMembers.userId, user.id),
          ),
        );
    }
    if (changed) await notifyBoardAccessChanged(db, record.boardId);
  } else if (record.scope === "workspace" && record.workspaceId) {
    await db
      .insert(workspaceMembers)
      .values({ workspaceId: record.workspaceId, userId: user.id, role: "member" })
      .onConflictDoNothing();
  } else {
    throw new ApiError(409, "CONFLICT", "This invitation is no longer valid.");
  }

  await db
    .update(invitations)
    .set({
      status: "accepted",
      respondedBy: user.id,
      respondedAt: now,
      updatedAt: now,
    })
    .where(eq(invitations.id, record.id));
  await notifyInviterResponse(db, record, user.name, "accept");
  const dto = await loadById(db, record.id);
  if (!dto) throw new ApiError(500, "INTERNAL_ERROR", "Could not load the invitation.");
  return { invitation: dto, boardId: record.boardId, workspaceId: record.workspaceId };
}

export async function respondToInvitationByToken(
  db: Database,
  user: { id: string; name: string; email: string },
  token: string,
  action: "accept" | "reject",
): Promise<InvitationResponseDto> {
  if (!token || token.length > 256) {
    throw new ApiError(404, "NOT_FOUND", "Invitation not found.");
  }
  const record = await loadRecordByTokenHash(db, hashToken(token));
  if (!record) throw new ApiError(404, "NOT_FOUND", "Invitation not found.");
  return respondToInvitationRecord(db, user, record, action);
}

export async function respondToInvitationById(
  db: Database,
  user: { id: string; name: string; email: string },
  invitationId: string,
  action: "accept" | "reject",
): Promise<InvitationResponseDto> {
  const record = await loadRecordById(db, invitationId);
  if (!record) throw new ApiError(404, "NOT_FOUND", "Invitation not found.");
  return respondToInvitationRecord(db, user, record, action);
}

export async function revokeInvitation(
  db: Database,
  userId: string,
  invitationId: string,
): Promise<InvitationDto> {
  const record = await loadRecordById(db, invitationId);
  if (!record) throw new ApiError(404, "NOT_FOUND", "Invitation not found.");
  await requireInvitationManager(db, userId, record);
  await expireStaleInvitations(db);
  const refreshed = await loadRecordById(db, invitationId);
  if (!refreshed || refreshed.status !== "pending") {
    throw new ApiError(409, "CONFLICT", "Only pending invitations can be revoked.");
  }
  const now = new Date();
  await db
    .update(invitations)
    .set({
      status: "revoked",
      respondedBy: userId,
      respondedAt: now,
      updatedAt: now,
    })
    .where(eq(invitations.id, invitationId));
  const dto = await loadById(db, invitationId);
  if (!dto) throw new ApiError(500, "INTERNAL_ERROR", "Could not load the invitation.");
  let workspaceId = record.workspaceId;
  if (record.scope === "board" && record.boardId) {
    const boardRows = await db
      .select({ workspaceId: boards.workspaceId })
      .from(boards)
      .where(eq(boards.id, record.boardId))
      .limit(1);
    workspaceId = boardRows[0]?.workspaceId ?? null;
  }
  if (workspaceId) {
    await recordActivity(db, {
      workspaceId,
      boardId: record.scope === "board" ? record.boardId : null,
      actorId: userId,
      action: record.scope === "board" ? "board.invitation_revoked" : "workspace.invitation_revoked",
      targetType: "invitation",
      targetId: invitationId,
      targetLabel: record.email,
    });
  }
  return dto;
}

export async function resendInvitation(
  db: Database,
  user: { id: string; name: string },
  invitationId: string,
  expiresInDays?: number,
): Promise<InvitationCreatedDto> {
  const record = await loadRecordById(db, invitationId);
  if (!record) throw new ApiError(404, "NOT_FOUND", "Invitation not found.");
  await requireInvitationManager(db, user.id, record);
  await expireStaleInvitations(db);
  const refreshed = await loadRecordById(db, invitationId);
  if (!refreshed || (refreshed.status !== "pending" && refreshed.status !== "expired")) {
    throw new ApiError(
      409,
      "CONFLICT",
      "Only pending or expired invitations can be resent.",
    );
  }
  const days = expiresInDays ?? 7;
  const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  const { token, tokenHash } = newToken();
  const now = new Date();
  await db
    .update(invitations)
    .set({
      tokenHash,
      expiresAt,
      status: "pending",
      respondedBy: null,
      respondedAt: null,
      resendCount: refreshed.resendCount + 1,
      lastSentAt: now,
      updatedAt: now,
    })
    .where(eq(invitations.id, invitationId));

  const target = await targetDetails(
    db,
    refreshed.scope,
    refreshed.scope === "board" ? refreshed.boardId ?? "" : refreshed.workspaceId ?? "",
  );
  const emailStatus = await sendInvitationMessage(db, {
    invitationId,
    to: refreshed.email,
    inviterName: user.name,
    scope: refreshed.scope,
    targetName: target.targetName,
    role: refreshed.role,
    token,
    expiresAt,
  });
  const dto = await loadById(db, invitationId);
  if (!dto) throw new ApiError(500, "INTERNAL_ERROR", "Could not load the invitation.");
  return { ...dto, token, inviteUrl: buildInvitationUrl(token), emailStatus };
}


