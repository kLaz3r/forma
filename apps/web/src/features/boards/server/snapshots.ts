import { and, desc, eq, inArray, sql } from "drizzle-orm";
import * as Y from "yjs";
import { materializeElements, type CanvasElement } from "@forma/canvas-core";
import { applyDocumentState } from "@forma/collaboration";
import { boardDocuments, boardSnapshots, type Database } from "@forma/db";
import { LIMITS, type BoardSnapshotDto } from "@forma/shared";
import { ApiError } from "@/lib/server/api";
import { requireBoardAccessForActor, type BoardActor } from "@/lib/server/board-access";
import { toIso } from "@/lib/server/dates";
import { recordActivity } from "@/features/activity/server/service";

interface SnapshotRow {
  id: string;
  version: number;
  createdAt: Date;
}

function toDto(row: SnapshotRow): BoardSnapshotDto {
  return { id: row.id, version: row.version, createdAt: toIso(row.createdAt) };
}

/** Decodes a stored snapshot state into validated canvas elements. */
function decodeSnapshotElements(state: Uint8Array): CanvasElement[] {
  let doc: Y.Doc | null = null;
  try {
    doc = new Y.Doc();
    applyDocumentState(doc, state, null);
    return materializeElements(doc);
  } catch {
    throw new ApiError(422, "VALIDATION_ERROR", "This snapshot could not be read.");
  } finally {
    doc?.destroy();
  }
}

/** Lists snapshot metadata for a board, newest first (any board member). */
export async function listBoardSnapshots(
  db: Database,
  actor: BoardActor,
  boardId: string,
): Promise<BoardSnapshotDto[]> {
  await requireBoardAccessForActor(db, actor, boardId, "viewer");
  const rows = await db
    .select({
      id: boardSnapshots.id,
      version: boardSnapshots.version,
      createdAt: boardSnapshots.createdAt,
    })
    .from(boardSnapshots)
    .where(eq(boardSnapshots.boardId, boardId))
    .orderBy(desc(boardSnapshots.createdAt), desc(boardSnapshots.id));
  return rows.map(toDto);
}

export interface BoardSnapshotDetail {
  snapshot: BoardSnapshotDto;
  elements: CanvasElement[];
}

async function findSnapshot(
  db: Database,
  boardId: string,
  snapshotId: string,
): Promise<SnapshotRow & { state: Uint8Array }> {
  const rows = await db
    .select({
      id: boardSnapshots.id,
      version: boardSnapshots.version,
      createdAt: boardSnapshots.createdAt,
      state: boardSnapshots.state,
    })
    .from(boardSnapshots)
    .where(and(eq(boardSnapshots.boardId, boardId), eq(boardSnapshots.id, snapshotId)))
    .limit(1);
  const row = rows[0];
  if (!row) throw new ApiError(404, "NOT_FOUND", "Snapshot not found.");
  return row;
}

/** Returns a snapshot's metadata and decoded elements (any board member). */
export async function getBoardSnapshot(
  db: Database,
  actor: BoardActor,
  boardId: string,
  snapshotId: string,
): Promise<BoardSnapshotDetail> {
  await requireBoardAccessForActor(db, actor, boardId, "viewer");
  const row = await findSnapshot(db, boardId, snapshotId);
  return {
    snapshot: toDto(row),
    elements: decodeSnapshotElements(row.state),
  };
}

/**
 * Prepares a snapshot restore (editors and owners). The restore itself is
 * applied on the client as one CRDT transaction on the live document, so it
 * syncs to every collaborator and persists like any other edit. Before
 * returning the snapshot's elements, the currently persisted state is saved as
 * a safety snapshot (bounded by the normal retention limit).
 */
export async function restoreBoardSnapshot(
  db: Database,
  actor: BoardActor,
  boardId: string,
  snapshotId: string,
): Promise<BoardSnapshotDetail> {
  const access = await requireBoardAccessForActor(db, actor, boardId, "editor");
  const snapshot = await findSnapshot(db, boardId, snapshotId);
  const elements = decodeSnapshotElements(snapshot.state);

  await db.transaction(async (tx) => {
    // Serialise against collaboration-server persistence writes so the safety
    // snapshot captures a complete persisted state rather than racing a save.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${boardId}))`);
    const currentRows = await tx
      .select({ state: boardDocuments.state, version: boardDocuments.version })
      .from(boardDocuments)
      .where(eq(boardDocuments.boardId, boardId))
      .limit(1);
    const current = currentRows[0];
    if (
      current &&
      Buffer.compare(Buffer.from(current.state), Buffer.from(snapshot.state)) !== 0
    ) {
      await tx.insert(boardSnapshots).values({
        boardId,
        state: Buffer.from(current.state),
        version: current.version,
        createdAt: new Date(),
      });
      const keep = Math.max(1, LIMITS.snapshotRetention);
      const stale = await tx
        .select({ id: boardSnapshots.id })
        .from(boardSnapshots)
        .where(eq(boardSnapshots.boardId, boardId))
        .orderBy(desc(boardSnapshots.createdAt), desc(boardSnapshots.id))
        .offset(keep);
      if (stale.length > 0) {
        await tx
          .delete(boardSnapshots)
          .where(
            and(
              eq(boardSnapshots.boardId, boardId),
              inArray(
                boardSnapshots.id,
                stale.map((row) => row.id),
              ),
            ),
          );
      }
    }
  });

  const principal =
    typeof actor === "string" ? { kind: "user" as const, userId: actor } : actor;
  await recordActivity(db, {
    workspaceId: access.workspaceId,
    boardId,
    actorId: principal.kind === "user" ? principal.userId : null,
    actorName: principal.kind === "guest" ? principal.name : null,
    action: "board.snapshot_restored",
    targetType: "snapshot",
    targetId: snapshot.id,
    targetLabel: `version ${snapshot.version}`,
  });
  return { snapshot: toDto(snapshot), elements };
}
