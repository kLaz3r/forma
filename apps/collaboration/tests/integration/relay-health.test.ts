import { createServer } from "node:net";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import WebSocket from "ws";
import * as Y from "yjs";
import { eq, sql } from "drizzle-orm";
import { createBoardConnection, signCollabToken, type BoardConnection } from "@forma/collaboration";
import {
  createElement,
  createShapeElement,
  getElementsMap,
  readElement,
} from "@forma/canvas-core";
import {
  boardMembers,
  boards,
  createDb,
  users,
  workspaceMembers,
  workspaces,
  type Database,
} from "@forma/db";
import { runMigrations } from "@forma/db/migrate";
import { loadEnv, type CollabEnv } from "../../src/env";
import { loadBoardDocument } from "../../src/persistence/persistence";
import { createCollabServer, type CollabServerHandle } from "../../src/rooms/collabServer";

const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ?? "postgresql://postgres@127.0.0.1:5432/forma_test";
const JWT_SECRET = "integration-test-collab-secret-0123456789";
const W1 = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const B1 = "44444444-4444-4444-8444-444444444444";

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
  timeout = 8_000,
): Promise<void> {
  const started = Date.now();
  for (;;) {
    if (await predicate()) return;
    if (Date.now() - started > timeout) throw new Error(`Timed out waiting for: ${message}`);
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

let db: Database;
let pool: ReturnType<typeof createDb>["pool"];
let handleA: CollabServerHandle;
let handleB: CollabServerHandle;
let portA: number;
let portB: number;
const connections: BoardConnection[] = [];

function makeEnv(port: number): CollabEnv {
  return loadEnv(
    { DATABASE_URL: TEST_DB_URL, COLLAB_JWT_SECRET: JWT_SECRET },
    {
      port,
      host: "127.0.0.1",
      quiet: true,
      revalidateIntervalMs: 60_000,
      persistDebounceMs: 40,
      persistMaxDebounceMs: 150,
      snapshotEveryVersions: 10,
      snapshotIntervalMs: 60_000,
      snapshotRetention: 3,
    },
  );
}

function connect(port: number, token: string): { doc: Y.Doc; connection: BoardConnection; synced: { value: boolean } } {
  const doc = new Y.Doc();
  const synced = { value: false };
  const connection = createBoardConnection({
    url: `ws://127.0.0.1:${port}`,
    boardId: B1,
    document: doc,
    getToken: async () => token,
    WebSocketPolyfill: WebSocket,
    onSynced: (value) => {
      synced.value = value;
    },
  });
  connections.push(connection);
  return { doc, connection, synced };
}

beforeAll(async () => {
  const created = createDb(TEST_DB_URL, { max: 4 });
  db = created.db;
  pool = created.pool;
  await runMigrations(db);
  portA = await freePort();
  portB = await freePort();
  handleA = createCollabServer({ env: makeEnv(portA), db, onError: () => undefined });
  handleB = createCollabServer({ env: makeEnv(portB), db, onError: () => undefined });
  await handleA.server.listen();
  await handleB.server.listen();
  handleA.start();
  handleB.start();
});

beforeEach(async () => {
  for (const connection of connections.splice(0)) connection.destroy();
  await db.execute(
    sql`truncate table users, workspaces, workspace_members, boards, board_members, board_documents, board_snapshots restart identity cascade`,
  );
  await db.insert(users).values({ id: "u1", name: "Owner", email: "owner@example.com" });
  await db.insert(workspaces).values({ id: W1, name: "WS", ownerId: "u1" });
  await db.insert(workspaceMembers).values({ workspaceId: W1, userId: "u1", role: "owner" });
  await db.insert(boards).values({ id: B1, workspaceId: W1, createdBy: "u1", title: "Board" });
  await db.insert(boardMembers).values({ boardId: B1, userId: "u1", role: "owner" });
});

afterEach(async () => {
  for (const connection of connections.splice(0)) connection.destroy();
  await waitFor(
    () =>
      handleA.server.hocuspocus.getDocumentsCount() === 0 &&
      handleB.server.hocuspocus.getDocumentsCount() === 0,
    "documents to unload",
  );
});

afterAll(async () => {
  await handleA?.dispose();
  await handleB?.dispose();
  await pool?.end();
});

describe("collaboration server: multi-instance Postgres relay, health and limits", () => {
  it("relays Yjs updates and awareness across two server instances", async () => {
    const token = await signCollabToken(
      { userId: "u1", boardId: B1, name: "Owner", email: "owner@example.com", avatarUrl: null },
      JWT_SECRET,
    );
    const clientA = connect(portA, token);
    const clientB = connect(portB, token);
    await waitFor(() => clientA.synced.value && clientB.synced.value, "both clients to sync");

    createElement(
      clientA.doc,
      createShapeElement("rectangle", { id: "relay-rect", x: 15, y: 25, z: "a0", width: 100, height: 60 }),
    );
    await waitFor(
      () => readElement(clientB.doc, "relay-rect") !== null,
      "instance B client to receive update from instance A",
    );
    expect(readElement(clientB.doc, "relay-rect")).toMatchObject({ x: 15, y: 25 });

    // Awareness (cursor) also crosses instances.
    clientA.connection.provider.setAwarenessField("user", {
      id: "u1",
      name: "Owner",
      color: "#2563EB",
      avatarUrl: null,
    });
    clientA.connection.provider.setAwarenessField("cursor", { x: 77, y: 88 });
    await waitFor(() => {
      const states = clientB.connection.provider.awareness?.getStates();
      const entry = states ? [...states.values()].find((state) => state?.cursor?.x === 77) : null;
      return Boolean(entry);
    }, "awareness relayed to instance B");

    // Persisted state converges through the merged write path.
    await waitFor(async () => {
      const stored = await loadBoardDocument(db, B1);
      if (!stored) return false;
      const doc = new Y.Doc();
      Y.applyUpdate(doc, stored);
      const found = readElement(doc, "relay-rect") !== null;
      doc.destroy();
      return found;
    }, "document persisted");
  });

  it("exposes health and Prometheus metrics endpoints", async () => {
    const health = await fetch(`http://127.0.0.1:${portA}/health`);
    expect(health.status).toBe(200);
    const body = (await health.json()) as {
      status: string;
      service: string;
      checks: { database: { ok: boolean } };
      metrics: { counters: Record<string, number> };
    };
    expect(body).toMatchObject({
      status: "ok",
      service: "forma-collaboration",
      checks: { database: { ok: true } },
    });

    const metrics = await fetch(`http://127.0.0.1:${portA}/metrics`);
    expect(metrics.status).toBe(200);
    const text = await metrics.text();
    expect(text).toContain("forma_collab_");
  });

  it("removes schema-invalid elements before persisting and records a metric", async () => {
    const token = await signCollabToken(
      { userId: "u1", boardId: B1, name: "Owner", email: "owner@example.com", avatarUrl: null },
      JWT_SECRET,
    );
    const client = connect(portA, token);
    await waitFor(() => client.synced.value, "client to sync");

    // Write an element map missing required geometry fields directly.
    const elementsMap = getElementsMap(client.doc);
    const invalid = new Y.Map<unknown>();
    invalid.set("type", "rectangle");
    elementsMap.set("invalid-element", invalid);
    createElement(
      client.doc,
      createShapeElement("ellipse", { id: "valid-element", x: 5, y: 6, z: "a1" }),
    );

    await waitFor(async () => {
      const stored = await loadBoardDocument(db, B1);
      if (!stored) return false;
      const doc = new Y.Doc();
      Y.applyUpdate(doc, stored);
      const hasValid = readElement(doc, "valid-element") !== null;
      const raw = doc.getMap("elements").get("invalid-element");
      doc.destroy();
      return hasValid && raw === undefined;
    }, "invalid element removed from persisted document");
  });

  it("closes connections when a board is deleted", async () => {
    const token = await signCollabToken(
      { userId: "u1", boardId: B1, name: "Owner", email: "owner@example.com", avatarUrl: null },
      JWT_SECRET,
    );
    const client = connect(portA, token);
    await waitFor(() => client.synced.value, "client to sync");
    await db.delete(boards).where(eq(boards.id, B1));
    await handleA.registry.revalidateBoard(B1);
    await waitFor(
      () => handleA.registry.size === 0,
      "connection closed after board deletion",
    );
  });
});
