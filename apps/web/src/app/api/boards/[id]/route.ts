import { NextResponse } from "next/server";
import { updateBoardSchema } from "@forma/shared";
import {
  jsonOk,
  parseJsonBody,
  requireUuidParam,
  route,
} from "@/lib/server/api";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/guard";
import {
  deleteBoard,
  getBoardDetail,
  renameBoard,
} from "@/features/boards/server/service";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** GET /api/boards/:id — board metadata for an authorised member. */
export function GET(request: Request, context: RouteContext) {
  return route(async () => {
    const user = await requireUser(request);
    const { id } = await context.params;
    const detail = await getBoardDetail(getDb(), user.id, requireUuidParam(id, "Board"));
    return jsonOk({ data: detail.board });
  });
}

/** PATCH /api/boards/:id — rename (editors and owners). */
export function PATCH(request: Request, context: RouteContext) {
  return route(async () => {
    const user = await requireUser(request);
    const { id } = await context.params;
    const boardId = requireUuidParam(id, "Board");
    const input = await parseJsonBody(request, updateBoardSchema);
    const detail = await renameBoard(getDb(), user.id, boardId, input.title);
    return jsonOk({ data: detail.board });
  });
}

/** DELETE /api/boards/:id — owner only; removes the document and snapshots. */
export function DELETE(request: Request, context: RouteContext) {
  return route(async () => {
    const user = await requireUser(request);
    const { id } = await context.params;
    await deleteBoard(getDb(), user.id, requireUuidParam(id, "Board"));
    return new NextResponse(null, { status: 204 });
  });
}
