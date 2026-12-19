import { createServer } from "node:net";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import WebSocket from "ws";
import * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import { and, eq, sql } from "drizzle-orm";
import {
  createBoardConnection,
  signCollabToken,
  type AccessScope,
  type BoardConnection,
} from "@forma/collaboration";
import type { PersistedMessage } from "@forma/shared";
import {
  createElement,
  createShapeElement,
  createStickyElement,
  materializeElements,
  moveElements,
  readElement,
  setElementStyle,
} from "@forma/canvas-core";
import {
  boardDocuments,
  boardInviteLinks,
  boardMembers,
  boardSnapshots,
  boards,
  createDb,
  users,
  workspaceMembers,
  workspaces,
  type Database,
} from "@forma/db";
import { runMigrations } from "@forma/db/migrate";
import { loadEnv, loadEnvFiles, type CollabEnv } from "../../src/env";
import {
  loadBoardDocument,
  storeBoardDocument,
  type PersistenceOptions,
} from "../../src/persistence/persistence";
import { createCollabServer, type CollabServerHandle } from "../../src/rooms/collabServer";

loadEnvFiles();

const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ?? "postgresql://postgres@127.0.0.1:5432/forma_test";
const JWT_SECRET = "integration-test-collab-secret-0123456789";

const W1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const W2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const B1 = "11111111-1111-4111-8111-111111111111";
const B2 = "22222222-2222-4222-8222-222222222222";
const MISSING_BOARD = "99999999-9999-4999-8999-999999999999";
const GUEST_EDITOR_LINK = "aaaaaaaa-1111-4111-8111-111111111111";
const GUEST_VIEWER_LINK = "bbbbbbbb-2222-4222-8222-222222222222";

const PERSISTENCE: PersistenceOptions = {
  snapshotEveryVersions: 2,
  snapshotIntervalMs: 60_000,
  snapshotRetention: 3,
};

function tokenFor(userId: string, boardId: string, ttlSeconds?: number): Promise<string> {
  return signCollabToken(
    {
      userId,
      boardId,
      name: `User ${userId}`,
      email: `${userId}@example.com`,
      avatarUrl: null,
      ...(ttlSeconds !== undefined ? { ttlSeconds } : {}),
    },
    JWT_SECRET,
  );
}

function guestTokenFor(
  guestId: string,
  boardId: string,
  guestLinkId: string,
  name = "Guest User",
): Promise<string> {
  return signCollabToken(
    {
      userId: guestId,
      boardId,
      name,
      email: "",
      avatarUrl: null,
      guestLinkId,
    },
    JWT_SECRET,
  );
}

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const address = srv.address();
      if (address && typeof address === "object") {
        const { port } = address;
        srv.close(() => resolve(port));
      } else {
        srv.close(() => reject(new Error("Could not allocate a port")));
      }
    });
  });
}

