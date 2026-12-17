import { NextResponse } from "next/server";
import { updateMemberRoleSchema } from "@forma/shared";
import {
  jsonOk,
  parseJsonBody,
  requireUuidParam,
  route,
} from "@/lib/server/api";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/guard";
import {
  removeBoardMember,
  updateBoardMemberRole,
} from "@/features/members/server/service";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string; userId: string }>;
}

/** PATCH /api/boards/:id/members/:userId — change a member's role (owners only). */
export function PATCH(request: Request, context: RouteContext) {
  return route(async () => {
    const user = await requireUser(request);
    const { id, userId } = await context.params;
    const boardId = requireUuidParam(id, "Board");
    if (userId.length === 0 || userId.length > 256) {
      const { ApiError } = await import("@/lib/server/api");
      throw new ApiError(404, "NOT_FOUND", "Board member not found.");
    }
    const input = await parseJsonBody(request, updateMemberRoleSchema);
    const member = await updateBoardMemberRole(getDb(), user.id, boardId, userId, input.role);
    return jsonOk({ data: member });
  });
}

/** DELETE /api/boards/:id/members/:userId — remove a member (owners only). */
export function DELETE(request: Request, context: RouteContext) {
  return route(async () => {
    const user = await requireUser(request);
    const { id, userId } = await context.params;
    const boardId = requireUuidParam(id, "Board");
    await removeBoardMember(getDb(), user.id, boardId, userId);
    return new NextResponse(null, { status: 204 });
  });
}
