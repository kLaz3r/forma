import { NextResponse } from "next/server";
import { requireUuidParam, route } from "@/lib/server/api";
import { getDb } from "@/lib/server/db";
import { requireRequestBoardAccess } from "@/lib/server/board-access";
import { revokeBoardInviteLink } from "@/features/members/server/invite-links";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string; linkId: string }>;
}

/** DELETE /api/boards/:id/invite-links/:linkId: revoke an invite link. */
export function DELETE(request: Request, context: RouteContext) {
  return route(async () => {
    const { id, linkId } = await context.params;
    const boardId = requireUuidParam(id, "Board");
    const link = requireUuidParam(linkId, "Invite link");
    const db = getDb();
    const { principal } = await requireRequestBoardAccess(request, db, boardId, "owner");
    await revokeBoardInviteLink(db, principal, boardId, link);
    return new NextResponse(null, { status: 204 });
  });
}
