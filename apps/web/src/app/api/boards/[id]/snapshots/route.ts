import { jsonOk, requireUuidParam, route } from "@/lib/server/api";
import { getDb } from "@/lib/server/db";
import { requireRequestBoardAccess } from "@/lib/server/board-access";
import { listBoardSnapshots } from "@/features/boards/server/snapshots";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** GET /api/boards/:id/snapshots: version history metadata (any board member). */
export function GET(request: Request, context: RouteContext) {
  return route(async () => {
    const { id } = await context.params;
    const boardId = requireUuidParam(id, "Board");
    const db = getDb();
    const { principal } = await requireRequestBoardAccess(request, db, boardId, "viewer");
    const snapshots = await listBoardSnapshots(db, principal, boardId);
    return jsonOk({ data: snapshots });
  });
}
