import { NextResponse } from "next/server";
import { requireUuidParam, route } from "@/lib/server/api";
import { getDb } from "@/lib/server/db";
import { requireRequestBoardAccess } from "@/lib/server/board-access";
import { getBoardPreviewSvg } from "@/features/boards/server/preview";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** GET /api/boards/:id/preview: SVG thumbnail of the persisted board. */
export function GET(request: Request, context: RouteContext) {
  return route(async () => {
    const { id } = await context.params;
    const boardId = requireUuidParam(id, "Board");
    const db = getDb();
    const { principal } = await requireRequestBoardAccess(request, db, boardId, "viewer");
    const svg = await getBoardPreviewSvg(db, principal, boardId);
    return new NextResponse(svg, {
      status: 200,
      headers: {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Cache-Control": "private, max-age=15",
        "X-Content-Type-Options": "nosniff",
      },
    });
  });
}
