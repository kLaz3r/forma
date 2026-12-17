import { signCollabToken } from "@forma/collaboration/auth";
import { LIMITS, type CollabTokenResponse } from "@forma/shared";
import { jsonOk, requireUuidParam, route } from "@/lib/server/api";
import { getDb } from "@/lib/server/db";
import { getCollabJwtSecret } from "@/lib/server/env";
import { requireUser } from "@/lib/server/guard";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { requireBoardAccess } from "@/lib/server/board-access";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * POST /api/boards/:id/collab-token — mints a short-lived, board-scoped token
 * for the WebSocket handshake. Identity comes from the session; board access
 * is re-verified here, and again by the collaboration server on connect.
 */
export function POST(request: Request, context: RouteContext) {
  return route(async () => {
    const user = await requireUser(request);
    const { id } = await context.params;
    const boardId = requireUuidParam(id, "Board");
    const db = getDb();
    const access = await requireBoardAccess(db, user.id, boardId, "viewer");
    await enforceRateLimit(`collab-token:${user.id}:${boardId}`, { limit: 60, windowMs: 60_000 });

    const token = await signCollabToken(
      {
        userId: user.id,
        boardId,
        name: user.name,
        email: user.email,
        avatarUrl: user.avatarUrl,
      },
      getCollabJwtSecret(),
    );
    const response: CollabTokenResponse = {
      token,
      expiresIn: LIMITS.collabTokenTtlSeconds,
      boardId,
      role: access.role,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        avatarUrl: user.avatarUrl,
      },
    };
    return jsonOk({ data: response });
  });
}
