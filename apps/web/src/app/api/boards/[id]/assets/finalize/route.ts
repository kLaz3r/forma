import { z } from "zod";
import { jsonOk, parseJsonBody, requireUuidParam, route } from "@/lib/server/api";
import { getDb } from "@/lib/server/db";
import { requireRequestBoardAccess } from "@/lib/server/board-access";
import { finalizeBlobAsset } from "@/features/boards/server/assets";

export const runtime = "nodejs";

const finalizeSchema = z.object({ pathname: z.string().min(1).max(512) });

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** POST /api/boards/:id/assets/finalize: validate + record a completed blob upload. */
export function POST(request: Request, context: RouteContext) {
  return route(async () => {
    const { id } = await context.params;
    const boardId = requireUuidParam(id, "Board");
    const db = getDb();
    const { principal } = await requireRequestBoardAccess(request, db, boardId, "editor");
    const input = await parseJsonBody(request, finalizeSchema);
    const asset = await finalizeBlobAsset(db, principal, boardId, input.pathname);
    return jsonOk({ data: asset }, 201);
  });
}