async function waitFor(
  predicate: () => boolean | Promise<boolean>,
  message: string,
  timeout = 6_000,
): Promise<void> {
  const started = Date.now();
  for (;;) {
    if (await predicate()) return;
    if (Date.now() - started > timeout) throw new Error(`Timed out waiting for: ${message}`);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function xOf(element: ReturnType<typeof readElement>): number | undefined {
  return element && element.type !== "connector" ? element.x : undefined;
}

interface ClientHandle {
  doc: Y.Doc;
  connection: BoardConnection;
  provider: HocuspocusProvider;
  authFailures: string[];
  scopes: AccessScope[];
  statuses: string[];
  persisted: PersistedMessage[];
  state: { synced: boolean };
}

let db: Database;
let pool: ReturnType<typeof createDb>["pool"];
let handle: CollabServerHandle;
let env: CollabEnv;
let wsUrl: string;
let clients: ClientHandle[] = [];

function connectClient(options: {
  boardId: string;
  token: string | (() => Promise<string>);
  doc?: Y.Doc;
}): ClientHandle {
  const doc = options.doc ?? new Y.Doc();
  const authFailures: string[] = [];
  const scopes: AccessScope[] = [];
  const statuses: string[] = [];
  const persisted: PersistedMessage[] = [];
  const state = { synced: false };
  const connection = createBoardConnection({
    url: wsUrl,
    boardId: options.boardId,
    document: doc,
    getToken: async () =>
      typeof options.token === "function" ? options.token() : options.token,
    WebSocketPolyfill: WebSocket,
    onAuthenticated: (scope) => scopes.push(scope),
    onSynced: (synced) => {
      state.synced = synced;
    },
    onAuthenticationFailed: (reason) => authFailures.push(reason),
    onStatus: (status) => statuses.push(status),
    onPersisted: (version, at) => {
      persisted.push({ type: "persisted", version, at });
    },
  });
  const client: ClientHandle = {
    doc,
    connection,
    provider: connection.provider,
    authFailures,
    scopes,
    statuses,
    persisted,
    state,
  };
  clients.push(client);
  return client;
}

async function connectSynced(
  boardId: string,
  userId: string,
  doc?: Y.Doc,
): Promise<ClientHandle> {
  const token = await tokenFor(userId, boardId);
  const client = connectClient({ boardId, token, ...(doc ? { doc } : {}) });
  try {
    await waitFor(() => client.state.synced, `client ${userId} to sync`);
  } catch (error) {
    throw new Error(
      `${(error as Error).message} [statuses=${client.statuses.join(",")} scopes=${client.scopes.join(",")} authFailures=${client.authFailures.join(",")}]`,
    );
  }
  return client;
}

async function dropClient(client: ClientHandle): Promise<void> {
  client.connection.destroy();
  clients = clients.filter((entry) => entry !== client);
  await waitFor(() => handle.server.hocuspocus.getDocumentsCount() === 0, "documents to unload");
}

async function persistedDoc(boardId: string): Promise<Y.Doc> {
  const state = await loadBoardDocument(db, boardId);
  const doc = new Y.Doc();
  if (state) Y.applyUpdate(doc, state);
  return doc;
}

async function seed(): Promise<void> {
  await db.insert(users).values([
    { id: "u1", name: "Owner", email: "owner@example.com" },
    { id: "u2", name: "Editor", email: "editor@example.com" },
    { id: "u3", name: "Viewer", email: "viewer@example.com" },
    { id: "u4", name: "Outsider", email: "outsider@example.com" },
    { id: "u5", name: "Workspace member", email: "member@example.com" },
  ]);
  await db.insert(workspaces).values([
    { id: W1, name: "Workspace One", ownerId: "u1" },
    { id: W2, name: "Workspace Two", ownerId: "u4" },
  ]);
  await db.insert(workspaceMembers).values([
    { workspaceId: W1, userId: "u1", role: "owner" },
    { workspaceId: W1, userId: "u5", role: "member" },
    { workspaceId: W2, userId: "u4", role: "owner" },
  ]);
  await db.insert(boards).values([
    { id: B1, workspaceId: W1, createdBy: "u1", title: "Board One" },
    { id: B2, workspaceId: W2, createdBy: "u4", title: "Board Two" },
  ]);
  await db.insert(boardMembers).values([
    { boardId: B1, userId: "u1", role: "owner" },
    { boardId: B1, userId: "u2", role: "editor" },
    { boardId: B1, userId: "u3", role: "viewer" },
    { boardId: B2, userId: "u4", role: "owner" },
  ]);
  await db.insert(boardInviteLinks).values([
    {
      id: GUEST_EDITOR_LINK,
      boardId: B1,
      token: "guest-editor-link-token",
      role: "editor",
      kind: "guest",
      createdBy: "u1",
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    },
    {
      id: GUEST_VIEWER_LINK,
      boardId: B1,
      token: "guest-viewer-link-token",
      role: "viewer",
      kind: "guest",
      createdBy: "u1",
    },
  ]);
}

beforeAll(async () => {
  const created = createDb(TEST_DB_URL, { max: 5 });
  db = created.db;
  pool = created.pool;
  await runMigrations(db);
  const port = await freePort();
  env = loadEnv(
    { DATABASE_URL: TEST_DB_URL, COLLAB_JWT_SECRET: JWT_SECRET },
    {
      port,
      host: "127.0.0.1",
      quiet: true,
      revalidateIntervalMs: 60_000,
      persistDebounceMs: 40,
      persistMaxDebounceMs: 150,
      snapshotEveryVersions: 2,
      snapshotIntervalMs: 60_000,
      snapshotRetention: 3,
    },
  );
  handle = createCollabServer({ env, db, onError: () => undefined });
  await handle.server.listen();
  handle.start();
  wsUrl = `ws://127.0.0.1:${port}`;
});

beforeEach(async () => {
  await db.execute(
    sql`truncate table users, workspaces, workspace_members, boards, board_members, board_documents, board_snapshots restart identity cascade`,
  );
  await seed();
});

afterEach(async () => {
  for (const client of clients) {
    try {
      client.connection.destroy();
    } catch {
      // ignore
    }
  }
  clients = [];
  await waitFor(() => handle.server.hocuspocus.getDocumentsCount() === 0, "documents to unload");
});

afterAll(async () => {
  await handle.dispose();
  await pool.end();
});

describe("collaboration server: authorisation", () => {
  it("authenticates editors and owners as read-write and viewers as read-only", async () => {
    const editor = await connectSynced(B1, "u2");
    const viewer = await connectSynced(B1, "u3");
    const owner = await connectSynced(B1, "u1");
    expect(editor.scopes).toContain("read-write");
    expect(owner.scopes).toContain("read-write");
    expect(viewer.scopes).toContain("readonly");
  });

  it("rejects forged, expired, mismatched and unauthorised tokens", async () => {
    const forged = connectClient({ boardId: B1, token: "not-a-real-token" });
    await waitFor(() => forged.authFailures.length > 0, "forged token failure");
    expect(forged.authFailures[0]).toBe("invalid-token");

    const wrongSecret = await signCollabToken(
      { userId: "u2", boardId: B1, name: "Editor", email: "editor@example.com", avatarUrl: null },
      "a-completely-different-secret-0123456789",
    );
    const wrongKey = connectClient({ boardId: B1, token: wrongSecret });
    await waitFor(() => wrongKey.authFailures.length > 0, "wrong secret failure");
    expect(wrongKey.authFailures[0]).toBe("invalid-token");

    const expired = connectClient({ boardId: B1, token: await tokenFor("u2", B1, -10) });
    await waitFor(() => expired.authFailures.length > 0, "expired token failure");
    expect(expired.authFailures[0]).toBe("token-expired");

    const mismatched = connectClient({ boardId: B1, token: await tokenFor("u4", B2) });
    await waitFor(() => mismatched.authFailures.length > 0, "board mismatch failure");
    expect(mismatched.authFailures[0]).toBe("board-mismatch");

    const outsider = connectClient({ boardId: B1, token: await tokenFor("u4", B1) });
    await waitFor(() => outsider.authFailures.length > 0, "outsider failure");
    expect(outsider.authFailures[0]).toBe("forbidden");

    // Workspace membership alone does not grant board access.
    const workspaceMember = connectClient({ boardId: B1, token: await tokenFor("u5", B1) });
    await waitFor(() => workspaceMember.authFailures.length > 0, "workspace member failure");
    expect(workspaceMember.authFailures[0]).toBe("forbidden");

    // Valid signature for a board that does not exist.
    const ghost = connectClient({
      boardId: MISSING_BOARD,
      token: await tokenFor("u1", MISSING_BOARD),
    });
    await waitFor(() => ghost.authFailures.length > 0, "missing board failure");
    expect(ghost.authFailures[0]).toBe("forbidden");

    for (const client of [forged, wrongKey, expired, mismatched, outsider, workspaceMember, ghost]) {
      expect(client.state.synced).toBe(false);
      expect(client.scopes).toHaveLength(0);
    }
  });

  it("authenticates guest links with their link role and rejects revoked or expired links", async () => {
    const editorToken = await guestTokenFor("guest-1", B1, GUEST_EDITOR_LINK);
    const viewerToken = await guestTokenFor("guest-2", B1, GUEST_VIEWER_LINK);
    const editor = connectClient({ boardId: B1, token: editorToken });
    const viewer = connectClient({ boardId: B1, token: viewerToken });
    await waitFor(
      () => editor.state.synced && viewer.state.synced,
      "guest clients to sync",
    );
    expect(editor.scopes).toContain("read-write");
    expect(viewer.scopes).toContain("readonly");

    // A guest link cannot be used as a member token or on another board.
    const mismatched = connectClient({ boardId: B2, token: editorToken });
    await waitFor(() => mismatched.authFailures.length > 0, "guest board mismatch");
    expect(mismatched.authFailures[0]).toBe("board-mismatch");

    // Revoking the guest link closes open connections and rejects reconnects.
    await db.delete(boardInviteLinks).where(eq(boardInviteLinks.id, GUEST_EDITOR_LINK));
    await handle.registry.revalidateBoard(B1);
    await waitFor(
      () => editor.authFailures.includes("forbidden"),
      "guest rejected after link revocation",
    );

    // Expired guest links are rejected at connect time.
    await db
      .update(boardInviteLinks)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(boardInviteLinks.id, GUEST_VIEWER_LINK));
    const expired = connectClient({ boardId: B1, token: viewerToken });
    await waitFor(() => expired.authFailures.length > 0, "expired guest link rejected");
    expect(expired.authFailures[0]).toBe("forbidden");
  });

  it("gives workspace owners implicit owner access to boards in their workspace", async () => {
    const extraBoardId = "33333333-3333-4333-8333-333333333333";
    await db
      .insert(boards)
      .values({ id: extraBoardId, workspaceId: W1, createdBy: "u2", title: "Extra" });
    const owner = await connectSynced(extraBoardId, "u1");
    expect(owner.scopes).toContain("read-write");
  });
});

describe("collaboration server: real-time editing", () => {
  it("syncs creation, moves and style edits between two clients", async () => {
    const owner = await connectSynced(B1, "u1");
    const editor = await connectSynced(B1, "u2");

    createElement(
      owner.doc,
      createShapeElement("rectangle", { id: "rect-1", x: 10, y: 20, z: "a0", width: 120, height: 80 }),
    );
    await waitFor(() => readElement(editor.doc, "rect-1") !== null, "editor to receive creation");
    expect(readElement(editor.doc, "rect-1")).toMatchObject({ x: 10, y: 20, width: 120, height: 80 });

    moveElements(editor.doc, [{ id: "rect-1", x: 300, y: 200 }]);
    setElementStyle(editor.doc, "rect-1", { fill: "#DBEAFE" });
    await waitFor(() => {
      const element = readElement(owner.doc, "rect-1");
      return xOf(element) === 300 && element?.style.fill === "#DBEAFE";
    }, "owner to receive move + style edit");

    // Concurrent edits to different fields of the same element merge.
    moveElements(owner.doc, [{ id: "rect-1", x: 310, y: 210 }]);
    setElementStyle(editor.doc, "rect-1", { stroke: "#DC2626", strokeStyle: "dashed" });
    await waitFor(() => {
      const onOwner = readElement(owner.doc, "rect-1");
      const onEditor = readElement(editor.doc, "rect-1");
      return (
        xOf(onOwner) === 310 &&
        onOwner?.style.fill === "#DBEAFE" &&
        onOwner.style.stroke === "#DC2626" &&
        xOf(onEditor) === 310 &&
        onEditor?.style.strokeStyle === "dashed"
      );
    }, "both clients to converge after concurrent edits");

    await waitFor(async () => {
      const persisted = await persistedDoc(B1);
      const element = readElement(persisted, "rect-1");
      return (
        xOf(element) === 310 &&
        element?.style.fill === "#DBEAFE" &&
        element.style.stroke === "#DC2626"
      );
    }, "persisted document to contain merged state");
  });

  it("syncs live edits bidirectionally between an account owner and a guest editor", async () => {
    const owner = await connectSynced(B1, "u1");
    const guestToken = await guestTokenFor("guest-editor-1", B1, GUEST_EDITOR_LINK, "Guest Sketch");
    const guest = connectClient({ boardId: B1, token: guestToken });
    await waitFor(() => guest.state.synced, "guest client to sync");
    expect(guest.scopes).toContain("read-write");

    createElement(
      guest.doc,
      createShapeElement("rectangle", { id: "guest-rect", x: 20, y: 30, z: "a0" }),
    );
    await waitFor(
      () => readElement(owner.doc, "guest-rect") !== null,
      "owner to receive guest creation",
    );

    moveElements(owner.doc, [{ id: "guest-rect", x: 180, y: 140 }]);
    await waitFor(() => xOf(readElement(guest.doc, "guest-rect")) === 180, "guest to receive owner move");

    await waitFor(async () => {
      const persisted = await persistedDoc(B1);
      return xOf(readElement(persisted, "guest-rect")) === 180;
    }, "guest edit persisted");
  });

  it("enforces read-only permissions on the server for viewers", async () => {
    const owner = await connectSynced(B1, "u1");
    const viewer = await connectSynced(B1, "u3");
    expect(viewer.scopes).toContain("readonly");

    createElement(owner.doc, createShapeElement("ellipse", { id: "ellipse-1", x: 0, y: 0, z: "a0" }));
    await waitFor(() => readElement(viewer.doc, "ellipse-1") !== null, "viewer to receive owner's element");

    // The viewer mutates its local copy; the server must reject the update.
    createElement(viewer.doc, createShapeElement("rectangle", { id: "viewer-rect", x: 5, y: 5, z: "a1" }));
    setElementStyle(viewer.doc, "ellipse-1", { fill: "#FEE2E2" });

    await waitFor(() => owner.persisted.length > 0, "owner to see persisted acknowledgement");
    await sleep(250);

    expect(readElement(owner.doc, "viewer-rect")).toBeNull();
    const persisted = await persistedDoc(B1);
    expect(readElement(persisted, "viewer-rect")).toBeNull();
    expect(readElement(persisted, "ellipse-1")?.style.fill).not.toBe("#FEE2E2");
    expect(viewer.authFailures).toHaveLength(0);
  });

  it("syncs live awareness (presence) without persisting it", async () => {
    const owner = await connectSynced(B1, "u1");
    const editor = await connectSynced(B1, "u2");
    owner.provider.setAwarenessField("user", {
      id: "u1",
      name: "Owner",
      color: "#2563EB",
      avatarUrl: null,
    });
    owner.provider.setAwarenessField("cursor", { x: 123, y: 456 });
    owner.provider.setAwarenessField("selection", ["rect-1"]);

    await waitFor(() => {
      const state = editor.provider.awareness?.getStates().get(owner.doc.clientID);
      return state?.cursor?.x === 123 && state?.cursor?.y === 456 && state?.user?.name === "Owner";
    }, "editor to receive owner's awareness");

    owner.provider.setAwarenessField("cursor", { x: 200, y: 300 });
    await waitFor(() => {
      return editor.provider.awareness?.getStates().get(owner.doc.clientID)?.cursor?.x === 200;
    }, "cursor update propagation");

    // Destroying the provider closes the socket; awareness is removed and
    // nothing about presence is persisted in the document.
    owner.connection.destroy();
    clients = clients.filter((entry) => entry !== owner);
    await waitFor(() => {
      return editor.provider.awareness?.getStates().get(owner.doc.clientID) === undefined;
    }, "owner awareness removed on disconnect");

    const persisted = await persistedDoc(B1);
    expect(persisted.getMap("elements").size).toBe(0);
    await expect(loadBoardDocument(db, B1)).resolves.toBeDefined();
  });
});

describe("collaboration server: persistence", () => {
  it("persists encoded state, acknowledges it, and reloads it after reconnect", async () => {
    const owner = await connectSynced(B1, "u1");
    const beforeRows = await db
      .select({ updatedAt: boards.updatedAt })
      .from(boards)
      .where(eq(boards.id, B1));
    const before = beforeRows[0]?.updatedAt.getTime() ?? 0;

    createElement(
      owner.doc,
      createStickyElement({ id: "sticky-1", x: 40, y: 60, z: "a0", text: "Hello" }),
    );
    await waitFor(() => owner.persisted.length > 0, "persisted acknowledgement");
    expect(owner.persisted[0]).toMatchObject({ type: "persisted", version: 1 });

    const rows = await db.select().from(boardDocuments).where(eq(boardDocuments.boardId, B1));
    expect(rows[0]?.version).toBe(1);
    const afterRows = await db
      .select({ updatedAt: boards.updatedAt })
      .from(boards)
      .where(eq(boards.id, B1));
    expect(afterRows[0]?.updatedAt.getTime()).toBeGreaterThanOrEqual(before);
    const snapshots = await db.select().from(boardSnapshots).where(eq(boardSnapshots.boardId, B1));
    expect(snapshots).toHaveLength(1);

    await dropClient(owner);

    // A fresh client loads the persisted document from the database.
    const editor = await connectSynced(B1, "u2");
    expect(readElement(editor.doc, "sticky-1")).toMatchObject({
      type: "sticky",
      x: 40,
      y: 60,
      text: "Hello",
    });
  });

  it("stores state when the last client disconnects and flushes pending debounced changes", async () => {
    const owner = await connectSynced(B1, "u1");
    createElement(
      owner.doc,
      createShapeElement("rectangle", { id: "bye", x: 1, y: 2, z: "a0" }),
    );
    // Give the update time to reach the server, then disconnect.
    await sleep(10);
    owner.connection.destroy();
    clients = clients.filter((entry) => entry !== owner);
    await waitFor(() => handle.server.hocuspocus.getDocumentsCount() === 0, "document unload");
    const persisted = await persistedDoc(B1);
    expect(readElement(persisted, "bye")).toMatchObject({ x: 1, y: 2 });
  });

  it("creates snapshots on version milestones and prunes them to the retention limit", async () => {
    // Drive stores directly so the version sequence is deterministic:
    // snapshots are due on the first store, every 2 versions, or by time.
    const doc = new Y.Doc();
    const results = [];
    for (let i = 0; i < 8; i += 1) {
      createElement(doc, createShapeElement("rectangle", { id: `r${i}`, x: i * 10, y: 0, z: `a${i}` }));
      const result = await storeBoardDocument(db, B1, doc, PERSISTENCE);
      expect(result?.version).toBe(i + 1);
      results.push(result);
    }
    // Snapshots were created for versions 1, 2, 4, 6 and 8…
    expect(results.filter((result) => result?.snapshotCreated).map((result) => result?.version)).toEqual([
      1, 2, 4, 6, 8,
    ]);
    // …and retention (3) pruned the oldest ones.
    const snaps = await db
      .select()
      .from(boardSnapshots)
      .where(eq(boardSnapshots.boardId, B1));
    expect(snaps.map((snap) => snap.version).sort((a, b) => a - b)).toEqual([4, 6, 8]);
    const latest = snaps.find((snap) => snap.version === 8);
    const restored = new Y.Doc();
    if (latest) Y.applyUpdate(restored, latest.state);
    expect(materializeElements(restored)).toHaveLength(8);
  });

  it("merges state persisted by another writer before overwriting (no lost updates)", async () => {
    const docA = new Y.Doc();
    createElement(docA, createShapeElement("rectangle", { id: "a", x: 0, y: 0, z: "a0" }));
    expect(await storeBoardDocument(db, B1, docA, PERSISTENCE)).toMatchObject({
      version: 1,
      snapshotCreated: true,
    });

    // Writer B never saw A's write (simulates a second server instance).
    const docB = new Y.Doc();
    createElement(docB, createShapeElement("rectangle", { id: "b", x: 200, y: 0, z: "a0" }));
    expect(await storeBoardDocument(db, B1, docB, PERSISTENCE)).toMatchObject({ version: 2 });

    // B's in-memory document received A's state during the merge…
    expect(readElement(docB, "a")).not.toBeNull();
    // …and both elements are in the stored document.
    const stored = await persistedDoc(B1);
    expect(materializeElements(stored).map((element) => element.id).sort()).toEqual(["a", "b"]);
  });

  it("returns null and writes nothing for a deleted board", async () => {
    await db.delete(boards).where(eq(boards.id, B2));
    const doc = new Y.Doc();
    createElement(doc, createShapeElement("rectangle", { id: "x", x: 0, y: 0, z: "a0" }));
    expect(await storeBoardDocument(db, B2, doc, PERSISTENCE)).toBeNull();
  });

  it("stays healthy when the board is deleted while clients are connected", async () => {
    const owner = await connectSynced(B1, "u1");
    createElement(owner.doc, createShapeElement("rectangle", { id: "first", x: 0, y: 0, z: "a0" }));
    await waitFor(() => owner.persisted.length === 1, "first persist");

    await db.delete(boards).where(eq(boards.id, B1));
    createElement(owner.doc, createShapeElement("rectangle", { id: "second", x: 50, y: 0, z: "a1" }));
    await sleep(300);
    expect(owner.persisted).toHaveLength(1);

    await handle.registry.revalidate();
    await waitFor(() => owner.authFailures.includes("forbidden"), "client rejected after board deletion");
  });
});

describe("collaboration server: permission changes while connected", () => {
  it("re-authenticates a demoted member as read-only on the next revalidation", async () => {
    const owner = await connectSynced(B1, "u1");
    const editor = await connectSynced(B1, "u2");
    expect(editor.scopes).toEqual(["read-write"]);

    await db
      .update(boardMembers)
      .set({ role: "viewer" })
      .where(and(eq(boardMembers.boardId, B1), eq(boardMembers.userId, "u2")));
    await handle.registry.revalidate();
    await waitFor(() => editor.scopes.includes("readonly"), "demoted editor to reconnect as read-only");

    createElement(
      editor.doc,
      createShapeElement("rectangle", { id: "after-demotion", x: 0, y: 0, z: "a0" }),
    );
    createElement(owner.doc, createShapeElement("rectangle", { id: "owner-ok", x: 50, y: 50, z: "a1" }));
    await waitFor(() => owner.persisted.length > 0, "owner acknowledgement");
    await sleep(200);

    expect(readElement(owner.doc, "after-demotion")).toBeNull();
    const stored = await persistedDoc(B1);
    expect(readElement(stored, "after-demotion")).toBeNull();
    expect(readElement(stored, "owner-ok")).not.toBeNull();
  });

  it("disconnects removed members and rejects their reconnect attempts", async () => {
    const owner = await connectSynced(B1, "u1");
    const editor = await connectSynced(B1, "u2");

    await db
      .delete(boardMembers)
      .where(and(eq(boardMembers.boardId, B1), eq(boardMembers.userId, "u2")));
    await handle.registry.revalidate();
    await waitFor(() => editor.authFailures.includes("forbidden"), "removed member rejected on reconnect");

    // The remaining owner keeps working.
    createElement(owner.doc, createShapeElement("rectangle", { id: "still-here", x: 1, y: 2, z: "a0" }));
    await waitFor(() => owner.persisted.length > 0, "owner still persisted");
    expect(readElement(await persistedDoc(B1), "still-here")).not.toBeNull();
  });

  it("keeps documents safe when the only owner's connection is closed and reopened", async () => {
    const owner = await connectSynced(B1, "u1");
    createElement(owner.doc, createShapeElement("rectangle", { id: "persisted", x: 7, y: 8, z: "a0" }));
    await waitFor(() => owner.persisted.length > 0, "persisted ack");

    // Simulate a network drop: the provider reconnects on its own and catches up.
    const offlineDoc = new Y.Doc();
    const offline = connectClient({ boardId: B1, token: await tokenFor("u2", B1), doc: offlineDoc });
    await waitFor(() => offline.state.synced, "second client synced");
    createElement(offline.doc, createShapeElement("rectangle", { id: "while-away", x: 90, y: 90, z: "a1" }));
    await waitFor(() => readElement(owner.doc, "while-away") !== null, "owner receives offline edit");

    owner.provider.disconnect();
    await waitFor(() => !owner.state.synced || owner.statuses.includes("disconnected"), "owner disconnected");
    createElement(offline.doc, createShapeElement("rectangle", { id: "while-offline", x: 120, y: 30, z: "a2" }));
    await waitFor(() => offline.persisted.length > 0, "offline-period edit persisted");

    owner.provider.connect();
    await waitFor(() => owner.state.synced, "owner resynced");
    await waitFor(() => readElement(owner.doc, "while-offline") !== null, "owner catches up after reconnect");
  });
});
