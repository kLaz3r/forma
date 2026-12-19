import { Pool } from "pg";
import * as Y from "yjs";
import {
  createElements,
  initDocument,
  materializeComments,
  materializeElements,
  type CanvasElement,
  type CommentThread,
} from "@forma/canvas-core";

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

export async function getPersistedComments(boardId: string): Promise<CommentThread[]> {
  const result = await getPool().query<{ state: Buffer }>(
    "select state from board_documents where board_id = $1",
    [boardId],
  );
  const state = result.rows[0]?.state;
  if (!state || state.byteLength === 0) return [];
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, new Uint8Array(state));
    return materializeComments(doc);
  } finally {
    doc.destroy();
  }
}

export async function waitForPersistedComments(
  boardId: string,
  predicate: (comments: CommentThread[]) => boolean,
  timeoutMs = 15_000,
): Promise<CommentThread[]> {
  const started = Date.now();
  for (;;) {
    const comments = await getPersistedComments(boardId);
    if (predicate(comments)) return comments;
    if (Date.now() - started > timeoutMs) {
      throw new Error(
        `Timed out waiting for persisted comments. Current state: ${JSON.stringify(comments)}`,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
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

/**
 * Inserts a board owned by the user with the given email, a persisted Yjs
 * document seeded with `elements`, and no pre-existing collab session. Used by
 * performance/scale tests to open a large board directly.
 */
export async function seedBoardWithElements(input: {
  workspaceId: string;
  userEmail: string;
  title: string;
  elements: CanvasElement[];
}): Promise<string> {
  const pool = getPool();
  const userRows = await pool.query<{ id: string }>("select id from users where email = $1", [
    input.userEmail,
  ]);
  const userId = userRows.rows[0]?.id;
  if (!userId) throw new Error(`No user found for ${input.userEmail}`);
  const boardRows = await pool.query<{ id: string }>(
    "insert into boards (workspace_id, created_by, title) values ($1, $2, $3) returning id",
    [input.workspaceId, userId, input.title],
  );
  const boardId = boardRows.rows[0]?.id;
  if (!boardId) throw new Error("Failed to insert board");
  await pool.query(
    "insert into board_members (board_id, user_id, role) values ($1, $2, 'owner')",
    [boardId, userId],
  );
  const doc = new Y.Doc();
  try {
    initDocument(doc);
    createElements(doc, input.elements);
    const state = Buffer.from(Y.encodeStateAsUpdate(doc));
    await pool.query(
      "insert into board_documents (board_id, state, version) values ($1, $2, 0)",
      [boardId, state],
    );
  } finally {
    doc.destroy();
  }
  return boardId;
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
