import { NextResponse } from "next/server";
import { requireUuidParam, route } from "@/lib/server/api";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/guard";
import { setBoardFavorite } from "@/features/boards/server/service";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** POST /api/boards/:id/favorite: star the board for the current user. */
export function POST(request: Request, context: RouteContext) {
  return route(async () => {
    const user = await requireUser(request);
    const { id } = await context.params;
    const boardId = requireUuidParam(id, "Board");
    await setBoardFavorite(getDb(), user.id, boardId, true);
    return jsonNoContent();
  });
}

/** DELETE /api/boards/:id/favorite: remove the star. */
export function DELETE(request: Request, context: RouteContext) {
  return route(async () => {
    const user = await requireUser(request);
    const { id } = await context.params;
    const boardId = requireUuidParam(id, "Board");
    await setBoardFavorite(getDb(), user.id, boardId, false);
    return jsonNoContent();
  });
}

function jsonNoContent(): NextResponse {
  return new NextResponse(null, { status: 204 });
}
