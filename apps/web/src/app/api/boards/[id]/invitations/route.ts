import { createBoardInvitationSchema } from "@forma/shared";
import { jsonOk, parseJsonBody, requireUuidParam, route } from "@/lib/server/api";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/guard";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import {
  createInvitation,
  listSentInvitations,
} from "@/features/invitations/server/service";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** GET /api/boards/:id/invitations: track sent invitations (owners only). */
export function GET(request: Request, context: RouteContext) {
  return route(async () => {
    const user = await requireUser(request);
    const { id } = await context.params;
    const boardId = requireUuidParam(id, "Board");
    const data = await listSentInvitations(getDb(), user.id, "board", boardId);
    return jsonOk({ data });
  });
}

/** POST /api/boards/:id/invitations: create a pending email invitation (owners only). */
export function POST(request: Request, context: RouteContext) {
  return route(async () => {
    const user = await requireUser(request);
    const { id } = await context.params;
    const boardId = requireUuidParam(id, "Board");
    await enforceRateLimit(`invite:${user.id}`, { limit: 30, windowMs: 60_000 });
    const input = await parseJsonBody(request, createBoardInvitationSchema);
    const invitation = await createInvitation(getDb(), user, "board", boardId, input);
    return jsonOk({ data: invitation }, 201);
  });
}
