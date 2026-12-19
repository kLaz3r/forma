import type * as Y from "yjs";
import {
  getCommentsMap,
  getElementsMap,
  isYMap,
  readElementFromYMap,
} from "@forma/canvas-core";
import { LIMITS } from "@forma/shared";
import { PERSISTENCE_ORIGIN } from "../persistence/persistence";

export interface DocumentLimitOptions {
  maxElements?: number;
  maxComments?: number;
}

export interface DocumentLimitReport {
  invalidElements: number;
  overLimitElements: number;
  overLimitComments: number;
}

/**
 * Enforces server-side content bounds on a live Yjs board document before it
 * is persisted:
 *  - elements whose schema validation fails are removed;
 *  - extra elements beyond `maxElements` (highest z-order first) are removed;
 *  - comment threads beyond `maxComments` (newest first) are removed.
 *
 * The removals are applied as deterministic CRDT map deletes under the
 * persistence origin, so they do not schedule another store pass. Returns the
 * number of removed entries so callers can log/metric them.
 */
export function enforceDocumentLimits(
  doc: Y.Doc,
  options: DocumentLimitOptions = {},
): DocumentLimitReport {
  const maxElements = Math.max(1, options.maxElements ?? LIMITS.maxElementsPerBoard);
  const maxComments = Math.max(1, options.maxComments ?? LIMITS.maxCommentsPerBoard);
  const report: DocumentLimitReport = {
    invalidElements: 0,
    overLimitElements: 0,
    overLimitComments: 0,
  };

  const elementsMap = getElementsMap(doc);
  const rawEntries: string[] = [];
  const valid: Array<{ id: string; z: string }> = [];

  elementsMap.forEach((value, key) => {
    rawEntries.push(key);
    if (!isYMap(value)) {
      report.invalidElements += 1;
      return;
    }
    const element = readElementFromYMap(key, value);
    if (!element) {
      report.invalidElements += 1;
      return;
    }
    valid.push({ id: key, z: element.z });
  });

  const invalidIds = new Set<string>();
  elementsMap.forEach((value, key) => {
    if (!isYMap(value) || !readElementFromYMap(key, value)) invalidIds.add(key);
  });

  valid.sort((a, b) => (a.z < b.z ? -1 : a.z > b.z ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const excess = valid.slice(maxElements).map((entry) => entry.id);
  report.overLimitElements = excess.length;

  const commentsMap = getCommentsMap(doc);
  const commentEntries: Array<{ id: string; createdAt: number }> = [];
  const invalidComments: string[] = [];
  commentsMap.forEach((value, key) => {
    if (!isYMap(value)) {
      invalidComments.push(key);
      return;
    }
    let createdAt = 0;
    try {
      const raw = value.toJSON() as { createdAt?: unknown };
      if (typeof raw.createdAt === "number" && Number.isFinite(raw.createdAt)) {
        createdAt = raw.createdAt;
      } else {
        invalidComments.push(key);
        return;
      }
    } catch {
      invalidComments.push(key);
      return;
    }
    commentEntries.push({ id: key, createdAt });
  });
  commentEntries.sort((a, b) => a.createdAt - b.createdAt);
  const excessComments = commentEntries.slice(maxComments).map((entry) => entry.id);
  report.overLimitComments = excessComments.length;

  const hasChanges =
    invalidIds.size > 0 ||
    excess.length > 0 ||
    invalidComments.length > 0 ||
    excessComments.length > 0;
  if (!hasChanges) return report;

  doc.transact(() => {
    for (const id of rawEntries) {
      if (invalidIds.has(id)) elementsMap.delete(id);
    }
    for (const id of excess) elementsMap.delete(id);
    for (const id of invalidComments) commentsMap.delete(id);
    for (const id of excessComments) commentsMap.delete(id);
  }, PERSISTENCE_ORIGIN);

  return report;
}
