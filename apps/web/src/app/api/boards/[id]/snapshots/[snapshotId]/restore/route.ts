import { jsonOk, requireUuidParam, route } from "@/lib/server/api";
import { getDb } from "@/lib/server/db";
import { requireRequestBoardAccess } from "@/lib/server/board-access";
import { restoreBoardSnapshot } from "@/features/boards/server/snapshots";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string; snapshotId: string }>;
}

/**
 * POST /api/boards/:id/snapshots/:snapshotId/restore: editors and owners.
 * Records a safety snapshot of the current persisted state and returns the
 * snapshot's elements; the client applies them to the live document in one
 * CRDT transaction so every collaborator converges on the restored board.
 */
export function POST(request: Request, context: RouteContext) {
  return route(async () => {
    const { id, snapshotId } = await context.params;
    const boardId = requireUuidParam(id, "Board");
    const snapId = requireUuidParam(snapshotId, "Snapshot");
    const db = getDb();
    const { principal } = await requireRequestBoardAccess(request, db, boardId, "editor");
    const detail = await restoreBoardSnapshot(db, principal, boardId, snapId);
    return jsonOk({ data: detail });
  });
}
