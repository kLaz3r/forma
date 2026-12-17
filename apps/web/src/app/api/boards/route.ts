import {
  createBoardSchema,
  listBoardsQuerySchema,
} from "@forma/shared";
import { jsonOk, parseJsonBody, parseQuery, route } from "@/lib/server/api";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/guard";
import { createBoard, listBoards } from "@/features/boards/server/service";

export const runtime = "nodejs";

/**
 * GET /api/boards?workspaceId=&page=&limit= lists accessible boards, newest
 * activity first, paginated.
 */
export function GET(request: Request) {
  return route(async () => {
    const user = await requireUser(request);
    const url = new URL(request.url);
    const query = parseQuery(url, listBoardsQuerySchema);
    const page = await listBoards(getDb(), user.id, query);
    return jsonOk(page);
  });
}

/** POST /api/boards: create a board in a workspace the user belongs to. */
export function POST(request: Request) {
  return route(async () => {
    const user = await requireUser(request);
    const input = await parseJsonBody(request, createBoardSchema);
    const detail = await createBoard(getDb(), user.id, input);
    return jsonOk({ data: detail.board }, 201);
  });
}
