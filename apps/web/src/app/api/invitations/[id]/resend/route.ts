import { resendInvitationSchema } from "@forma/shared";
import { jsonOk, requireUuidParam, route } from "@/lib/server/api";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/guard";
import { resendInvitation } from "@/features/invitations/server/service";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** POST /api/invitations/:id/resend: rotate token, extend expiry and resend email. */
export function POST(request: Request, context: RouteContext) {
  return route(async () => {
    const user = await requireUser(request);
    const { id } = await context.params;
    const invitationId = requireUuidParam(id, "Invitation");
    let raw: unknown = {};
    try {
      const text = await request.text();
      if (text.trim().length > 0) raw = JSON.parse(text);
    } catch {
      raw = {};
    }
    const parsed = resendInvitationSchema.safeParse(raw);
    const input = parsed.success ? parsed.data : {};
    const invitation = await resendInvitation(
      getDb(),
      user,
      invitationId,
      input.expiresInDays,
    );
    return jsonOk({ data: invitation });
  });
}
