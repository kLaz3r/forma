import { jsonOk, requireUuidParam, route } from "@/lib/server/api";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/guard";
import { listBoardSnapshots } from "@/features/boards/server/snapshots";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** GET /api/boards/:id/snapshots — version history metadata (any board member). */
export function GET(request: Request, context: RouteContext) {
  return route(async () => {
    const user = await requireUser(request);
    const { id } = await context.params;
    const boardId = requireUuidParam(id, "Board");
    const snapshots = await listBoardSnapshots(getDb(), user.id, boardId);
    return jsonOk({ data: snapshots });
  });
}
