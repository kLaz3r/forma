import { inviteWorkspaceMemberSchema } from "@forma/shared";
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
  inviteWorkspaceMember,
  listWorkspaceMembers,
} from "@/features/members/server/workspace-service";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** GET /api/workspaces/:id/members — any workspace member. */
export function GET(request: Request, context: RouteContext) {
  return route(async () => {
    const user = await requireUser(request);
    const { id } = await context.params;
    const workspaceId = requireUuidParam(id, "Workspace");
    const members = await listWorkspaceMembers(getDb(), user.id, workspaceId);
    return jsonOk({ data: members });
  });
}

/** POST /api/workspaces/:id/members — add an existing user by email (owner only). */
export function POST(request: Request, context: RouteContext) {
  return route(async () => {
    const user = await requireUser(request);
    const { id } = await context.params;
    const workspaceId = requireUuidParam(id, "Workspace");
    await enforceRateLimit(`invite:${user.id}`, { limit: 30, windowMs: 60_000 });
    const input = await parseJsonBody(request, inviteWorkspaceMemberSchema);
    const member = await inviteWorkspaceMember(getDb(), user.id, workspaceId, input.email);
    return jsonOk({ data: member }, 201);
  });
}
