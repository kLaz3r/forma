import { jsonOk, requireUuidParam, route } from "@/lib/server/api";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/guard";
import { revokeInvitation } from "@/features/invitations/server/service";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** DELETE /api/invitations/:id: revoke a pending invitation (owners only). */
export function DELETE(request: Request, context: RouteContext) {
  return route(async () => {
    const user = await requireUser(request);
    const { id } = await context.params;
    const invitationId = requireUuidParam(id, "Invitation");
    const invitation = await revokeInvitation(getDb(), user.id, invitationId);
    return jsonOk({ data: invitation });
  });
}
