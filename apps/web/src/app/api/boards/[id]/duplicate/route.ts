import { jsonOk, requireUuidParam, route } from "@/lib/server/api";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/guard";
import { duplicateBoard } from "@/features/boards/server/service";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** POST /api/boards/:id/duplicate: copy the board into a new board. */
export function POST(request: Request, context: RouteContext) {
  return route(async () => {
    const user = await requireUser(request);
    const { id } = await context.params;
    const boardId = requireUuidParam(id, "Board");
    const detail = await duplicateBoard(getDb(), user.id, boardId);
    return jsonOk({ data: detail.board }, 201);
  });
}
