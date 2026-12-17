import { z } from "zod";
import { jsonOk, parseJsonBody, requireUuidParam, route } from "@/lib/server/api";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/guard";
import { finalizeBlobAsset } from "@/features/boards/server/assets";

export const runtime = "nodejs";

const finalizeSchema = z.object({ pathname: z.string().min(1).max(512) });

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** POST /api/boards/:id/assets/finalize: validate + record a completed blob upload. */
export function POST(request: Request, context: RouteContext) {
  return route(async () => {
    const user = await requireUser(request);
    const { id } = await context.params;
    const boardId = requireUuidParam(id, "Board");
    const input = await parseJsonBody(request, finalizeSchema);
    const asset = await finalizeBlobAsset(getDb(), user.id, boardId, input.pathname);
    return jsonOk({ data: asset }, 201);
  });
}
