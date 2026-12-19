import { randomBytes } from "node:crypto";
import { and, desc, eq, ne } from "drizzle-orm";
import {
  boardInviteLinks,
  boardMembers,
  boards,
  resolveBoardAccess,
  workspaces,
  type Database,
} from "@forma/db";
import {
  BOARD_ROLE_RANK,
  type BoardInviteLinkDto,
  type BoardInvitePreviewDto,
  type BoardRole,
  type CreateInviteLinkInput,
  type InvitableBoardRole,
  type InviteLinkKind,
} from "@forma/shared";
import { ApiError } from "@/lib/server/api";
import {
  requireBoardAccessForActor,
  toBoardPrincipal,
  type BoardActor,
} from "@/lib/server/board-access";
import { notifyBoardAccessChanged } from "@/lib/server/collab-notify";
import { getBoardDetail, type BoardDetail } from "@/features/boards/server/service";
import { recordActivity } from "@/features/activity/server/service";

interface LinkRow {
  id: string;
  boardId: string;
  token: string;
  role: BoardRole;
  kind: InviteLinkKind;
  expiresAt: Date | null;
  createdAt: Date;
}

function toDto(row: LinkRow): BoardInviteLinkDto {
  return {
    id: row.id,
    boardId: row.boardId,
    token: row.token,
    role: (row.role === "viewer" ? "viewer" : "editor") as InvitableBoardRole,
    kind: row.kind,
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Lists active invite links for a board (owners only). */
export async function listBoardInviteLinks(
  db: Database,
  actor: BoardActor,
  boardId: string,
): Promise<BoardInviteLinkDto[]> {
  await requireBoardAccessForActor(db, actor, boardId, "owner");
  const rows = await db
    .select({
      id: boardInviteLinks.id,
      boardId: boardInviteLinks.boardId,
      token: boardInviteLinks.token,
      role: boardInviteLinks.role,
      kind: boardInviteLinks.kind,
      expiresAt: boardInviteLinks.expiresAt,
      createdAt: boardInviteLinks.createdAt,
    })
    .from(boardInviteLinks)
    .where(
      and(
        eq(boardInviteLinks.boardId, boardId),
        // Owner links are private guest-session credentials, never listed.
        ne(boardInviteLinks.role, "owner"),
      ),
    )
    .orderBy(desc(boardInviteLinks.createdAt));
  return rows.map(toDto);
}

/** Creates a shareable editor/viewer invite link (owners only). */
export async function createBoardInviteLink(
  db: Database,
  actor: BoardActor,
  boardId: string,
  input: CreateInviteLinkInput,
): Promise<BoardInviteLinkDto> {
  const access = await requireBoardAccessForActor(db, actor, boardId, "owner");
  const principal = toBoardPrincipal(actor);
  // Guest owners have no users row; their links are attributed to the board's
  // synthetic creator so the created_by foreign key stays valid.
  const createdBy = principal.kind === "user" ? principal.userId : access.createdBy;
  const token = randomBytes(24).toString("base64url");
  const expiresAt = new Date(Date.now() + input.expiresInDays * 24 * 60 * 60 * 1000);
  const inserted = await db
    .insert(boardInviteLinks)
    .values({ boardId, token, role: input.role, kind: input.kind, createdBy, expiresAt })
    .returning({
      id: boardInviteLinks.id,
      boardId: boardInviteLinks.boardId,
      token: boardInviteLinks.token,
      role: boardInviteLinks.role,
      kind: boardInviteLinks.kind,
      expiresAt: boardInviteLinks.expiresAt,
      createdAt: boardInviteLinks.createdAt,
    });
  const row = inserted[0];
  if (!row) throw new ApiError(500, "INTERNAL_ERROR", "Could not create the invite link.");
  await recordActivity(db, {
    workspaceId: access.workspaceId,
    boardId,
    actorId: principal.kind === "user" ? principal.userId : null,
    actorName: principal.kind === "guest" ? principal.name : null,
    action: "board.link_created",
    targetType: "invite_link",
    targetId: row.id,
    targetLabel: `${row.kind} link (${row.role})`,
    metadata: { kind: row.kind, role: row.role, expiresAt: row.expiresAt?.toISOString() ?? null },
  });
  return toDto(row);
}

/** Revokes an invite link (owners only). */
export async function revokeBoardInviteLink(
  db: Database,
  actor: BoardActor,
  boardId: string,
  linkId: string,
): Promise<void> {
  const access = await requireBoardAccessForActor(db, actor, boardId, "owner");
  const principal = toBoardPrincipal(actor);
  const deleted = await db
    .delete(boardInviteLinks)
    .where(
      and(
        eq(boardInviteLinks.boardId, boardId),
        eq(boardInviteLinks.id, linkId),
        ne(boardInviteLinks.role, "owner"),
      ),
    )
    .returning({ id: boardInviteLinks.id });
  if (deleted.length === 0) {
    throw new ApiError(404, "NOT_FOUND", "Invite link not found.");
  }
  // Close open guest connections immediately when a guest link is revoked.
  await notifyBoardAccessChanged(db, boardId);
  await recordActivity(db, {
    workspaceId: access.workspaceId,
    boardId,
    actorId: principal.kind === "user" ? principal.userId : null,
    actorName: principal.kind === "guest" ? principal.name : null,
    action: "board.link_revoked",
    targetType: "invite_link",
    targetId: linkId,
  });
}

export type InvitePreviewResult =
  | { ok: true; preview: BoardInvitePreviewDto }
  | { ok: false; reason: "invalid" | "expired" };

/** Resolves an invite token without accepting it. */
export async function getBoardInvitePreview(
  db: Database,
  token: string,
): Promise<InvitePreviewResult> {
  if (token.length === 0 || token.length > 64) return { ok: false, reason: "invalid" };
  const rows = await db
    .select({
      boardId: boardInviteLinks.boardId,
      role: boardInviteLinks.role,
      kind: boardInviteLinks.kind,
      expiresAt: boardInviteLinks.expiresAt,
      boardTitle: boards.title,
      workspaceName: workspaces.name,
    })
    .from(boardInviteLinks)
    .innerJoin(boards, eq(boards.id, boardInviteLinks.boardId))
    .innerJoin(workspaces, eq(workspaces.id, boards.workspaceId))
    .where(eq(boardInviteLinks.token, token))
    .limit(1);
  const row = rows[0];
  if (!row) return { ok: false, reason: "invalid" };
  if (row.kind === "guest" && row.role === "owner") {
    return { ok: false, reason: "invalid" };
  }
  if (row.expiresAt && row.expiresAt.getTime() <= Date.now()) {
    return { ok: false, reason: "expired" };
  }
  return {
    ok: true,
    preview: {
      boardId: row.boardId,
      boardTitle: row.boardTitle,
      workspaceName: row.workspaceName,
      role: (row.role === "viewer" ? "viewer" : "editor") as InvitableBoardRole,
      kind: row.kind,
      expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    },
  };
}

export interface GuestInviteLink {
  linkId: string;
  boardId: string;
  role: InvitableBoardRole;
}

/** Resolves an active guest invite link token for anonymous joining. */
export async function resolveGuestInviteLink(
  db: Database,
  token: string,
): Promise<GuestInviteLink | null> {
  if (token.length === 0 || token.length > 64) return null;
  const rows = await db
    .select({
      id: boardInviteLinks.id,
      boardId: boardInviteLinks.boardId,
      role: boardInviteLinks.role,
      expiresAt: boardInviteLinks.expiresAt,
    })
    .from(boardInviteLinks)
    .where(and(eq(boardInviteLinks.token, token), eq(boardInviteLinks.kind, "guest")))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  if (row.role === "owner") return null;
  if (row.expiresAt && row.expiresAt.getTime() <= Date.now()) return null;
  return {
    linkId: row.id,
    boardId: row.boardId,
    role: (row.role === "viewer" ? "viewer" : "editor") as InvitableBoardRole,
  };
}

/**
 * Accepts an invite link for the signed-in user. Adds or upgrades explicit
 * board membership without ever downgrading existing access.
 */
export async function acceptBoardInviteLink(
  db: Database,
  userId: string,
  token: string,
): Promise<BoardDetail> {
  const preview = await getBoardInvitePreview(db, token);
  if (!preview.ok) {
    throw new ApiError(
      404,
      "NOT_FOUND",
      preview.reason === "expired"
        ? "This invite link has expired. Ask a board owner for a new one."
        : "This invite link is invalid or has been revoked.",
    );
  }
  if (preview.preview.kind !== "member") {
    throw new ApiError(404, "NOT_FOUND", "This invite link is not valid for joining as a member.");
  }
  const { boardId, role } = preview.preview;
  const current = await resolveBoardAccess(db, userId, boardId);
  const changed = !current || BOARD_ROLE_RANK[role] > BOARD_ROLE_RANK[current.role];
  if (!current) {
    await db.insert(boardMembers).values({ boardId, userId, role }).onConflictDoNothing();
  } else if (current.role !== "owner" && changed) {
    await db
      .update(boardMembers)
      .set({ role })
      .where(and(eq(boardMembers.boardId, boardId), eq(boardMembers.userId, userId)));
  }
  if (changed) await notifyBoardAccessChanged(db, boardId);
  return getBoardDetail(db, userId, boardId, "viewer");
}
