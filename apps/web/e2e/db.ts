import { Pool } from "pg";
import * as Y from "yjs";
import { materializeElements, type CanvasElement } from "@forma/canvas-core";

let pool: Pool | null = null;

function getPool(): Pool {
  if (!pool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is required for end-to-end persistence assertions.");
    pool = new Pool({ connectionString: url, max: 2 });
  }
  return pool;
}

export async function closeDb(): Promise<void> {
  if (pool) {
    const current = pool;
    pool = null;
    await current.end();
  }
}

/** Loads the persisted Yjs document for a board straight from Postgres. */
export async function getPersistedElements(boardId: string): Promise<CanvasElement[]> {
  const result = await getPool().query<{ state: Buffer }>(
    "select state from board_documents where board_id = $1",
    [boardId],
  );
  const state = result.rows[0]?.state;
  if (!state || state.byteLength === 0) return [];
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, new Uint8Array(state));
    return materializeElements(doc);
  } finally {
    doc.destroy();
  }
}

export async function waitForPersistedElements(
  boardId: string,
  predicate: (elements: CanvasElement[]) => boolean,
  timeoutMs = 15_000,
): Promise<CanvasElement[]> {
  const started = Date.now();
  for (;;) {
    const elements = await getPersistedElements(boardId);
    if (predicate(elements)) return elements;
    if (Date.now() - started > timeoutMs) {
      const summary = elements.map((element) => ({
        id: element.id,
        type: element.type,
        ...(element.type !== "connector" ? { x: element.x, y: element.y } : {}),
        ...(element.type === "sticky" || element.type === "text" ? { text: element.text } : {}),
      }));
      throw new Error(`Timed out waiting for persisted elements. Current state: ${JSON.stringify(summary)}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
