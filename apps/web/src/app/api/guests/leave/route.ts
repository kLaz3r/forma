import { guestLeaveSchema } from "@forma/shared";
import { jsonOk, parseJsonBody, route } from "@/lib/server/api";
import { clearGuestSessionCookie } from "@/lib/server/guest";

export const runtime = "nodejs";

/** POST /api/guests/leave: clears the caller's guest session cookie for a board. */
export function POST(request: Request) {
  return route(async () => {
    const input = await parseJsonBody(request, guestLeaveSchema);
    const response = jsonOk({ data: { ok: true } });
    clearGuestSessionCookie(response, input.boardId);
    return response;
  });
}
