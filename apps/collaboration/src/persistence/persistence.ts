import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import * as Y from "yjs";
import { createEmptyDocumentState } from "@forma/collaboration";
import {
  boardDocuments,
  boardSnapshots,
  boards,
  type Database,
} from "@forma/db";

/**
 * Origin used when applying persisted state back onto a live document.
 * Marked as a local transaction that skips store hooks so merging never
 * schedules another persistence pass.
 */
export const PERSISTENCE_ORIGIN = {
  source: "local" as const,
  skipStoreHooks: true,
  context: { reason: "persistence" },
};

export interface PersistenceOptions {
  /** Always create a snapshot when the stored version is a multiple of this. */
  snapshotEveryVersions: number;
  /** Also create a snapshot when the previous one is older than this. */
  snapshotIntervalMs: number;
  /** Maximum number of snapshots kept per board (oldest are pruned). */
  snapshotRetention: number;
}

export const DEFAULT_PERSISTENCE_OPTIONS: PersistenceOptions = {
  snapshotEveryVersions: 25,
  snapshotIntervalMs: 5 * 60_000,
  snapshotRetention: 20,
};

export async function loadBoardDocument(db: Database, boardId: string): Promise<Uint8Array | null> {
  const rows = await db
    .select({ state: boardDocuments.state })
    .from(boardDocuments)
    .where(eq(boardDocuments.boardId, boardId))
    .limit(1);
  return rows[0]?.state ?? null;
}

export interface StoreDocumentResult {
  version: number;
  snapshotCreated: boolean;
}

/**
 * Persists the full encoded state of a live document.
 *
 * Concurrency model:
 *  1. A transaction-scoped advisory lock serialises writers per board across
 *     all collaboration server instances.
 *  2. Before writing, the currently stored state is merged into the live
 *     document (`Y.applyUpdate` is commutative and idempotent, so nothing that
 *     another writer persisted can be lost) and re-encoded.
 *  3. `board_documents.version` is incremented and `boards.updated_at` is
 *     touched in the same transaction.
 *  4. Snapshots are created on a version/interval policy and pruned.
 *
 * Returns null when the board no longer exists (e.g. deleted mid-session).
 */
export async function storeBoardDocument(
  db: Database,
  boardId: string,
  liveDocument: Y.Doc,
  options: PersistenceOptions = DEFAULT_PERSISTENCE_OPTIONS,
): Promise<StoreDocumentResult | null> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${boardId}))`);

    const boardRows = await tx
      .select({ id: boards.id })
      .from(boards)
      .where(eq(boards.id, boardId))
      .limit(1);
    if (boardRows.length === 0) return null;

    const existingRows = await tx
      .select({ state: boardDocuments.state, version: boardDocuments.version })
      .from(boardDocuments)
      .where(eq(boardDocuments.boardId, boardId))
      .limit(1);

    let storedState: Uint8Array;
    let baseVersion: number;
    const existing = existingRows[0];
    if (existing) {
      storedState = existing.state;
      baseVersion = existing.version;
    } else {
      storedState = createEmptyDocumentState();
      baseVersion = 0;
      await tx
        .insert(boardDocuments)
        .values({ boardId, state: Buffer.from(storedState), version: 0 })
        .onConflictDoNothing();
    }

    // Merge any state persisted by another writer into the live document.
    Y.applyUpdate(liveDocument, storedState, PERSISTENCE_ORIGIN);
    const encoded = Y.encodeStateAsUpdate(liveDocument);
    const version = baseVersion + 1;
    const now = new Date();

    await tx
      .update(boardDocuments)
      .set({ state: Buffer.from(encoded), version, updatedAt: now })
      .where(eq(boardDocuments.boardId, boardId));
    await tx.update(boards).set({ updatedAt: now }).where(eq(boards.id, boardId));
    await tx.execute(
      sql`update workspaces set updated_at = ${now} where id = (select workspace_id from boards where id = ${boardId})`,
    );

    const lastSnapshot = (
      await tx
        .select({ createdAt: boardSnapshots.createdAt, version: boardSnapshots.version })
        .from(boardSnapshots)
        .where(eq(boardSnapshots.boardId, boardId))
        .orderBy(desc(boardSnapshots.createdAt))
        .limit(1)
    )[0];
    const dueByVersion = version % Math.max(1, options.snapshotEveryVersions) === 0;
    const dueByTime =
      !lastSnapshot || now.getTime() - lastSnapshot.createdAt.getTime() >= options.snapshotIntervalMs;
    let snapshotCreated = false;
    if (dueByVersion || dueByTime) {
      await tx.insert(boardSnapshots).values({
        boardId,
        state: Buffer.from(encoded),
        version,
        createdAt: now,
      });
      snapshotCreated = true;
      const keep = Math.max(1, options.snapshotRetention);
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

    return { version, snapshotCreated };
  });
}

/** Lists snapshot metadata for a board, newest first. */
export async function listBoardSnapshots(db: Database, boardId: string) {
  return db
    .select({
      id: boardSnapshots.id,
      version: boardSnapshots.version,
      createdAt: boardSnapshots.createdAt,
    })
    .from(boardSnapshots)
    .where(eq(boardSnapshots.boardId, boardId))
    .orderBy(desc(boardSnapshots.createdAt), asc(boardSnapshots.id));
}
