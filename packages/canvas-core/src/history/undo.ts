import * as Y from "yjs";
import { getElementsMap } from "../engine/commands";
import { LOCAL_ORIGIN } from "../engine/origin";

export { LOCAL_ORIGIN };

export interface LocalHistoryOptions {
  /** Consecutive local edits within this window are merged into one undo step. */
  captureTimeout?: number;
  /** Transaction origins to track. Defaults to only the local editing origin. */
  trackedOrigins?: readonly unknown[];
}

export interface LocalHistory {
  /** The underlying Yjs undo manager (exposed for advanced integration/tests). */
  readonly undoManager: Y.UndoManager;
  /** Undoes the most recent local edit that is still in effect. */
  undo(): boolean;
  redo(): boolean;
  canUndo(): boolean;
  canRedo(): boolean;
  /** Prevents the next local transaction from merging into the previous step. */
  stopCapturing(): void;
  clear(): void;
  destroy(): void;
}

/* --------------------------------------------------------------------------
 * Superseded-change handling
 *
 * Yjs' UndoManager never overwrites a map key that a collaborator changed
 * after us (good), but when a whole undo step has been superseded that way it
 * silently continues to the *previous* step. Pressing undo once after a
 * collaborator moved the element you just moved could therefore undo your
 * earlier creation and delete the element for everyone.
 *
 * To avoid that, `undo()` first discards leading undo steps that can no longer
 * take effect. The user then has to press undo again, deliberately, to reach
 * their earlier action.
 * ------------------------------------------------------------------------ */

interface RawId {
  client: number;
  clock: number;
}

interface RawItem {
  id: RawId;
  length: number;
  deleted: boolean;
  parentSub: string | null;
  right: RawItem | null;
  redone: RawId | null;
}

interface RawRange {
  clock: number;
  len: number;
}

interface RawDeleteSet {
  clients: Map<number, RawRange[]>;
}

interface RawStackItem {
  insertions: RawDeleteSet;
  deletions: RawDeleteSet;
}

interface RawStore {
  clients: Map<number, RawItem[]>;
}

interface RawUndoManager {
  undoStack: RawStackItem[];
  redoStack: RawStackItem[];
}

function storeOf(doc: Y.Doc): RawStore {
  return (doc as unknown as { store: RawStore }).store;
}

function rawOf(undoManager: Y.UndoManager): RawUndoManager {
  return undoManager as unknown as RawUndoManager;
}

/** Yields every item overlapping the given ranges. */
function forEachItemInRanges(
  store: RawStore,
  deleteSet: RawDeleteSet,
  callback: (item: RawItem) => boolean | void,
): void {
  for (const [clientId, ranges] of deleteSet.clients) {
    const items = store.clients.get(clientId);
    if (!items) continue;
    for (const range of ranges) {
      const start = range.clock;
      const end = range.clock + range.len;
      for (const item of items) {
        const itemStart = item.id.clock;
        const itemEnd = itemStart + item.length;
        if (itemEnd <= start) continue;
        if (itemStart >= end) break;
        if (callback(item) === true) return;
      }
    }
  }
}

function findItem(store: RawStore, client: number, clock: number): RawItem | null {
  const items = store.clients.get(client);
  if (!items) return null;
  for (const item of items) {
    if (clock >= item.id.clock && clock < item.id.clock + item.length) return item;
  }
  return null;
}

/**
 * Follows the `redone` chain of an item. When an earlier undo restored a
 * value by creating a clone, the original item points at that clone.
 */
function followRedone(store: RawStore, item: RawItem): RawItem {
  let current = item;
  const seen = new Set<string>();
  while (current.redone) {
    const key = `${current.redone.client}:${current.redone.clock}`;
    if (seen.has(key)) break;
    seen.add(key);
    const next = findItem(store, current.redone.client, current.redone.clock);
    if (!next) break;
    current = next;
  }
  return current;
}

/**
 * True when undoing this stack entry can still change the document: either
 * one of its insertions is alive (directly or through a redone clone), or one
 * of the deleted items it would restore is still the newest value for its
 * map key.
 */
function stackItemHasEffect(doc: Y.Doc, stackItem: RawStackItem): boolean {
  const store = storeOf(doc);
  let hasLiveInsertion = false;
  forEachItemInRanges(store, stackItem.insertions, (item) => {
    const current = followRedone(store, item);
    if (!current.deleted) {
      hasLiveInsertion = true;
      return true;
    }
    return false;
  });
  if (hasLiveInsertion) return true;

  let hasRedoableDeletion = false;
  forEachItemInRanges(store, stackItem.deletions, (item) => {
    if (!item.deleted) return false;
    // Map entries can only be restored when no newer value for the key exists.
    // Sequence items (parentSub === null) are always restorable.
    if (item.parentSub === null || item.right === null) {
      hasRedoableDeletion = true;
      return true;
    }
    return false;
  });
  return hasRedoableDeletion;
}

/**
 * Creates an undo manager scoped to the shared elements map that tracks only
 * local editing transactions. Remote updates (collaborators, persistence) use
 * different origins and are never reverted by this user's undo/redo.
 */
export function createLocalHistory(doc: Y.Doc, options: LocalHistoryOptions = {}): LocalHistory {
  const trackedOrigins = new Set<unknown>(
    options.trackedOrigins ? [...options.trackedOrigins] : [LOCAL_ORIGIN],
  );
  const undoManager = new Y.UndoManager(getElementsMap(doc), {
    captureTimeout: options.captureTimeout ?? 600,
    trackedOrigins,
  });
  const raw = rawOf(undoManager);

  return {
    undoManager,
    undo(): boolean {
      const stack = raw.undoStack;
      const top = stack[stack.length - 1];
      if (!top) return false;
      if (!stackItemHasEffect(doc, top)) {
        // Consume the superseded step as a no-op so this key press cannot
        // cascade into an earlier (possibly destructive) action. The next
        // press will undo that earlier step deliberately.
        stack.pop();
        return false;
      }
      return undoManager.undo() !== null;
    },
    redo(): boolean {
      return undoManager.redo() !== null;
    },
    canUndo(): boolean {
      return undoManager.canUndo();
    },
    canRedo(): boolean {
      return undoManager.canRedo();
    },
    stopCapturing(): void {
      undoManager.stopCapturing();
    },
    clear(): void {
      undoManager.clear();
    },
    destroy(): void {
      undoManager.destroy();
    },
  };
}
