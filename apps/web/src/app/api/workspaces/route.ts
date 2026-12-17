import { createWorkspaceSchema } from "@forma/shared";
import { jsonOk, parseJsonBody, route } from "@/lib/server/api";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/guard";
import {
  createWorkspace,
  listWorkspaces,
} from "@/features/workspaces/server/service";

export const runtime = "nodejs";

/** GET /api/workspaces — workspaces the signed-in user can access. */
export function GET(request: Request) {
  return route(async () => {
    const user = await requireUser(request);
    const workspaces = await listWorkspaces(getDb(), user.id);
    return jsonOk({ data: workspaces });
  });
}

/** POST /api/workspaces — create a workspace owned by the signed-in user. */
export function POST(request: Request) {
  return route(async () => {
    const user = await requireUser(request);
    const input = await parseJsonBody(request, createWorkspaceSchema);
    const workspace = await createWorkspace(getDb(), user.id, input.name);
    return jsonOk({ data: workspace }, 201);
  });
}
