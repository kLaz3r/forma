import { jsonOk, route } from "@/lib/server/api";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/guard";
import { acceptBoardInviteLink } from "@/features/members/server/invite-links";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ token: string }>;
}

/** POST /api/invites/:token: accept a board invite link for the signed-in user. */
export function POST(request: Request, context: RouteContext) {
  return route(async () => {
    const user = await requireUser(request);
    const { token } = await context.params;
    const detail = await acceptBoardInviteLink(getDb(), user.id, token);
    return jsonOk({ data: detail.board });
  });
}
