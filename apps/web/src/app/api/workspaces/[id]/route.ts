import { NextResponse } from "next/server";
import { updateWorkspaceSchema } from "@forma/shared";
import {
  jsonOk,
  parseJsonBody,
  requireUuidParam,
  route,
} from "@/lib/server/api";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/guard";
import {
  deleteWorkspace,
  getWorkspaceForUser,
  renameWorkspace,
} from "@/features/workspaces/server/service";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** GET /api/workspaces/:id */
export function GET(request: Request, context: RouteContext) {
  return route(async () => {
    const user = await requireUser(request);
    const { id } = await context.params;
    const workspace = await getWorkspaceForUser(getDb(), user.id, requireUuidParam(id, "Workspace"));
    return jsonOk({ data: workspace });
  });
}

/** PATCH /api/workspaces/:id — rename (owner only). */
export function PATCH(request: Request, context: RouteContext) {
  return route(async () => {
    const user = await requireUser(request);
    const { id } = await context.params;
    const workspaceId = requireUuidParam(id, "Workspace");
    const input = await parseJsonBody(request, updateWorkspaceSchema);
    const workspace = await renameWorkspace(getDb(), user.id, workspaceId, input.name);
    return jsonOk({ data: workspace });
  });
}

/**
 * DELETE /api/workspaces/:id — owner only. Deletion cascades to all boards,
 * their memberships, documents and snapshots.
 */
export function DELETE(request: Request, context: RouteContext) {
  return route(async () => {
    const user = await requireUser(request);
    const { id } = await context.params;
    await deleteWorkspace(getDb(), user.id, requireUuidParam(id, "Workspace"));
    return new NextResponse(null, { status: 204 });
  });
}
