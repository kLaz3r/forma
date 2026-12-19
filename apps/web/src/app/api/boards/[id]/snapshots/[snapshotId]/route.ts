import { jsonOk, requireUuidParam, route } from "@/lib/server/api";
import { getDb } from "@/lib/server/db";
import { requireRequestBoardAccess } from "@/lib/server/board-access";
import { getBoardSnapshot } from "@/features/boards/server/snapshots";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string; snapshotId: string }>;
}

/** GET /api/boards/:id/snapshots/:snapshotId: snapshot contents for preview. */
export function GET(request: Request, context: RouteContext) {
  return route(async () => {
    const { id, snapshotId } = await context.params;
    const boardId = requireUuidParam(id, "Board");
    const snapId = requireUuidParam(snapshotId, "Snapshot");
    const db = getDb();
    const { principal } = await requireRequestBoardAccess(request, db, boardId, "viewer");
    const detail = await getBoardSnapshot(db, principal, boardId, snapId);
    return jsonOk({ data: detail });
  });
}
