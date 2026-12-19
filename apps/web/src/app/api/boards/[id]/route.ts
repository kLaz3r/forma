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
import { requireRequestBoardAccess } from "@/lib/server/board-access";
import {
  deleteBoard,
  getBoardDetail,
  renameBoard,
} from "@/features/boards/server/service";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** GET /api/boards/:id: board metadata for an authorised member or guest. */
export function GET(request: Request, context: RouteContext) {
  return route(async () => {
    const { id } = await context.params;
    const boardId = requireUuidParam(id, "Board");
    const db = getDb();
    const { principal } = await requireRequestBoardAccess(request, db, boardId, "viewer");
    const detail = await getBoardDetail(db, principal, boardId);
    return jsonOk({ data: detail.board });
  });
}

/** PATCH /api/boards/:id: rename (editors, owners and guest editors). */
export function PATCH(request: Request, context: RouteContext) {
  return route(async () => {
    const { id } = await context.params;
    const boardId = requireUuidParam(id, "Board");
    const db = getDb();
    const { principal } = await requireRequestBoardAccess(request, db, boardId, "editor");
    const input = await parseJsonBody(request, updateBoardSchema);
    const detail = await renameBoard(db, principal, boardId, input.title);
    return jsonOk({ data: detail.board });
  });
}

/** DELETE /api/boards/:id: owner only; removes the document and snapshots. */
export function DELETE(request: Request, context: RouteContext) {
  return route(async () => {
    const user = await requireUser(request);
    const { id } = await context.params;
    await deleteBoard(getDb(), user.id, requireUuidParam(id, "Board"));
    return new NextResponse(null, { status: 204 });
  });
}
