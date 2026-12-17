import { jsonOk, requireUuidParam, route } from "@/lib/server/api";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/guard";
import { setBoardArchived } from "@/features/boards/server/service";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** POST /api/boards/:id/archive: archive the board (owner only). */
export function POST(request: Request, context: RouteContext) {
  return route(async () => {
    const user = await requireUser(request);
    const { id } = await context.params;
    const boardId = requireUuidParam(id, "Board");
    const detail = await setBoardArchived(getDb(), user.id, boardId, true);
    return jsonOk({ data: detail.board });
  });
}

/** DELETE /api/boards/:id/archive: restore an archived board (owner only). */
export function DELETE(request: Request, context: RouteContext) {
  return route(async () => {
    const user = await requireUser(request);
    const { id } = await context.params;
    const boardId = requireUuidParam(id, "Board");
    const detail = await setBoardArchived(getDb(), user.id, boardId, false);
    return jsonOk({ data: detail.board });
  });
}
