import * as Y from "yjs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  attachBoardCache,
  BOARD_CACHE_ORIGIN,
  boardCacheKey,
  type BoardCacheBackend,
} from "@/lib/board-cache";

interface MemoryBackend extends BoardCacheBackend {
  store: Map<string, Uint8Array>;
  writes: number;
  deletes: number;
}

function memoryBackend(initial?: Record<string, Uint8Array>): MemoryBackend {
  const store = new Map<string, Uint8Array>(
    Object.entries(initial ?? {}).map(([key, value]) => [key, value.slice()]),
  );
  return {
    store,
    writes: 0,
    deletes: 0,
    async get(key) {
      const value = store.get(key);
      return value ? value.slice() : null;
    },
    async set(key, value) {
      this.writes += 1;
      store.set(key, value.slice());
    },
    async delete(key) {
      this.deletes += 1;
      store.delete(key);
    },
    async clear() {
      store.clear();
    },
  };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

afterEach(() => {
  vi.restoreAllMocks();
});

describe("board offline cache", () => {
  it("scopes cache keys by user and board", () => {
    expect(boardCacheKey("user-a", "board-1")).toBe("user-a:board-1");
    expect(boardCacheKey("user-a", "board-1")).not.toBe(boardCacheKey("user-b", "board-1"));
    expect(BOARD_CACHE_ORIGIN).toBeDefined();
  });

  it("restores a cached document and merges with later edits", async () => {
    const source = new Y.Doc();
    source.getMap("elements").set("cached", "value");
    const backend = memoryBackend({ "u1:b1": Y.encodeStateAsUpdate(source) });

    const doc = new Y.Doc();
    const cache = attachBoardCache({ key: "u1:b1", doc, backend, debounceMs: 10 });

    expect(await cache.loaded).toBe(true);
    expect(doc.getMap("elements").get("cached")).toBe("value");

    doc.getMap("elements").set("fresh", "edit");
    await cache.flush();
    expect(backend.store.has("u1:b1")).toBe(true);

    const restored = new Y.Doc();
    Y.applyUpdate(restored, backend.store.get("u1:b1")!);
    expect(restored.getMap("elements").get("cached")).toBe("value");
    expect(restored.getMap("elements").get("fresh")).toBe("edit");

    await cache.destroy();
  });

  it("debounces persistence of document updates", async () => {
    const backend = memoryBackend();
    const doc = new Y.Doc();
    const cache = attachBoardCache({ key: "u1:b2", doc, backend, debounceMs: 25 });
    expect(await cache.loaded).toBe(false);

    doc.getMap("elements").set("a", 1);
    doc.getMap("elements").set("b", 2);
    expect(backend.writes).toBe(0);

    await sleep(70);
    expect(backend.writes).toBe(1);
    const stored = new Y.Doc();
    Y.applyUpdate(stored, backend.store.get("u1:b2")!);
    expect(stored.getMap("elements").get("a")).toBe(1);
    expect(stored.getMap("elements").get("b")).toBe(2);

    await cache.destroy();
  });

  it("deletes cached state on clear and never writes afterwards", async () => {
    const backend = memoryBackend();
    const doc = new Y.Doc();
    const cache = attachBoardCache({ key: "u1:b3", doc, backend, debounceMs: 10 });
    await cache.loaded;
    doc.getMap("elements").set("before", 1);
    await cache.flush();
    expect(backend.store.has("u1:b3")).toBe(true);

    await cache.clear();
    expect(backend.store.has("u1:b3")).toBe(false);
    expect(backend.deletes).toBe(1);

    const writesAfterClear = backend.writes;
    doc.getMap("elements").set("after", 2);
    await sleep(40);
    await cache.flush();
    await cache.destroy();
    expect(backend.writes).toBe(writesAfterClear);
    expect(backend.store.has("u1:b3")).toBe(false);
  });

  it("flushes updates when destroyed", async () => {
    const backend = memoryBackend();
    const doc = new Y.Doc();
    const cache = attachBoardCache({ key: "u1:b4", doc, backend, debounceMs: 10_000 });
    await cache.loaded;
    doc.getMap("elements").set("late", "change");
    await cache.destroy();

    const stored = new Y.Doc();
    Y.applyUpdate(stored, backend.store.get("u1:b4")!);
    expect(stored.getMap("elements").get("late")).toBe("change");
  });

  it("reports backend failures without breaking editing", async () => {
    const onError = vi.fn();
    const failing: BoardCacheBackend = {
      get: async () => {
        throw new Error("read failed");
      },
      set: async () => {
        throw new Error("write failed");
      },
      delete: async () => {
        throw new Error("delete failed");
      },
      clear: async () => {
        throw new Error("clear failed");
      },
    };
    const doc = new Y.Doc();
    const cache = attachBoardCache({ key: "u1:b5", doc, backend: failing, onError, debounceMs: 5 });
    expect(await cache.loaded).toBe(false);
    doc.getMap("elements").set("still-works", true);
    expect(doc.getMap("elements").get("still-works")).toBe(true);
    await cache.flush();
    await cache.destroy();
    expect(onError).toHaveBeenCalled();
  });
});
