import { startGuestBoardSchema, type GuestSessionDto } from "@forma/shared";
import { jsonOk, parseJsonBody, route } from "@/lib/server/api";
import { getDb } from "@/lib/server/db";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import {
  attachGuestSessionCookie,
  newGuestSessionId,
  signGuestSessionToken,
  type GuestSession,
} from "@/lib/server/guest";
import { startGuestBoard } from "@/features/members/server/guest-boards";
import { getBoardDetail } from "@/features/boards/server/service";

export const runtime = "nodejs";

/**
 * POST /api/guests/boards: creates an anonymous board and an owner-scoped
 * guest session cookie so a visitor can start a board without an account.
 */
export function POST(request: Request) {
  return route(async () => {
    const input = await parseJsonBody(request, startGuestBoardSchema);
    const forwarded = request.headers.get("x-forwarded-for");
    const ip = forwarded?.split(",")[0]?.trim() || "local";
    await enforceRateLimit(`guest-board-create:${ip}`, { limit: 10, windowMs: 60_000 });

    const db = getDb();
    const started = await startGuestBoard(db, input);
    const guestId = newGuestSessionId();
    const session: GuestSession = {
      guestId,
      boardId: started.boardId,
      linkId: started.linkId,
      name: input.name,
    };
    const detail = await getBoardDetail(
      db,
      { kind: "guest", guestId, linkId: started.linkId, name: input.name },
      started.boardId,
      "viewer",
    );
    const token = await signGuestSessionToken(session);
    const guest: GuestSessionDto = {
      guestId,
      name: input.name,
      boardId: started.boardId,
      role: "owner",
    };
    const response = jsonOk(
      { data: { board: detail.board, guest } },
      201,
    );
    attachGuestSessionCookie(response, session, token);
    return response;
  });
}
