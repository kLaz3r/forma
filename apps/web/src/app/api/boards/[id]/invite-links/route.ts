import { createInviteLinkSchema } from "@forma/shared";
import {
  jsonOk,
  parseJsonBody,
  requireUuidParam,
  route,
} from "@/lib/server/api";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/guard";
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
    const user = await requireUser(request);
    const { id } = await context.params;
    const boardId = requireUuidParam(id, "Board");
    const links = await listBoardInviteLinks(getDb(), user.id, boardId);
    return jsonOk({ data: links });
  });
}

/** POST /api/boards/:id/invite-links: create an invite link (owners only). */
export function POST(request: Request, context: RouteContext) {
  return route(async () => {
    const user = await requireUser(request);
    const { id } = await context.params;
    const boardId = requireUuidParam(id, "Board");
    await enforceRateLimit(`invite-link:${user.id}`, { limit: 30, windowMs: 60_000 });
    const input = await parseJsonBody(request, createInviteLinkSchema);
    const link = await createBoardInviteLink(getDb(), user.id, boardId, input);
    return jsonOk({ data: link }, 201);
  });
}
