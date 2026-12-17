import { jsonOk, route } from "@/lib/server/api";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/guard";
import { listReceivedInvitations } from "@/features/invitations/server/service";

export const runtime = "nodejs";

/** GET /api/invitations: pending invitations addressed to the signed-in user. */
export function GET(request: Request) {
  return route(async () => {
    const user = await requireUser(request);
    const data = await listReceivedInvitations(getDb(), user.email);
    return jsonOk({ data });
  });
}
