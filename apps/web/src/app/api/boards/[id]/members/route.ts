import { inviteMemberSchema } from "@forma/shared";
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
  inviteBoardMember,
  listBoardMembers,
} from "@/features/members/server/service";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** GET /api/boards/:id/members — any board member (including viewers). */
export function GET(request: Request, context: RouteContext) {
  return route(async () => {
    const user = await requireUser(request);
    const { id } = await context.params;
    const boardId = requireUuidParam(id, "Board");
    const members = await listBoardMembers(getDb(), user.id, boardId);
    return jsonOk({ data: members });
  });
}

/** POST /api/boards/:id/members — invite an existing user (owners only). */
export function POST(request: Request, context: RouteContext) {
  return route(async () => {
    const user = await requireUser(request);
    const { id } = await context.params;
    const boardId = requireUuidParam(id, "Board");
    await enforceRateLimit(`invite:${user.id}`, { limit: 30, windowMs: 60_000 });
    const input = await parseJsonBody(request, inviteMemberSchema);
    const member = await inviteBoardMember(getDb(), user.id, boardId, input);
    return jsonOk({ data: member }, 201);
  });
}
