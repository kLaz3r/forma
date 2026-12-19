import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { ApiError, jsonOk, requireUuidParam, route } from "@/lib/server/api";
import { getDb } from "@/lib/server/db";
import { boardPrincipalKey, requireRequestBoardAccess } from "@/lib/server/board-access";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import {
  ALLOWED_ASSET_CONTENT_TYPES,
  ASSET_MAX_BYTES,
  getAssetStorageDriver,
} from "@/lib/server/asset-storage";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** POST /api/boards/:id/assets/upload: Vercel Blob client-upload token route. */
export function POST(request: Request, context: RouteContext) {
  return route(async () => {
    const { id } = await context.params;
    const boardId = requireUuidParam(id, "Board");
    const db = getDb();
    const { principal } = await requireRequestBoardAccess(request, db, boardId, "editor");
    await enforceRateLimit(`asset-upload:${boardPrincipalKey(principal)}`, {
      limit: 60,
      windowMs: 60_000,
    });
    if (getAssetStorageDriver() !== "vercel-blob") {
      throw new ApiError(400, "BAD_REQUEST", "Vercel Blob is not configured.");
    }
    let body: HandleUploadBody;
    try {
      body = (await request.json()) as HandleUploadBody;
    } catch {
      throw new ApiError(400, "BAD_REQUEST", "Request body must be valid JSON.");
    }
    const result = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        let payload: { boardId?: string } = {};
        try {
          payload = JSON.parse(clientPayload ?? "{}") as { boardId?: string };
        } catch {
          throw new Error("Invalid client payload.");
        }
        if (payload.boardId !== boardId) throw new Error("Board mismatch.");
        if (
          !pathname.startsWith(`boards/${boardId}/`) ||
          pathname.includes("..") ||
          pathname.length > 512
        ) {
          throw new Error("Invalid pathname.");
        }
        return {
          allowedContentTypes: [...ALLOWED_ASSET_CONTENT_TYPES],
          maximumSizeInBytes: ASSET_MAX_BYTES,
          addRandomSuffix: true,
          tokenPayload: JSON.stringify({
            userKey: boardPrincipalKey(principal),
            boardId,
          }),
        };
      },
      onUploadCompleted: async () => {},
    });
    return jsonOk(result);
  });
}
