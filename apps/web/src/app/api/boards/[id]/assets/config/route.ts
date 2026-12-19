import { jsonOk, requireUuidParam, route } from "@/lib/server/api";
import { getDb } from "@/lib/server/db";
import { requireRequestBoardAccess } from "@/lib/server/board-access";
import {
  ALLOWED_ASSET_CONTENT_TYPES,
  ASSET_MAX_BYTES,
  getAssetStorageDriver,
} from "@/lib/server/asset-storage";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** GET /api/boards/:id/assets/config: upload driver + limits for editors. */
export function GET(request: Request, context: RouteContext) {
  return route(async () => {
    const { id } = await context.params;
    const boardId = requireUuidParam(id, "Board");
    await requireRequestBoardAccess(request, getDb(), boardId, "editor");
    return jsonOk({
      data: {
        driver: getAssetStorageDriver(),
        maxBytes: ASSET_MAX_BYTES,
        allowedTypes: ALLOWED_ASSET_CONTENT_TYPES,
      },
    });
  });
}
