import { eq } from "drizzle-orm";
import * as Y from "yjs";
import { materializeElements, serializeSvg } from "@forma/canvas-core";
import { applyDocumentState } from "@forma/collaboration";
import { boardDocuments, type Database } from "@forma/db";
import { requireBoardAccessForActor, type BoardActor } from "@/lib/server/board-access";

/**
 * Renders the persisted board document as a compact SVG thumbnail for the
 * dashboard. Requires board viewer access; hidden elements are omitted by the
 * serializer.
 */
export async function getBoardPreviewSvg(
  db: Database,
  actor: BoardActor,
  boardId: string,
): Promise<string> {
  await requireBoardAccessForActor(db, actor, boardId, "viewer");
  const rows = await db
    .select({ state: boardDocuments.state })
    .from(boardDocuments)
    .where(eq(boardDocuments.boardId, boardId))
    .limit(1);
  const state = rows[0]?.state;
  if (!state || state.length === 0) {
    return serializeSvg([], { padding: 24, background: "#FFFFFF" });
  }
  const doc = new Y.Doc();
  try {
    applyDocumentState(doc, state, null);
    return serializeSvg(materializeElements(doc), { padding: 24, background: "#FFFFFF" });
  } catch {
    return serializeSvg([], { padding: 24, background: "#FFFFFF" });
  } finally {
    doc.destroy();
  }
}
