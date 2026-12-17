import { jsonOk, requireUuidParam, route } from "@/lib/server/api";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/guard";
import { respondToInvitationById } from "@/features/invitations/server/service";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** POST /api/invitations/:id/reject: decline a pending invitation. */
export function POST(request: Request, context: RouteContext) {
  return route(async () => {
    const user = await requireUser(request);
    const { id } = await context.params;
    const invitationId = requireUuidParam(id, "Invitation");
    const result = await respondToInvitationById(getDb(), user, invitationId, "reject");
    return jsonOk({ data: result });
  });
}
