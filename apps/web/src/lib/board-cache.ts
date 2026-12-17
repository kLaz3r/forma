import * as Y from "yjs";

const DB_NAME = "forma-board-cache";
const STORE_NAME = "boards";
const META_STORE = "meta";
const DB_VERSION = 2;
/** Upper bounds for the local offline cache; least-recently-written boards are evicted. */
const MAX_CACHED_BOARDS = 50;
const MAX_CACHE_BYTES = 20 * 1024 * 1024;

/**
 * Origin used when applying a cached copy from IndexedDB onto the live Yjs
 * document. It is deliberately not the local editing origin, so cached state
 * is not recorded as a new undo step.
 */
export const BOARD_CACHE_ORIGIN: symbol = Symbol.for("forma.board-cache-origin");

export interface BoardCacheBackend {
  get(key: string): Promise<Uint8Array | null>;
  set(key: string, value: Uint8Array): Promise<void>;
  delete(key: string): Promise<void>;
  clear(): Promise<void>;
}

/** Cache keys are scoped per user so accounts on a shared device never mix. */
export function boardCacheKey(userId: string, boardId: string): string {
  return `${userId}:${boardId}`;
}

function asBytes(value: unknown): Uint8Array | null {
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) {
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }
  return null;
}

let databasePromise: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is not available in this environment"));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
      if (!db.objectStoreNames.contains(META_STORE)) db.createObjectStore(META_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open board cache"));
  });
}

function getDatabase(): Promise<IDBDatabase> {
  if (!databasePromise) {
    databasePromise = openDatabase().catch((error: unknown) => {
      databasePromise = null;
      throw error;
    });
  }
  return databasePromise;
}

async function idbGet(key: string): Promise<Uint8Array | null> {
  const db = await getDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, "readonly");
    const request = transaction.objectStore(STORE_NAME).get(key);
    request.onsuccess = () => resolve(asBytes(request.result));
    request.onerror = () => reject(request.error ?? new Error("Could not read cached board"));
  });
}

async function idbSet(key: string, value: Uint8Array): Promise<void> {
  const db = await getDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction([STORE_NAME, META_STORE], "readwrite");
    // Store a standalone copy so later document mutations cannot affect it.
    transaction.objectStore(STORE_NAME).put(value.slice(), key);
    transaction.objectStore(META_STORE).put({ updatedAt: Date.now(), size: value.byteLength }, key);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () =>
      reject(transaction.error ?? new Error("Could not write cached board"));
    transaction.onabort = () =>
      reject(transaction.error ?? new Error("Could not write cached board"));
  });
  try {
    await idbPrune();
  } catch {
    // Eviction is best-effort; the write already succeeded.
  }
}

interface CacheMeta {
  updatedAt: number;
  size: number;
}

async function idbPrune(): Promise<void> {
  const db = await getDatabase();
  const entries = await new Promise<Array<{ key: IDBValidKey; meta: CacheMeta }>>(
    (resolve, reject) => {
      const transaction = db.transaction(META_STORE, "readonly");
      const store = transaction.objectStore(META_STORE);
      const keysRequest = store.getAllKeys();
      const valuesRequest = store.getAll();
      let keys: IDBValidKey[] | null = null;
      let values: unknown[] | null = null;
      const finish = () => {
        if (!keys || !values) return;
        const result: Array<{ key: IDBValidKey; meta: CacheMeta }> = [];
        for (let index = 0; index < keys.length; index += 1) {
          const raw = values[index] as Partial<CacheMeta> | undefined;
          result.push({
            key: keys[index] as IDBValidKey,
            meta: {
              updatedAt: typeof raw?.updatedAt === "number" ? raw.updatedAt : 0,
              size: typeof raw?.size === "number" ? raw.size : 0,
            },
          });
        }
        resolve(result);
      };
      keysRequest.onsuccess = () => {
        keys = keysRequest.result;
        finish();
      };
      valuesRequest.onsuccess = () => {
        values = valuesRequest.result;
        finish();
      };
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not read cache metadata"));
    },
  );
  entries.sort((a, b) => b.meta.updatedAt - a.meta.updatedAt);
  let totalBytes = 0;
  const stale: IDBValidKey[] = [];
  entries.forEach((entry, index) => {
    totalBytes += entry.meta.size;
    if (index >= MAX_CACHED_BOARDS || totalBytes > MAX_CACHE_BYTES) stale.push(entry.key);
  });
  if (stale.length === 0) return;
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction([STORE_NAME, META_STORE], "readwrite");
    const boardsStore = transaction.objectStore(STORE_NAME);
    const metaStore = transaction.objectStore(META_STORE);
    for (const key of stale) {
      boardsStore.delete(key);
      metaStore.delete(key);
    }
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Could not prune board cache"));
    transaction.onabort = () => reject(transaction.error ?? new Error("Could not prune board cache"));
  });
}

