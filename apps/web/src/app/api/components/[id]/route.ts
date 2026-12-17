import { updateComponentSchema } from "@forma/shared";
import { jsonOk, parseJsonBody, requireUuidParam, route } from "@/lib/server/api";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/guard";
import {
  deleteComponent,
  updateComponent,
} from "@/features/components/server/service";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** PATCH /api/components/:id: rename or update the description of a component. */
export function PATCH(request: Request, context: RouteContext) {
  return route(async () => {
    const user = await requireUser(request);
    const { id } = await context.params;
    const componentId = requireUuidParam(id, "Component");
    const input = await parseJsonBody(request, updateComponentSchema);
    const component = await updateComponent(getDb(), user.id, componentId, input);
    return jsonOk({ data: component });
  });
}

/** DELETE /api/components/:id: remove a component from the user's library. */
export function DELETE(request: Request, context: RouteContext) {
  return route(async () => {
    const user = await requireUser(request);
    const { id } = await context.params;
    const componentId = requireUuidParam(id, "Component");
    await deleteComponent(getDb(), user.id, componentId);
    return jsonOk({ data: { id: componentId } });
  });
}
