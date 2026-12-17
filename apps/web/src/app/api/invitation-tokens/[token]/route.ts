import { invitationResponseSchema } from "@forma/shared";
import { jsonOk, parseJsonBody, route } from "@/lib/server/api";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/guard";
import {
  getInvitationPreviewByToken,
  respondToInvitationByToken,
} from "@/features/invitations/server/service";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ token: string }>;
}

/** GET /api/invitation-tokens/:token: resolve invitation metadata for a token. */
export function GET(request: Request, context: RouteContext) {
  return route(async () => {
    const { token } = await context.params;
    const preview = await getInvitationPreviewByToken(getDb(), token);
    return jsonOk({ data: preview });
  });
}

/** POST /api/invitation-tokens/:token: accept or reject using an email token. */
export function POST(request: Request, context: RouteContext) {
  return route(async () => {
    const user = await requireUser(request);
    const { token } = await context.params;
    const input = await parseJsonBody(request, invitationResponseSchema);
    const result = await respondToInvitationByToken(getDb(), user, token, input.action);
    return jsonOk({ data: result });
  });
}
