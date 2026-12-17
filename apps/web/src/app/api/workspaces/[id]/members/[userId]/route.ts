import { NextResponse } from "next/server";
import { requireUuidParam, route } from "@/lib/server/api";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/guard";
import { removeWorkspaceMember } from "@/features/members/server/workspace-service";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string; userId: string }>;
}

/** DELETE /api/workspaces/:id/members/:userId — remove a member (owner only). */
export function DELETE(request: Request, context: RouteContext) {
  return route(async () => {
    const user = await requireUser(request);
    const { id, userId } = await context.params;
    const workspaceId = requireUuidParam(id, "Workspace");
    await removeWorkspaceMember(getDb(), user.id, workspaceId, userId);
    return new NextResponse(null, { status: 204 });
  });
}
