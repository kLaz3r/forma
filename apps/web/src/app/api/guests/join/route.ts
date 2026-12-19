import { guestJoinSchema, type GuestSessionDto } from "@forma/shared";
import { ApiError, jsonOk, parseJsonBody, route } from "@/lib/server/api";
import { getDb } from "@/lib/server/db";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import {
  attachGuestSessionCookie,
  newGuestSessionId,
  signGuestSessionToken,
  type GuestSession,
} from "@/lib/server/guest";
import { resolveGuestInviteLink } from "@/features/members/server/invite-links";
import { getBoardDetail } from "@/features/boards/server/service";

export const runtime = "nodejs";

/**
 * POST /api/guests/join: redeem a guest invite link for a board-scoped guest
 * session cookie. Does not create an account or board membership.
 */
export function POST(request: Request) {
  return route(async () => {
    const input = await parseJsonBody(request, guestJoinSchema);
    await enforceRateLimit(`guest-join:${input.token}`, { limit: 30, windowMs: 60_000 });
    const db = getDb();
    const link = await resolveGuestInviteLink(db, input.token);
    if (!link) {
      throw new ApiError(
        404,
        "NOT_FOUND",
        "This guest link is invalid, expired or has been revoked.",
      );
    }
    const guestId = newGuestSessionId();
    const session: GuestSession = {
      guestId,
      boardId: link.boardId,
      linkId: link.linkId,
      name: input.name,
    };
    const detail = await getBoardDetail(
      db,
      { kind: "guest", guestId, linkId: link.linkId, name: input.name },
      link.boardId,
      "viewer",
    );
    const token = await signGuestSessionToken(session);
    const guest: GuestSessionDto = {
      guestId,
      name: input.name,
      boardId: link.boardId,
      role: link.role,
    };
    const response = jsonOk({ data: { board: detail.board, guest } });
    attachGuestSessionCookie(response, session, token);
    return response;
  });
}
