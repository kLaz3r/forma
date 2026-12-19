import { signCollabToken } from "@forma/collaboration/auth";
import { LIMITS, type CollabTokenResponse } from "@forma/shared";
import { jsonOk, requireUuidParam, route } from "@/lib/server/api";
import { getDb } from "@/lib/server/db";
import { getCollabJwtSecret } from "@/lib/server/env";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import {
  boardPrincipalKey,
  requireRequestBoardAccess,
} from "@/lib/server/board-access";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * POST /api/boards/:id/collab-token: mints a short-lived, board-scoped token
 * for the WebSocket handshake. Identity comes from the session or a guest
 * session cookie; board access is re-verified here, and again by the
 * collaboration server on connect.
 */
export function POST(request: Request, context: RouteContext) {
  return route(async () => {
    const { id } = await context.params;
    const boardId = requireUuidParam(id, "Board");
    const db = getDb();
    const { access, principal, user, guest } = await requireRequestBoardAccess(
      request,
      db,
      boardId,
      "viewer",
    );
    await enforceRateLimit(`collab-token:${boardPrincipalKey(principal)}:${boardId}`, {
      limit: 60,
      windowMs: 60_000,
    });

    const profile = user
      ? {
          id: user.id,
          name: user.name,
          email: user.email,
          avatarUrl: user.avatarUrl,
        }
      : {
          id: guest!.guestId,
          name: guest!.name,
          email: "",
          avatarUrl: null,
        };
    const token = await signCollabToken(
      {
        userId: profile.id,
        boardId,
        name: profile.name,
        email: profile.email,
        avatarUrl: profile.avatarUrl,
        ...(guest ? { guestLinkId: guest.linkId } : {}),
      },
      getCollabJwtSecret(),
    );
    const response: CollabTokenResponse = {
      token,
      expiresIn: LIMITS.collabTokenTtlSeconds,
      boardId,
      role: access.role,
      user: profile,
    };
    return jsonOk({ data: response });
  });
}
