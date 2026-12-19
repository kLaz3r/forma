import { paginationQuerySchema } from "@forma/shared";
import { jsonOk, parseQuery, requireUuidParam, route } from "@/lib/server/api";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/guard";
import { listWorkspaceActivity } from "@/features/activity/server/service";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** GET /api/workspaces/:id/activity: paginated workspace audit log (owner only). */
export function GET(request: Request, context: RouteContext) {
  return route(async () => {
    const user = await requireUser(request);
    const { id } = await context.params;
    const workspaceId = requireUuidParam(id, "Workspace");
    const query = parseQuery(new URL(request.url), paginationQuerySchema);
    const page = await listWorkspaceActivity(getDb(), user.id, workspaceId, {
      page: query.page,
      limit: Math.min(query.limit, 50),
    });
    return jsonOk(page);
  });
}
