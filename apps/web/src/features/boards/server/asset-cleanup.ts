import { and, eq, inArray, lt } from "drizzle-orm";
import * as Y from "yjs";
import {
  assets,
  boardDocuments,
  type Database,
} from "@forma/db";
import { materializeElements } from "@forma/canvas-core";
import { deleteStoredAssets } from "../../../lib/server/asset-storage";

export interface CleanupAssetsOptions {
  /** Only delete unreferenced assets older than this many hours. Default 24. */
  graceHours?: number;
  /** Report what would be deleted without touching storage or the database. */
  dryRun?: boolean;
  /** Restrict cleanup to one board. */
  boardId?: string;
}

export interface CleanupAssetsResult {
  scanned: number;
  referenced: number;
  deleted: number;
  freedBytes: number;
  candidates: Array<{ id: string; boardId: string; pathname: string; sizeBytes: number }>;
}

/** Extracts every `assetId` referenced by image elements in a persisted board document. */
export function referencedAssetIdsFromState(state: Uint8Array): Set<string> {
  if (state.byteLength === 0) return new Set();
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, state);
    const ids = new Set<string>();
    for (const element of materializeElements(doc)) {
      if (element.type === "image" && element.assetId) ids.add(element.assetId);
    }
    return ids;
  } catch {
    // An unreadable document must not cause its assets to be deleted.
    return new Set(["*"]);
  } finally {
    doc.destroy();
  }
}

/**
 * Finds asset rows that are no longer referenced by their board's persisted
 * Yjs document (e.g. after deleting image elements) and removes them from
 * storage and the database. Assets younger than the grace period are kept so
 * in-flight uploads/finalizes are not deleted.
 */
export async function cleanupOrphanedAssets(
  db: Database,
  options: CleanupAssetsOptions = {},
): Promise<CleanupAssetsResult> {
  const graceHours = Math.max(0, options.graceHours ?? 24);
  const cutoff = new Date(Date.now() - graceHours * 60 * 60 * 1000);

  const docRows = await db
    .select({ boardId: boardDocuments.boardId, state: boardDocuments.state })
    .from(boardDocuments)
    .where(options.boardId ? eq(boardDocuments.boardId, options.boardId) : undefined);
  const references = new Map<string, Set<string>>();
  for (const row of docRows) {
    references.set(row.boardId, referencedAssetIdsFromState(new Uint8Array(row.state)));
  }

  const assetFilters = [lt(assets.createdAt, cutoff)];
  if (options.boardId) assetFilters.push(eq(assets.boardId, options.boardId));
  const rows = await db
    .select({
      id: assets.id,
      boardId: assets.boardId,
      pathname: assets.pathname,
      sizeBytes: assets.sizeBytes,
      createdAt: assets.createdAt,
    })
    .from(assets)
    .where(and(...assetFilters));

  let referenced = 0;
  const candidates: CleanupAssetsResult["candidates"] = [];
  for (const row of rows) {
    const boardRefs = references.get(row.boardId);
    if (boardRefs && (boardRefs.has("*") || boardRefs.has(row.id))) {
      referenced += 1;
      continue;
    }
    candidates.push({
      id: row.id,
      boardId: row.boardId,
      pathname: row.pathname,
      sizeBytes: row.sizeBytes,
    });
  }

  const result: CleanupAssetsResult = {
    scanned: rows.length,
    referenced,
    deleted: 0,
    freedBytes: 0,
    candidates,
  };
  if (options.dryRun || candidates.length === 0) return result;

  const ids = candidates.map((candidate) => candidate.id);
  await db.delete(assets).where(inArray(assets.id, ids));
  await deleteStoredAssets(candidates.map((candidate) => candidate.pathname));
  result.deleted = candidates.length;
  result.freedBytes = candidates.reduce((total, candidate) => total + candidate.sizeBytes, 0);
  return result;
}
