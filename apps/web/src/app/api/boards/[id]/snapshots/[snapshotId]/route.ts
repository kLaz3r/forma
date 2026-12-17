import { jsonOk, requireUuidParam, route } from "@/lib/server/api";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/guard";
import { getBoardSnapshot } from "@/features/boards/server/snapshots";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string; snapshotId: string }>;
}

/** GET /api/boards/:id/snapshots/:snapshotId — snapshot contents for preview. */
export function GET(request: Request, context: RouteContext) {
  return route(async () => {
    const user = await requireUser(request);
    const { id, snapshotId } = await context.params;
    const boardId = requireUuidParam(id, "Board");
    const snapId = requireUuidParam(snapshotId, "Snapshot");
    const detail = await getBoardSnapshot(getDb(), user.id, boardId, snapId);
    return jsonOk({ data: detail });
  });
}
