/**
 * Seeds a demo workspace and board for an existing Forma user.
 *
 *   pnpm --filter @forma/web demo:seed you@example.com
 *
 * The demo board is written directly as an encoded Yjs document, exactly as
 * the collaboration server would persist it, so it opens in the live canvas.
 */
import { existsSync } from "node:fs";
import { eq } from "drizzle-orm";
import * as Y from "yjs";
import {
  createConnectorElement,
  createElements,
  createFreehandElement,
  createShapeElement,
  createStickyElement,
  createTextElement,
  initDocument,
  materializeElements,
  nextTopZ,
  type CanvasElement,
} from "@forma/canvas-core";
import {
  boardDocuments,
  boardMembers,
  boards,
  createDb,
  users,
  workspaceMembers,
  workspaces,
} from "@forma/db";

for (const file of ["../../.env", ".env"]) {
  if (existsSync(file)) {
    try {
      process.loadEnvFile(file);
    } catch {
      // already provided by the environment
    }
    break;
  }
}

const email: string =
  process.argv
    .slice(2)
    .filter((arg) => arg !== "--")
    .map((arg) => arg.trim().toLowerCase())
    .find((arg) => arg.length > 0) ?? "";
if (email.length === 0) {
  console.error("Usage: pnpm --filter @forma/web demo:seed <user-email>");
  process.exit(1);
}
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("DATABASE_URL is not set.");
  process.exit(1);
}

const { db, pool } = createDb(databaseUrl, { max: 2 });

async function main(): Promise<void> {
  const found = await db.select().from(users).where(eq(users.email, email)).limit(1);
  const user = found[0];
  if (!user) {
    console.error(`No user found with email ${email}. Sign up in the app first.`);
    process.exit(1);
  }

  const doc = new Y.Doc();
  initDocument(doc);
  const z = () => nextTopZ(doc);
  const elements: CanvasElement[] = [];

  elements.push(
    createTextElement({
      id: "demo-title",
      x: 80,
      y: 40,
      z: z(),
      text: "Product discovery workshop",
      width: 560,
      style: { fontSize: 40 },
    }),
    createStickyElement({
      id: "demo-s1",
      x: 96,
      y: 160,
      z: z(),
      text: "Users forget where they left off.\nMake resuming obvious.",
      style: { fill: "#FEF3C7" },
    }),
    createShapeElement("rectangle", {
      id: "demo-r1",
      x: 380,
      y: 180,
      z: z(),
      width: 220,
      height: 120,
      style: { fill: "#FFFFFF", stroke: "#1F2937", strokeWidth: 2.5 },
    }),
    createShapeElement("ellipse", {
      id: "demo-e1",
      x: 720,
      y: 160,
      z: z(),
      width: 200,
      height: 130,
      style: { fill: "#EEF2FF", stroke: "#4F46E5", strokeWidth: 2.5 },
    }),
    createShapeElement("diamond", {
      id: "demo-d1",
      x: 400,
      y: 400,
      z: z(),
      width: 180,
      height: 140,
      style: { fill: "#FEF9C3", stroke: "#D97706", strokeWidth: 2 },
    }),
    createStickyElement({
      id: "demo-s2",
      x: 720,
      y: 380,
      z: z(),
      text: "Ship the shared canvas first.\nPolish comes from real sessions.",
      style: { fill: "#DCFCE7" },
    }),
    createTextElement({
      id: "demo-r1-label",
      x: 420,
      y: 220,
      z: z(),
      text: "Landing page",
      width: 140,
      style: { fontSize: 20 },
    }),
    createTextElement({
      id: "demo-e1-label",
      x: 770,
      y: 205,
      z: z(),
      text: "Onboarding flow",
      width: 120,
      style: { fontSize: 18, textColor: "#4338CA" },
    }),
    createTextElement({
      id: "demo-d1-label",
      x: 445,
      y: 450,
      z: z(),
      text: "Resume where\nI left off?",
      width: 100,
      style: { fontSize: 16, textColor: "#78350F" },
    }),
    createConnectorElement({
      id: "demo-c1",
      z: z(),
      start: { elementId: "demo-r1", x: 600, y: 240 },
      end: { elementId: "demo-e1", x: 720, y: 225 },
    }),
    createConnectorElement({
      id: "demo-c2",
      z: z(),
      start: { elementId: "demo-s1", x: 270, y: 250 },
      end: { elementId: "demo-r1", x: 380, y: 240 },
      endArrow: true,
    }),
    createConnectorElement({
      id: "demo-c3",
      z: z(),
      start: { elementId: "demo-r1", x: 490, y: 300 },
      end: { elementId: "demo-d1", x: 490, y: 400 },
    }),
    createConnectorElement({
      id: "demo-c4",
      z: z(),
      start: { elementId: "demo-d1", x: 580, y: 470 },
      end: { elementId: "demo-s2", x: 720, y: 470 },
    }),
    createFreehandElement({
      id: "demo-f1",
      z: z(),
      points: [640, 520, 670, 500, 700, 522, 730, 498, 760, 516, 800, 500],
      style: { stroke: "#E11D48", strokeWidth: 3 },
    }),
  );
  createElements(doc, elements);

  const state = Buffer.from(Y.encodeStateAsUpdate(doc));

  const created = await db.transaction(async (tx) => {
    const wsRows = await tx
      .insert(workspaces)
      .values({ name: "Forma Demo", ownerId: user.id })
      .returning({ id: workspaces.id });
    const workspace = wsRows[0];
    if (!workspace) throw new Error("Failed to create workspace");
    await tx.insert(workspaceMembers).values({ workspaceId: workspace.id, userId: user.id, role: "owner" });
    const boardRows = await tx
      .insert(boards)
      .values({ workspaceId: workspace.id, createdBy: user.id, title: "Product discovery — demo" })
      .returning({ id: boards.id });
    const board = boardRows[0];
    if (!board) throw new Error("Failed to create board");
    await tx.insert(boardMembers).values({ boardId: board.id, userId: user.id, role: "owner" });
    await tx.insert(boardDocuments).values({ boardId: board.id, state, version: 1 });
    return { workspaceId: workspace.id, boardId: board.id };
  });

  const check = new Y.Doc();
  Y.applyUpdate(check, state);
  console.log(`Seeded ${materializeElements(check).length} elements.`);
  console.log(`Open: ${process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"}/boards/${created.boardId}`);
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
