import { verifyCollabToken } from "@forma/collaboration/auth";
import { resolveBoardAccess, resolveGuestBoardAccess, type Database } from "@forma/db";
import { canEditBoard, type BoardRole } from "@forma/shared";

export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Context attached to every authenticated collaboration connection. */
export interface ConnectionContext {
  userId: string;
  boardId: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  /** Role resolved from the database at authentication time. */
  role: BoardRole;
  /** "guest" when the connection was authorised by a guest invite link. */
  kind: "user" | "guest";
  /** Guest invite link id; revalidated against the database while connected. */
  guestLinkId?: string;
}

/**
 * Error with a client-safe reason. Hocuspocus forwards `reason` to the
 * provider when authentication fails; internal messages are never leaked.
 */
export class CollabAuthError extends Error {
  readonly reason: string;

  constructor(reason: string, message?: string) {
    super(message ?? reason);
    this.name = "CollabAuthError";
    this.reason = reason;
  }
}

export interface AuthenticateConnectionParams {
  token: string;
  documentName: string;
  jwtSecret: string;
  db: Database;
}

/**
 * Server-side connection authorisation. The board id and user id are never
 * trusted from the client: the signed token only proves identity + intent,
 * and board access/role is always re-read from the database.
 */
export async function authenticateConnection(
  params: AuthenticateConnectionParams,
): Promise<ConnectionContext> {
  const { token, documentName, jwtSecret, db } = params;
  if (!UUID_PATTERN.test(documentName)) {
    throw new CollabAuthError("unknown-board", "Invalid board identifier");
  }
  const verified = await verifyCollabToken(token, jwtSecret);
  if (!verified.ok) {
    throw new CollabAuthError(
      verified.reason === "expired" ? "token-expired" : "invalid-token",
      verified.reason === "expired" ? "Collaboration token expired" : "Invalid collaboration token",
    );
  }
  const { claims } = verified;
  if (claims.boardId !== documentName) {
    throw new CollabAuthError("board-mismatch", "Token is not valid for this board");
  }

  if (claims.kind === "guest") {
    if (!claims.guestLinkId || !UUID_PATTERN.test(claims.guestLinkId)) {
      throw new CollabAuthError("invalid-token", "Invalid guest collaboration token");
    }
    const access = await resolveGuestBoardAccess(db, claims.guestLinkId, documentName);
    if (!access) {
      throw new CollabAuthError("forbidden", "This guest link is no longer active");
    }
    return {
      userId: claims.sub,
      boardId: access.boardId,
      name: claims.name,
      email: claims.email,
      avatarUrl: claims.avatarUrl,
      role: access.role,
      kind: "guest",
      guestLinkId: claims.guestLinkId,
    };
  }

  const access = await resolveBoardAccess(db, claims.sub, documentName);
  if (!access) {
    throw new CollabAuthError("forbidden", "You do not have access to this board");
  }
  return {
    userId: claims.sub,
    boardId: access.boardId,
    name: claims.name,
    email: claims.email,
    avatarUrl: claims.avatarUrl,
    role: access.role,
    kind: "user",
  };
}

export function isReadOnlyRole(role: BoardRole): boolean {
  return !canEditBoard(role);
}