async function idbDelete(key: string): Promise<void> {
  const db = await getDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction([STORE_NAME, META_STORE], "readwrite");
    transaction.objectStore(STORE_NAME).delete(key);
    transaction.objectStore(META_STORE).delete(key);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () =>
      reject(transaction.error ?? new Error("Could not delete cached board"));
    transaction.onabort = () =>
      reject(transaction.error ?? new Error("Could not delete cached board"));
  });
}

async function idbClear(): Promise<void> {
  const db = await getDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction([STORE_NAME, META_STORE], "readwrite");
    transaction.objectStore(STORE_NAME).clear();
    transaction.objectStore(META_STORE).clear();
    transaction.oncomplete = () => resolve();
    transaction.onerror = () =>
      reject(transaction.error ?? new Error("Could not clear board cache"));
    transaction.onabort = () =>
      reject(transaction.error ?? new Error("Could not clear board cache"));
  });
}

const indexedDbBackend: BoardCacheBackend = {
  get: idbGet,
  set: idbSet,
  delete: idbDelete,
  clear: idbClear,
};

/** Removes every cached board on this device (used on sign-out). */
export async function clearBoardCacheStore(): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  try {
    await indexedDbBackend.clear();
  } catch (error) {
    console.warn("[board-cache] could not clear cache", error);
  }
}

export interface BoardCacheOptions {
  key: string;
  doc: Y.Doc;
  backend?: BoardCacheBackend;
  debounceMs?: number;
  onError?: (error: unknown) => void;
}

export interface BoardCacheController {
  /** Resolves true when a cached copy was found and merged into the document. */
  readonly loaded: Promise<boolean>;
  /** Writes the latest document state immediately if a write is pending. */
  flush(): Promise<void>;
  /** Stops listening, flushes pending changes and releases resources. */
  destroy(): Promise<void>;
  /** Stops listening and deletes this board's cached copy (e.g. access revoked). */
  clear(): Promise<void>;
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) return false;
  for (let index = 0; index < a.byteLength; index += 1) {
    if (a[index] !== b[index]) return false;
  }
  return true;
}

/**
 * Keeps a local IndexedDB copy of a board's Yjs document so reloading (or
 * opening the board) while offline immediately shows the last known state and
 * edits made offline are synced when the collaboration connection returns.
 */
export function attachBoardCache(options: BoardCacheOptions): BoardCacheController {
  const { key, doc, debounceMs = 400 } = options;
  const backend =
    options.backend ?? (typeof indexedDB !== "undefined" ? indexedDbBackend : null);
  const onError = options.onError ?? (() => undefined);

  let destroyed = false;
  let started = false;
  let listenerAttached = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let dirty = false;
  let writing: Promise<void> = Promise.resolve();
  let lastPersisted: Uint8Array | null = null;

  const writeNow = (): Promise<void> => {
    if (!backend) return Promise.resolve();
    dirty = false;
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    const state = Y.encodeStateAsUpdate(doc);
    if (lastPersisted && bytesEqual(lastPersisted, state)) return writing;
    const snapshot = state.slice();
    writing = writing
      .then(() => backend.set(key, snapshot))
      .then(() => {
        lastPersisted = snapshot;
      })
      .catch((error: unknown) => {
        onError(error);
      });
    return writing;
  };

  const schedulePersist = () => {
    if (!backend || destroyed || !started) return;
    dirty = true;
    if (timer !== null) return;
    timer = setTimeout(() => {
      timer = null;
      void writeNow();
    }, debounceMs);
  };

  const onUpdate = () => {
    schedulePersist();
  };

  const loaded = (async () => {
    let applied = false;
    if (backend) {
      try {
        const cached = await backend.get(key);
        if (cached && cached.byteLength > 0 && !destroyed) {
          Y.applyUpdate(doc, cached, BOARD_CACHE_ORIGIN);
          applied = true;
          lastPersisted = cached.slice();
        }
      } catch (error) {
        onError(error);
      }
    }
    if (destroyed) return applied;
    started = true;
    doc.on("update", onUpdate);
    listenerAttached = true;
    // Persist anything that changed while IndexedDB was loading (a local
    // edit or the first server sync may arrive before the read completes).
    schedulePersist();
    return applied;
  })();

  const flush = async (): Promise<void> => {
    await loaded.catch(() => false);
    if (dirty) await writeNow();
    else await writing;
  };

  const destroy = async (): Promise<void> => {
    if (destroyed) return;
    destroyed = true;
    if (listenerAttached) {
      doc.off("update", onUpdate);
      listenerAttached = false;
    }
    await loaded.catch(() => false);
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    if (backend) {
      dirty = true;
      await writeNow();
    }
  };

  const clear = async (): Promise<void> => {
    destroyed = true;
    dirty = false;
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    if (listenerAttached) {
      doc.off("update", onUpdate);
      listenerAttached = false;
    }
    await loaded.catch(() => false);
    await writing;
    if (!backend) return;
    try {
      await backend.delete(key);
    } catch (error) {
      onError(error);
    }
  };

  return { loaded, flush, destroy, clear };
}
