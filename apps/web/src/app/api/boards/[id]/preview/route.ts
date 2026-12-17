import { NextResponse } from "next/server";
import { requireUuidParam, route } from "@/lib/server/api";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/guard";
import { getBoardPreviewSvg } from "@/features/boards/server/preview";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** GET /api/boards/:id/preview: SVG thumbnail of the persisted board. */
export function GET(request: Request, context: RouteContext) {
  return route(async () => {
    const user = await requireUser(request);
    const { id } = await context.params;
    const boardId = requireUuidParam(id, "Board");
    const svg = await getBoardPreviewSvg(getDb(), user.id, boardId);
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
