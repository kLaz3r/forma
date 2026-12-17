import { randomBytes } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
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
} from "@forma/shared";
import { ApiError } from "@/lib/server/api";
import { requireBoardAccess } from "@/lib/server/board-access";
import { notifyBoardAccessChanged } from "@/lib/server/collab-notify";
import { getBoardDetail, type BoardDetail } from "@/features/boards/server/service";

interface LinkRow {
  id: string;
  boardId: string;
  token: string;
  role: BoardRole;
  expiresAt: Date | null;
  createdAt: Date;
}

function toDto(row: LinkRow): BoardInviteLinkDto {
  return {
    id: row.id,
    boardId: row.boardId,
    token: row.token,
    role: (row.role === "viewer" ? "viewer" : "editor") as InvitableBoardRole,
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Lists active invite links for a board (owners only). */
export async function listBoardInviteLinks(
  db: Database,
  userId: string,
  boardId: string,
): Promise<BoardInviteLinkDto[]> {
  await requireBoardAccess(db, userId, boardId, "owner");
  const rows = await db
    .select({
      id: boardInviteLinks.id,
      boardId: boardInviteLinks.boardId,
      token: boardInviteLinks.token,
      role: boardInviteLinks.role,
      expiresAt: boardInviteLinks.expiresAt,
      createdAt: boardInviteLinks.createdAt,
    })
    .from(boardInviteLinks)
    .where(eq(boardInviteLinks.boardId, boardId))
    .orderBy(desc(boardInviteLinks.createdAt));
  return rows.map(toDto);
}

/** Creates a shareable editor/viewer invite link (owners only). */
export async function createBoardInviteLink(
  db: Database,
  userId: string,
  boardId: string,
  input: CreateInviteLinkInput,
): Promise<BoardInviteLinkDto> {
  await requireBoardAccess(db, userId, boardId, "owner");
  const token = randomBytes(24).toString("base64url");
  const expiresAt = new Date(Date.now() + input.expiresInDays * 24 * 60 * 60 * 1000);
  const inserted = await db
    .insert(boardInviteLinks)
    .values({ boardId, token, role: input.role, createdBy: userId, expiresAt })
    .returning({
      id: boardInviteLinks.id,
      boardId: boardInviteLinks.boardId,
      token: boardInviteLinks.token,
      role: boardInviteLinks.role,
      expiresAt: boardInviteLinks.expiresAt,
      createdAt: boardInviteLinks.createdAt,
    });
  const row = inserted[0];
  if (!row) throw new ApiError(500, "INTERNAL_ERROR", "Could not create the invite link.");
  return toDto(row);
}

/** Revokes an invite link (owners only). */
export async function revokeBoardInviteLink(
  db: Database,
  userId: string,
  boardId: string,
  linkId: string,
): Promise<void> {
  await requireBoardAccess(db, userId, boardId, "owner");
  const deleted = await db
    .delete(boardInviteLinks)
    .where(and(eq(boardInviteLinks.boardId, boardId), eq(boardInviteLinks.id, linkId)))
    .returning({ id: boardInviteLinks.id });
  if (deleted.length === 0) {
    throw new ApiError(404, "NOT_FOUND", "Invite link not found.");
  }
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
      expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    },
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
