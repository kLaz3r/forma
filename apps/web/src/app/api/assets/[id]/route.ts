import { NextResponse } from "next/server";
import { requireUuidParam, route, ApiError } from "@/lib/server/api";
import { getDb } from "@/lib/server/db";
import { getSessionUser } from "@/lib/server/auth";
import { getGuestSessionsFromRequest } from "@/lib/server/guest";
import {
  loadAssetForActor,
  loadAssetForGuestSessions,
} from "@/features/boards/server/assets";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** GET /api/assets/:id: authenticated image content for board members or guests. */
export function GET(request: Request, context: RouteContext) {
  return route(async () => {
    const { id } = await context.params;
    const assetId = requireUuidParam(id, "Asset");
    const db = getDb();
    const user = await getSessionUser(request.headers);
    let loaded;
    if (user) {
      loaded = await loadAssetForActor(db, user.id, assetId);
    } else {
      const sessions = await getGuestSessionsFromRequest(request);
      if (sessions.length === 0) {
        throw new ApiError(
          401,
          "UNAUTHORIZED",
          "You must be signed in or join with a guest link to do that.",
        );
      }
      loaded = await loadAssetForGuestSessions(db, sessions, assetId);
    }
    const { asset, bytes } = loaded;
    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "Content-Type": asset.mimeType,
        "Content-Length": String(bytes.byteLength),
        "Cache-Control": "private, max-age=3600",
        "Content-Disposition": "inline",
        "X-Content-Type-Options": "nosniff",
      },
    });
  });
}
