import { saveComponentSchema } from "@forma/shared";
import { jsonOk, parseJsonBody, route } from "@/lib/server/api";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/guard";
import { createComponent, listComponents } from "@/features/components/server/service";

export const runtime = "nodejs";

/** GET /api/components: list the signed-in user's reusable components. */
export function GET(request: Request) {
  return route(async () => {
    const user = await requireUser(request);
    const data = await listComponents(getDb(), user.id);
    return jsonOk({ data });
  });
}

/** POST /api/components: save selected elements as a reusable component. */
export function POST(request: Request) {
  return route(async () => {
    const user = await requireUser(request);
    const input = await parseJsonBody(request, saveComponentSchema);
    const component = await createComponent(getDb(), user.id, input);
    return jsonOk({ data: component }, 201);
  });
}
