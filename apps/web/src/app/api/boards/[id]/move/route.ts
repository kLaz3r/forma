import { moveBoardSchema } from "@forma/shared";
import { jsonOk, parseJsonBody, requireUuidParam, route } from "@/lib/server/api";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/guard";
import { moveBoard } from "@/features/boards/server/service";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** POST /api/boards/:id/move: move a board into another workspace. */
export function POST(request: Request, context: RouteContext) {
  return route(async () => {
    const user = await requireUser(request);
    const { id } = await context.params;
    const boardId = requireUuidParam(id, "Board");
    const input = await parseJsonBody(request, moveBoardSchema);
    const detail = await moveBoard(getDb(), user.id, boardId, input.workspaceId);
    return jsonOk({ data: detail.board });
  });
}
