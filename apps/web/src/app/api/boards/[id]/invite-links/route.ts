import { createInviteLinkSchema } from "@forma/shared";
import {
  jsonOk,
  parseJsonBody,
  requireUuidParam,
  route,
} from "@/lib/server/api";
import { getDb } from "@/lib/server/db";
import { boardPrincipalKey, requireRequestBoardAccess } from "@/lib/server/board-access";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import {
  createBoardInviteLink,
  listBoardInviteLinks,
} from "@/features/members/server/invite-links";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** GET /api/boards/:id/invite-links: list invite links (owners only). */
export function GET(request: Request, context: RouteContext) {
  return route(async () => {
    const { id } = await context.params;
    const boardId = requireUuidParam(id, "Board");
    const db = getDb();
    const { principal } = await requireRequestBoardAccess(request, db, boardId, "owner");
    const links = await listBoardInviteLinks(db, principal, boardId);
    return jsonOk({ data: links });
  });
}

/** POST /api/boards/:id/invite-links: create an invite link (owners only). */
export function POST(request: Request, context: RouteContext) {
  return route(async () => {
    const { id } = await context.params;
    const boardId = requireUuidParam(id, "Board");
    const db = getDb();
    const input = await parseJsonBody(request, createInviteLinkSchema);
    const { principal } = await requireRequestBoardAccess(request, db, boardId, "owner");
    await enforceRateLimit(`invite-link:${boardPrincipalKey(principal)}`, {
      limit: 30,
      windowMs: 60_000,
    });
    const link = await createBoardInviteLink(db, principal, boardId, input);
    return jsonOk({ data: link }, 201);
  });
}
