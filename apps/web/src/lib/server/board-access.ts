import { eq } from "drizzle-orm";
import {
  resolvePrincipalBoardAccess,
  boards,
  type BoardAccess,
  type BoardPrincipal,
  type Database,
} from "@forma/db";
import { boardRoleAtLeast, type BoardRole } from "@forma/shared";
import { ApiError } from "./api";
import { getSessionUser, type SessionUser } from "./auth";
import { getGuestSessionFromHeaders, type GuestSession } from "./guest";

/** A user id string is treated as a signed-in user principal. */
export type BoardActor = string | BoardPrincipal;

export function toBoardPrincipal(actor: BoardActor): BoardPrincipal {
  return typeof actor === "string" ? { kind: "user", userId: actor } : actor;
}

export function boardPrincipalKey(principal: BoardPrincipal): string {
  return principal.kind === "user" ? principal.userId : `guest:${principal.guestId}`;
}

/**
 * Central HTTP authorisation helper for boards. Distinguishes "does not
 * exist" (404) from "not allowed" (403) and enforces the minimum role.
 */
export async function requirePrincipalBoardAccess(
  db: Database,
  principal: BoardPrincipal,
  boardId: string,
  minimumRole: BoardRole = "viewer",
): Promise<BoardAccess> {
  const existing = await db
    .select({ id: boards.id })
    .from(boards)
    .where(eq(boards.id, boardId))
    .limit(1);
  if (!existing[0]) {
    throw new ApiError(404, "NOT_FOUND", "Board not found.");
  }
  const access = await resolvePrincipalBoardAccess(db, principal, boardId);
  if (!access) {
    throw new ApiError(403, "FORBIDDEN", "You do not have permission to access this board.");
  }
  if (!boardRoleAtLeast(access.role, minimumRole)) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      minimumRole === "owner"
        ? "Only board owners can manage this board."
        : "You need edit access to do that.",
    );
  }
  return access;
}

/** Authorisation for either an account user id or an explicit board principal. */
export async function requireBoardAccessForActor(
  db: Database,
  actor: BoardActor,
  boardId: string,
  minimumRole: BoardRole = "viewer",
): Promise<BoardAccess> {
  return requirePrincipalBoardAccess(db, toBoardPrincipal(actor), boardId, minimumRole);
}

/** Backwards-compatible account-only authorisation helper. */
export async function requireBoardAccess(
  db: Database,
  userId: string,
  boardId: string,
  minimumRole: BoardRole = "viewer",
): Promise<BoardAccess> {
  return requirePrincipalBoardAccess(db, { kind: "user", userId }, boardId, minimumRole);
}

export interface RequestBoardActor {
  principal: BoardPrincipal;
  user: SessionUser | null;
  guest: GuestSession | null;
}

/**
 * Resolves request identity for a board-scoped endpoint: a signed-in session
 * takes precedence, otherwise a valid guest session cookie for this board.
 */
export async function resolveRequestBoardActor(
  request: Request,
  boardId: string,
): Promise<RequestBoardActor> {
  const user = await getSessionUser(request.headers);
  if (user) {
    return { principal: { kind: "user", userId: user.id }, user, guest: null };
  }
  const guest = await getGuestSessionFromHeaders(request.headers, boardId);
  if (guest) {
    return {
      principal: {
        kind: "guest",
        guestId: guest.guestId,
        linkId: guest.linkId,
        name: guest.name,
      },
      user: null,
      guest,
    };
  }
  throw new ApiError(
    401,
    "UNAUTHORIZED",
    "You must be signed in or join with a guest link to do that.",
  );
}

export async function requireRequestBoardAccess(
  request: Request,
  db: Database,
  boardId: string,
  minimumRole: BoardRole = "viewer",
): Promise<{ access: BoardAccess } & RequestBoardActor> {
  const actor = await resolveRequestBoardActor(request, boardId);
  const access = await requirePrincipalBoardAccess(
    db,
    actor.principal,
    boardId,
    minimumRole,
  );
  return { ...actor, access };
}
