import { ApiError, jsonOk, requireUuidParam, route } from "@/lib/server/api";
import { getDb } from "@/lib/server/db";
import { boardPrincipalKey, requireRequestBoardAccess } from "@/lib/server/board-access";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { createLocalAsset } from "@/features/boards/server/assets";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** POST /api/boards/:id/assets/upload-local: multipart upload for local dev storage. */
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
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      throw new ApiError(400, "BAD_REQUEST", "Expected multipart form data.");
    }
    const file = form.get("file");
    if (!(file instanceof File)) {
      throw new ApiError(422, "VALIDATION_ERROR", "An image file is required.");
    }
    const asset = await createLocalAsset(db, principal, boardId, file);
    return jsonOk({ data: asset }, 201);
  });
}
