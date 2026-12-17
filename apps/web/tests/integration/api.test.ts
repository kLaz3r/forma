import { beforeAll, describe, expect, it } from "vitest";
import * as Y from "yjs";
import { eq, and } from "drizzle-orm";
import { verifyCollabToken } from "@forma/collaboration/auth";
import { createElement, createShapeElement, createStickyElement } from "@forma/canvas-core";
import { boardDocuments, boardSnapshots, boards, workspaceMembers, workspaces } from "@forma/db";
import { getDb } from "@/lib/server/db";
import {
  GET as listWorkspaces,
  POST as createWorkspaceRoute,
} from "@/app/api/workspaces/route";
import {
  DELETE as deleteWorkspaceRoute,
  GET as getWorkspaceRoute,
  PATCH as patchWorkspaceRoute,
} from "@/app/api/workspaces/[id]/route";
import {
  GET as listBoardsRoute,
  POST as createBoardRoute,
} from "@/app/api/boards/route";
import {
  DELETE as deleteBoardRoute,
  GET as getBoardRoute,
  PATCH as patchBoardRoute,
} from "@/app/api/boards/[id]/route";
import { POST as collabTokenRoute } from "@/app/api/boards/[id]/collab-token/route";
import {
  GET as listMembersRoute,
  POST as inviteMemberRoute,
} from "@/app/api/boards/[id]/members/route";
import {
  DELETE as removeMemberRoute,
  PATCH as patchMemberRoute,
} from "@/app/api/boards/[id]/members/[userId]/route";
import {
  GET as listWorkspaceMembersRoute,
  POST as inviteWorkspaceMemberRoute,
} from "@/app/api/workspaces/[id]/members/route";
import { DELETE as removeWorkspaceMemberRoute } from "@/app/api/workspaces/[id]/members/[userId]/route";
import { GET as listSnapshotsRoute } from "@/app/api/boards/[id]/snapshots/route";
import { GET as getSnapshotRoute } from "@/app/api/boards/[id]/snapshots/[snapshotId]/route";
import { POST as restoreSnapshotRoute } from "@/app/api/boards/[id]/snapshots/[snapshotId]/restore/route";
import {
  call,
  expectErrorShape,
  resetDatabase,
  signUp,
  type TestUser,
} from "./helpers";

let alice: TestUser;
let bob: TestUser;
let carol: TestUser;
let dave: TestUser;

async function createWorkspace(user: TestUser, name: string): Promise<string> {
  const res = await call(createWorkspaceRoute, {
    method: "POST",
    path: "/api/workspaces",
    cookie: user.cookie,
    body: { name },
  });
  expect(res.status).toBe(201);
  return res.json.data.id as string;
}

async function createBoard(user: TestUser, workspaceId: string, title: string): Promise<string> {
  const res = await call(createBoardRoute, {
    method: "POST",
    path: "/api/boards",
    cookie: user.cookie,
    body: { workspaceId, title },
  });
  expect(res.status).toBe(201);
  return res.json.data.id as string;
}

async function invite(
  owner: TestUser,
  boardId: string,
  email: string,
  role: "editor" | "viewer",
) {
  return call(inviteMemberRoute, {
    method: "POST",
    path: `/api/boards/${boardId}/members`,
    cookie: owner.cookie,
    body: { email, role },
    params: { id: boardId },
  });
}

beforeAll(async () => {
  await resetDatabase();
  alice = await signUp("Alice Owner");
  bob = await signUp("Bob Collaborator");
  carol = await signUp("Carol WorkspaceMember");
  dave = await signUp("Dave Outsider");
});

describe("authentication requirements", () => {
  it("rejects unauthenticated access to every protected endpoint", async () => {
    expectErrorShape(
      await call(listWorkspaces, { path: "/api/workspaces" }),
      401,
      "UNAUTHORIZED",
    );
    expectErrorShape(
      await call(listBoardsRoute, { path: "/api/boards" }),
      401,
      "UNAUTHORIZED",
    );
    expectErrorShape(
      await call(createWorkspaceRoute, {
        method: "POST",
        path: "/api/workspaces",
        body: { name: "Nope" },
      }),
      401,
      "UNAUTHORIZED",
    );
    expectErrorShape(
      await call(getBoardRoute, {
        path: "/api/boards/11111111-1111-4111-8111-111111111111",
        params: { id: "11111111-1111-4111-8111-111111111111" },
      }),
      401,
      "UNAUTHORIZED",
    );
    expectErrorShape(
      await call(collabTokenRoute, {
        method: "POST",
        path: "/api/boards/11111111-1111-4111-8111-111111111111/collab-token",
        params: { id: "11111111-1111-4111-8111-111111111111" },
      }),
      401,
      "UNAUTHORIZED",
    );
  });

  it("rejects requests with a forged session cookie", async () => {
    expectErrorShape(
      await call(listWorkspaces, {
        path: "/api/workspaces",
        cookie: "better-auth.session_token=forged-token",
      }),
      401,
      "UNAUTHORIZED",
    );
  });

  it("validates credentials on sign-in and rejects wrong passwords", async () => {
    const { getAuth } = await import("@/lib/server/auth");
    const attempt = (password: string) =>
      getAuth().handler(
        new Request("http://localhost:3000/api/auth/sign-in/email", {
          method: "POST",
          headers: { "content-type": "application/json", origin: "http://localhost:3000" },
          body: JSON.stringify({ email: dave.email, password }),
        }),
      );

    const wrong = await attempt("definitely-not-the-password");
    expect(wrong.status).toBe(401);
    const wrongBody = (await wrong.json()) as { code?: string; message?: string };
    expect(typeof wrongBody.message).toBe("string");

    const ok = await attempt("correct-horse-battery");
    expect(ok.status).toBe(200);
    const cookies = ok.headers.getSetCookie();
    const session = cookies
      .map((entry) => entry.split(";")[0] ?? "")
      .find((entry) => entry.includes("session_token="));
    expect(session).toBeTruthy();
    const authed = await call(listWorkspaces, {
      path: "/api/workspaces",
      cookie: session ?? "",
    });
    expect(authed.status).toBe(200);
  });
});

describe("workspace management", () => {
  let aliceWorkspace: string;

  it("creates a workspace and makes the creator its owner", async () => {
    const res = await call(createWorkspaceRoute, {
      method: "POST",
      path: "/api/workspaces",
      cookie: alice.cookie,
      body: { name: "  Product Design  " },
    });
    expect(res.status).toBe(201);
    expect(res.json.data).toMatchObject({
      name: "Product Design",
      ownerId: alice.id,
      role: "owner",
      boardCount: 0,
      memberCount: 1,
    });
    aliceWorkspace = res.json.data.id;
  });

  it("isolates workspaces between users", async () => {
    const aliceList = await call(listWorkspaces, {
      path: "/api/workspaces",
      cookie: alice.cookie,
    });
    expect(aliceList.json.data.map((w: { id: string }) => w.id)).toContain(aliceWorkspace);

    const bobList = await call(listWorkspaces, {
      path: "/api/workspaces",
      cookie: bob.cookie,
    });
    expect(bobList.json.data).toHaveLength(0);

    expectErrorShape(
      await call(getWorkspaceRoute, {
        path: `/api/workspaces/${aliceWorkspace}`,
        cookie: bob.cookie,
        params: { id: aliceWorkspace },
      }),
      403,
      "FORBIDDEN",
    );
    expectErrorShape(
      await call(patchWorkspaceRoute, {
        method: "PATCH",
        path: `/api/workspaces/${aliceWorkspace}`,
        cookie: bob.cookie,
        body: { name: "Hijacked" },
        params: { id: aliceWorkspace },
      }),
      403,
      "FORBIDDEN",
    );
    expectErrorShape(
      await call(deleteWorkspaceRoute, {
        method: "DELETE",
        path: `/api/workspaces/${aliceWorkspace}`,
        cookie: bob.cookie,
        params: { id: aliceWorkspace },
      }),
      403,
      "FORBIDDEN",
    );
  });

  it("renames and validates workspace names", async () => {
    const renamed = await call(patchWorkspaceRoute, {
      method: "PATCH",
      path: `/api/workspaces/${aliceWorkspace}`,
      cookie: alice.cookie,
      body: { name: "Design Team" },
      params: { id: aliceWorkspace },
    });
    expect(renamed.status).toBe(200);
    expect(renamed.json.data.name).toBe("Design Team");

    const invalid = await call(patchWorkspaceRoute, {
      method: "PATCH",
      path: `/api/workspaces/${aliceWorkspace}`,
      cookie: alice.cookie,
      body: { name: "   " },
      params: { id: aliceWorkspace },
    });
    expectErrorShape(invalid, 422, "VALIDATION_ERROR");
    expect(invalid.json.error.details[0].path).toBe("name");

    const malformed = await call(patchWorkspaceRoute, {
      method: "PATCH",
      path: `/api/workspaces/${aliceWorkspace}`,
      cookie: alice.cookie,
      rawBody: "{not-json",
      params: { id: aliceWorkspace },
    });
    expectErrorShape(malformed, 400, "BAD_REQUEST");

    expectErrorShape(
      await call(getWorkspaceRoute, {
        path: "/api/workspaces/not-a-uuid",
        cookie: alice.cookie,
        params: { id: "not-a-uuid" },
      }),
      404,
      "NOT_FOUND",
    );
  });

  it("deletes a workspace and reports missing ones as 404", async () => {
    const temporary = await createWorkspace(alice, "Temporary");
    const removed = await call(deleteWorkspaceRoute, {
      method: "DELETE",
      path: `/api/workspaces/${temporary}`,
      cookie: alice.cookie,
      params: { id: temporary },
    });
    expect(removed.status).toBe(204);
    expectErrorShape(
      await call(getWorkspaceRoute, {
        path: `/api/workspaces/${temporary}`,
        cookie: alice.cookie,
        params: { id: temporary },
      }),
      404,
      "NOT_FOUND",
    );
  });

  it("treats workspace members as container members without access to others' boards", async () => {
    const db = getDb();
    await db
      .insert(workspaceMembers)
      .values({ workspaceId: aliceWorkspace, userId: carol.id, role: "member" });
    // Carol now sees the workspace and can create boards in it…
    const carolWorkspaces = await call(listWorkspaces, {
      path: "/api/workspaces",
      cookie: carol.cookie,
    });
    expect(carolWorkspaces.json.data).toHaveLength(1);
    expect(carolWorkspaces.json.data[0]).toMatchObject({
      id: aliceWorkspace,
      role: "member",
      boardCount: 0,
    });
    // …but she cannot rename or delete it.
    expectErrorShape(
      await call(patchWorkspaceRoute, {
        method: "PATCH",
        path: `/api/workspaces/${aliceWorkspace}`,
        cookie: carol.cookie,
        body: { name: "Carol's workspace" },
        params: { id: aliceWorkspace },
      }),
      403,
      "FORBIDDEN",
    );
  });
});

describe("board management and explicit sharing", () => {
  let workspaceId: string;
  let boardId: string;

  it("creates a board with an owner membership and an empty Yjs document", async () => {
    workspaceId = await createWorkspace(alice, "Alice's Studio");
    const res = await call(createBoardRoute, {
      method: "POST",
      path: "/api/boards",
      cookie: alice.cookie,
      body: { workspaceId, title: "  Q3 Roadmap  " },
    });
    expect(res.status).toBe(201);
    expect(res.json.data).toMatchObject({
      workspaceId,
      workspaceName: "Alice's Studio",
      title: "Q3 Roadmap",
      role: "owner",
      createdById: alice.id,
      createdByName: "Alice Owner",
      memberCount: 1,
    });
    boardId = res.json.data.id;

    const db = getDb();
    const docs = await db.select().from(boardDocuments).where(eq(boardDocuments.boardId, boardId));
    expect(docs).toHaveLength(1);
    expect(docs[0]?.version).toBe(0);
    expect(docs[0]?.state.byteLength).toBeGreaterThan(0);
  });

  it("requires workspace membership to create boards", async () => {
    expectErrorShape(
      await call(createBoardRoute, {
        method: "POST",
        path: "/api/boards",
        cookie: bob.cookie,
        body: { workspaceId, title: "Sneaky board" },
      }),
      403,
      "FORBIDDEN",
    );
    expectErrorShape(
      await call(createBoardRoute, {
        method: "POST",
        path: "/api/boards",
        cookie: alice.cookie,
        body: { workspaceId: "not-a-uuid", title: "Bad" },
      }),
      422,
      "VALIDATION_ERROR",
    );
    expectErrorShape(
      await call(createBoardRoute, {
        method: "POST",
        path: "/api/boards",
        cookie: alice.cookie,
        body: { workspaceId, title: "" },
      }),
      422,
      "VALIDATION_ERROR",
    );
    expectErrorShape(
      await call(createBoardRoute, {
        method: "POST",
        path: "/api/boards",
        cookie: alice.cookie,
        body: { workspaceId: "00000000-0000-4000-8000-000000000000", title: "Ghost workspace" },
      }),
      404,
      "NOT_FOUND",
    );
  });

  it("denies access to boards that were not explicitly shared", async () => {
    expectErrorShape(
      await call(getBoardRoute, {
        path: `/api/boards/${boardId}`,
        cookie: bob.cookie,
        params: { id: boardId },
      }),
      403,
      "FORBIDDEN",
    );
    expectErrorShape(
      await call(patchBoardRoute, {
        method: "PATCH",
        path: `/api/boards/${boardId}`,
        cookie: bob.cookie,
        body: { title: "Defaced" },
        params: { id: boardId },
      }),
      403,
      "FORBIDDEN",
    );
    expectErrorShape(
      await call(collabTokenRoute, {
        method: "POST",
        path: `/api/boards/${boardId}/collab-token`,
        cookie: bob.cookie,
        params: { id: boardId },
      }),
      403,
      "FORBIDDEN",
    );
    expectErrorShape(
      await call(listBoardsRoute, {
        path: `/api/boards?workspaceId=${workspaceId}`,
        cookie: bob.cookie,
      }),
      403,
      "FORBIDDEN",
    );
    const bobBoards = await call(listBoardsRoute, {
      path: "/api/boards",
      cookie: bob.cookie,
    });
    expect(bobBoards.status).toBe(200);
    expect(bobBoards.json.data).toHaveLength(0);

    expectErrorShape(
      await call(getBoardRoute, {
        path: "/api/boards/00000000-0000-4000-8000-000000000000",
        cookie: alice.cookie,
        params: { id: "00000000-0000-4000-8000-000000000000" },
      }),
      404,
      "NOT_FOUND",
    );
  });

  it("lets owners invite registered users by email and validates the request", async () => {
    const invited = await invite(alice, boardId, bob.email, "editor");
    expect(invited.status).toBe(201);
    expect(invited.json.data).toMatchObject({
      userId: bob.id,
      email: bob.email,
      role: "editor",
    });

    expectErrorShape(await invite(alice, boardId, bob.email, "editor"), 409, "CONFLICT");
    expectErrorShape(
      await invite(alice, boardId, "nobody@example.com", "editor"),
      404,
      "NOT_FOUND",
    );
    expectErrorShape(
      await call(inviteMemberRoute, {
        method: "POST",
        path: `/api/boards/${boardId}/members`,
        cookie: alice.cookie,
        body: { email: dave.email, role: "owner" },
        params: { id: boardId },
      }),
      422,
      "VALIDATION_ERROR",
    );
    // invited users cannot invite others
    expectErrorShape(await invite(bob, boardId, dave.email, "viewer"), 403, "FORBIDDEN");
  });

  it("grants editors edit rights but not member management", async () => {
    const detail = await call(getBoardRoute, {
      path: `/api/boards/${boardId}`,
      cookie: bob.cookie,
      params: { id: boardId },
    });
    expect(detail.status).toBe(200);
    expect(detail.json.data).toMatchObject({ id: boardId, role: "editor", memberCount: 2 });

    const bobBoards = await call(listBoardsRoute, {
      path: "/api/boards",
      cookie: bob.cookie,
    });
    expect(bobBoards.json.data).toHaveLength(1);
    expect(bobBoards.json.pagination).toMatchObject({ page: 1, total: 1, totalPages: 1 });

    const renamed = await call(patchBoardRoute, {
      method: "PATCH",
      path: `/api/boards/${boardId}`,
      cookie: bob.cookie,
      body: { title: "Q3 Roadmap (edited)" },
      params: { id: boardId },
    });
    expect(renamed.status).toBe(200);
    expect(renamed.json.data.title).toBe("Q3 Roadmap (edited)");

    expectErrorShape(await invite(bob, boardId, dave.email, "viewer"), 403, "FORBIDDEN");
    expectErrorShape(
      await call(patchMemberRoute, {
        method: "PATCH",
        path: `/api/boards/${boardId}/members/${alice.id}`,
        cookie: bob.cookie,
        body: { role: "viewer" },
        params: { id: boardId, userId: alice.id },
      }),
      403,
      "FORBIDDEN",
    );
    expectErrorShape(
      await call(removeMemberRoute, {
        method: "DELETE",
        path: `/api/boards/${boardId}/members/${alice.id}`,
        cookie: bob.cookie,
        params: { id: boardId, userId: alice.id },
      }),
      403,
      "FORBIDDEN",
    );
    expectErrorShape(
      await call(deleteBoardRoute, {
        method: "DELETE",
        path: `/api/boards/${boardId}`,
        cookie: bob.cookie,
        params: { id: boardId },
      }),
      403,
      "FORBIDDEN",
    );
  });

  it("mints board-scoped collaboration tokens for members and rejects outsiders", async () => {
    const res = await call(collabTokenRoute, {
      method: "POST",
      path: `/api/boards/${boardId}/collab-token`,
      cookie: bob.cookie,
      params: { id: boardId },
    });
    expect(res.status).toBe(200);
    const data = res.json.data;
    expect(data).toMatchObject({
      boardId,
      expiresIn: 60,
      role: "editor",
      user: { id: bob.id, email: bob.email },
    });
    const verified = await verifyCollabToken(data.token, process.env.COLLAB_JWT_SECRET ?? "");
    expect(verified.ok).toBe(true);
    if (verified.ok) {
      expect(verified.claims).toMatchObject({ sub: bob.id, boardId, email: bob.email });
    }

    expectErrorShape(
      await call(collabTokenRoute, {
        method: "POST",
        path: `/api/boards/${boardId}/collab-token`,
        cookie: dave.cookie,
        params: { id: boardId },
      }),
      403,
      "FORBIDDEN",
    );
  });

  it("downgrades a member to viewer and restricts edits accordingly", async () => {
    const updated = await call(patchMemberRoute, {
      method: "PATCH",
      path: `/api/boards/${boardId}/members/${bob.id}`,
      cookie: alice.cookie,
      body: { role: "viewer" },
      params: { id: boardId, userId: bob.id },
    });
    expect(updated.status).toBe(200);
    expect(updated.json.data).toMatchObject({ userId: bob.id, role: "viewer" });

    expectErrorShape(
      await call(patchBoardRoute, {
        method: "PATCH",
        path: `/api/boards/${boardId}`,
        cookie: bob.cookie,
        body: { title: "Viewer edit" },
        params: { id: boardId },
      }),
      403,
      "FORBIDDEN",
    );
    // viewers can still read metadata, members and mint read-only collab tokens
    const members = await call(listMembersRoute, {
      path: `/api/boards/${boardId}/members`,
      cookie: bob.cookie,
      params: { id: boardId },
    });
    expect(members.status).toBe(200);
    expect(members.json.data.map((m: { role: string }) => m.role)).toEqual(["owner", "viewer"]);

    const token = await call(collabTokenRoute, {
      method: "POST",
      path: `/api/boards/${boardId}/collab-token`,
      cookie: bob.cookie,
      params: { id: boardId },
    });
    expect(token.status).toBe(200);
    expect(token.json.data.role).toBe("viewer");

    expectErrorShape(
      await call(patchMemberRoute, {
        method: "PATCH",
        path: `/api/boards/${boardId}/members/${bob.id}`,
        cookie: alice.cookie,
        body: { role: "admin" },
        params: { id: boardId, userId: bob.id },
      }),
      422,
      "VALIDATION_ERROR",
    );
    expectErrorShape(
      await call(patchMemberRoute, {
        method: "PATCH",
        path: `/api/boards/${boardId}/members/${dave.id}`,
        cookie: alice.cookie,
        body: { role: "editor" },
        params: { id: boardId, userId: dave.id },
      }),
      404,
      "NOT_FOUND",
    );
  });

  it("removes members and immediately revokes their access", async () => {
    const removed = await call(removeMemberRoute, {
      method: "DELETE",
      path: `/api/boards/${boardId}/members/${bob.id}`,
      cookie: alice.cookie,
      params: { id: boardId, userId: bob.id },
    });
    expect(removed.status).toBe(204);
    expectErrorShape(
      await call(getBoardRoute, {
        path: `/api/boards/${boardId}`,
        cookie: bob.cookie,
        params: { id: boardId },
      }),
      403,
      "FORBIDDEN",
    );
    expectErrorShape(
      await call(collabTokenRoute, {
        method: "POST",
        path: `/api/boards/${boardId}/collab-token`,
        cookie: bob.cookie,
        params: { id: boardId },
      }),
      403,
      "FORBIDDEN",
    );
    expectErrorShape(
      await call(removeMemberRoute, {
        method: "DELETE",
        path: `/api/boards/${boardId}/members/${bob.id}`,
        cookie: alice.cookie,
        params: { id: boardId, userId: bob.id },
      }),
      404,
      "NOT_FOUND",
    );
  });

  it("gives the workspace owner implicit owner access to members' boards", async () => {
    // Carol is a workspace member of "Design Team" (Alice's workspace).
    const carolBoards = await call(listBoardsRoute, {
      path: "/api/boards",
      cookie: carol.cookie,
    });
    expect(carolBoards.status).toBe(200);
    const designTeam = await call(listWorkspaces, {
      path: "/api/workspaces",
      cookie: carol.cookie,
    });
    const ws = designTeam.json.data[0];
    const carolBoardId = await createBoard(carol, ws.id, "Carol's Board");
    const aliceBoardId = await createBoard(alice, ws.id, "Alice's Board");

    // Carol sees only her own board in the workspace listing.
    const carolInWs = await call(listBoardsRoute, {
      path: `/api/boards?workspaceId=${ws.id}`,
      cookie: carol.cookie,
    });
    expect(carolInWs.status).toBe(200);
    expect(carolInWs.json.data.map((b: { id: string }) => b.id)).toEqual([carolBoardId]);

    // Alice (workspace owner) sees both boards and has owner rights on Carol's.
    const aliceInWs = await call(listBoardsRoute, {
      path: `/api/boards?workspaceId=${ws.id}`,
      cookie: alice.cookie,
    });
    expect(aliceInWs.json.data.map((b: { id: string }) => b.id).sort()).toEqual(
      [carolBoardId, aliceBoardId].sort(),
    );
    const aliceOnCarolBoard = await call(getBoardRoute, {
      path: `/api/boards/${carolBoardId}`,
      cookie: alice.cookie,
      params: { id: carolBoardId },
    });
    expect(aliceOnCarolBoard.json.data.role).toBe("owner");

    // The implicit workspace owner appears in the member list and is protected.
    const members = await call(listMembersRoute, {
      path: `/api/boards/${carolBoardId}/members`,
      cookie: carol.cookie,
      params: { id: carolBoardId },
    });
    expect(members.json.data[0]).toMatchObject({
      userId: alice.id,
      role: "owner",
      implicit: true,
    });
    expect(members.json.data[1]).toMatchObject({ userId: carol.id, role: "owner" });
    expectErrorShape(
      await call(patchMemberRoute, {
        method: "PATCH",
        path: `/api/boards/${carolBoardId}/members/${alice.id}`,
        cookie: carol.cookie,
        body: { role: "viewer" },
        params: { id: carolBoardId, userId: alice.id },
      }),
      409,
      "CONFLICT",
    );
    expectErrorShape(
      await call(removeMemberRoute, {
        method: "DELETE",
        path: `/api/boards/${carolBoardId}/members/${alice.id}`,
        cookie: carol.cookie,
        params: { id: carolBoardId, userId: alice.id },
      }),
      409,
      "CONFLICT",
    );
    // Workspace count reflects only boards the caller can open.
    const aliceWs = (await call(listWorkspaces, { path: "/api/workspaces", cookie: alice.cookie })).json.data.find(
      (w: { id: string }) => w.id === ws.id,
    );
    expect(aliceWs.boardCount).toBe(2);
    expect(aliceWs.memberCount).toBe(2);
  });

  it("deletes a board with its document, snapshots and memberships", async () => {
    const db = getDb();
    const wsId = await createWorkspace(alice, "Cleanup");
    const id = await createBoard(alice, wsId, "Disposable");
    await invite(alice, id, bob.email, "viewer");
    await db.insert(boardSnapshots).values({
      boardId: id,
      state: Buffer.from([0, 0]),
      version: 1,
    });

    expectErrorShape(
      await call(deleteBoardRoute, {
        method: "DELETE",
        path: `/api/boards/${id}`,
        cookie: bob.cookie,
        params: { id },
      }),
      403,
      "FORBIDDEN",
    );
    const removed = await call(deleteBoardRoute, {
      method: "DELETE",
      path: `/api/boards/${id}`,
      cookie: alice.cookie,
      params: { id },
    });
    expect(removed.status).toBe(204);
    expect((await db.select().from(boards).where(eq(boards.id, id))).length).toBe(0);
    expect((await db.select().from(boardDocuments).where(eq(boardDocuments.boardId, id))).length).toBe(0);
    expect((await db.select().from(boardSnapshots).where(eq(boardSnapshots.boardId, id))).length).toBe(0);
    expectErrorShape(
      await call(getBoardRoute, {
        path: `/api/boards/${id}`,
        cookie: alice.cookie,
        params: { id },
      }),
      404,
      "NOT_FOUND",
    );
  });

  it("deleting a workspace cascades to its boards and documents", async () => {
    const db = getDb();
    const wsId = await createWorkspace(alice, "Doomed workspace");
    const id = await createBoard(alice, wsId, "Doomed board");
    const removed = await call(deleteWorkspaceRoute, {
      method: "DELETE",
      path: `/api/workspaces/${wsId}`,
      cookie: alice.cookie,
      params: { id: wsId },
    });
    expect(removed.status).toBe(204);
    expect((await db.select().from(boards).where(eq(boards.id, id))).length).toBe(0);
    expect((await db.select().from(boardDocuments).where(eq(boardDocuments.boardId, id))).length).toBe(0);
    const remaining = await db
      .select()
      .from(workspaces)
      .where(and(eq(workspaces.id, wsId), eq(workspaces.ownerId, alice.id)));
    expect(remaining).toHaveLength(0);
  });

  it("paginates board listings newest-activity first", async () => {
    const wsId = await createWorkspace(alice, "Pagination");
    const created: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      created.push(await createBoard(alice, wsId, `Board ${i + 1}`));
    }
    const page1 = await call(listBoardsRoute, {
      path: `/api/boards?workspaceId=${wsId}&page=1&limit=2`,
      cookie: alice.cookie,
    });
    expect(page1.status).toBe(200);
    expect(page1.json.pagination).toEqual({ page: 1, limit: 2, total: 5, totalPages: 3 });
    expect(page1.json.data).toHaveLength(2);
    const page3 = await call(listBoardsRoute, {
      path: `/api/boards?workspaceId=${wsId}&page=3&limit=2`,
      cookie: alice.cookie,
    });
    expect(page3.json.data).toHaveLength(1);
    const allIds = [...page1.json.data, ...page3.json.data].map((b: { id: string }) => b.id);
    expect(new Set(allIds).size).toBe(3);

    expectErrorShape(
      await call(listBoardsRoute, {
        path: "/api/boards?limit=500",
        cookie: alice.cookie,
      }),
      422,
      "VALIDATION_ERROR",
    );
  });
});

describe("workspace membership management", () => {
  let wsId: string;

  beforeAll(async () => {
    wsId = await createWorkspace(alice, "Members Test Workspace");
  });

  it("lists the owner and lets the owner add existing users by email", async () => {
    const initial = await call(listWorkspaceMembersRoute, {
      path: `/api/workspaces/${wsId}/members`,
      cookie: alice.cookie,
      params: { id: wsId },
    });
    expect(initial.status).toBe(200);
    expect(initial.json.data).toHaveLength(1);
    expect(initial.json.data[0]).toMatchObject({
      userId: alice.id,
      email: alice.email,
      role: "owner",
      implicit: true,
    });

    expectErrorShape(
      await call(listWorkspaceMembersRoute, {
        path: `/api/workspaces/${wsId}/members`,
        cookie: bob.cookie,
        params: { id: wsId },
      }),
      403,
      "FORBIDDEN",
    );

    const added = await call(inviteWorkspaceMemberRoute, {
      method: "POST",
      path: `/api/workspaces/${wsId}/members`,
      cookie: alice.cookie,
      body: { email: bob.email },
      params: { id: wsId },
    });
    expect(added.status).toBe(201);
    expect(added.json.data).toMatchObject({
      userId: bob.id,
      email: bob.email,
      role: "member",
    });

    expectErrorShape(
      await call(inviteWorkspaceMemberRoute, {
        method: "POST",
        path: `/api/workspaces/${wsId}/members`,
        cookie: alice.cookie,
        body: { email: bob.email },
        params: { id: wsId },
      }),
      409,
      "CONFLICT",
    );
    expectErrorShape(
      await call(inviteWorkspaceMemberRoute, {
        method: "POST",
        path: `/api/workspaces/${wsId}/members`,
        cookie: alice.cookie,
        body: { email: alice.email },
        params: { id: wsId },
      }),
      409,
      "CONFLICT",
    );
    expectErrorShape(
      await call(inviteWorkspaceMemberRoute, {
        method: "POST",
        path: `/api/workspaces/${wsId}/members`,
        cookie: alice.cookie,
        body: { email: "nobody@example.com" },
        params: { id: wsId },
      }),
      404,
      "NOT_FOUND",
    );
    expectErrorShape(
      await call(inviteWorkspaceMemberRoute, {
        method: "POST",
        path: `/api/workspaces/${wsId}/members`,
        cookie: alice.cookie,
        body: { email: "not-an-email" },
        params: { id: wsId },
      }),
      422,
      "VALIDATION_ERROR",
    );
  });

  it("lets members see the workspace and create boards but not manage members", async () => {
    const list = await call(listWorkspaceMembersRoute, {
      path: `/api/workspaces/${wsId}/members`,
      cookie: bob.cookie,
      params: { id: wsId },
    });
    expect(list.status).toBe(200);
    expect(list.json.data.map((member: { userId: string; role: string }) => [member.userId, member.role])).toEqual([
      [alice.id, "owner"],
      [bob.id, "member"],
    ]);

    const bobWorkspaces = await call(listWorkspaces, {
      path: "/api/workspaces",
      cookie: bob.cookie,
    });
    const workspace = bobWorkspaces.json.data.find((entry: { id: string }) => entry.id === wsId);
    expect(workspace).toMatchObject({ id: wsId, role: "member", memberCount: 2 });

    const aliceWorkspaces = await call(listWorkspaces, {
      path: "/api/workspaces",
      cookie: alice.cookie,
    });
    const aliceView = aliceWorkspaces.json.data.find((entry: { id: string }) => entry.id === wsId);
    expect(aliceView).toMatchObject({ memberCount: 2 });

    expectErrorShape(
      await call(inviteWorkspaceMemberRoute, {
        method: "POST",
        path: `/api/workspaces/${wsId}/members`,
        cookie: bob.cookie,
        body: { email: carol.email },
        params: { id: wsId },
      }),
      403,
      "FORBIDDEN",
    );
    expectErrorShape(
      await call(removeWorkspaceMemberRoute, {
        method: "DELETE",
        path: `/api/workspaces/${wsId}/members/${alice.id}`,
        cookie: bob.cookie,
        params: { id: wsId, userId: alice.id },
      }),
      403,
      "FORBIDDEN",
    );

    const board = await call(createBoardRoute, {
      method: "POST",
      path: "/api/boards",
      cookie: bob.cookie,
      body: { workspaceId: wsId, title: "Bob's workspace board" },
    });
    expect(board.status).toBe(201);
    expect(board.json.data).toMatchObject({ workspaceId: wsId, role: "owner" });
  });

  it("removes members and protects the workspace owner", async () => {
    expectErrorShape(
      await call(removeWorkspaceMemberRoute, {
        method: "DELETE",
        path: `/api/workspaces/${wsId}/members/${alice.id}`,
        cookie: alice.cookie,
        params: { id: wsId, userId: alice.id },
      }),
      409,
      "CONFLICT",
    );

    const removed = await call(removeWorkspaceMemberRoute, {
      method: "DELETE",
      path: `/api/workspaces/${wsId}/members/${bob.id}`,
      cookie: alice.cookie,
      params: { id: wsId, userId: bob.id },
    });
    expect(removed.status).toBe(204);

    expectErrorShape(
      await call(removeWorkspaceMemberRoute, {
        method: "DELETE",
        path: `/api/workspaces/${wsId}/members/${bob.id}`,
        cookie: alice.cookie,
        params: { id: wsId, userId: bob.id },
      }),
      404,
      "NOT_FOUND",
    );
    expectErrorShape(
      await call(listWorkspaceMembersRoute, {
        path: `/api/workspaces/${wsId}/members`,
        cookie: bob.cookie,
        params: { id: wsId },
      }),
      403,
      "FORBIDDEN",
    );
    const bobWorkspaces = await call(listWorkspaces, {
      path: "/api/workspaces",
      cookie: bob.cookie,
    });
    expect(bobWorkspaces.json.data.find((entry: { id: string }) => entry.id === wsId)).toBeUndefined();
  });
});

describe("board version history", () => {
  let workspaceId: string;
  let boardId: string;
  let oldSnapshotId: string;
  let newSnapshotId: string;
  let currentState: Uint8Array;

  beforeAll(async () => {
    workspaceId = await createWorkspace(alice, "Version History Workspace");
    boardId = await createBoard(alice, workspaceId, "Versioned board");

    const oldDoc = new Y.Doc();
    createElement(oldDoc, createShapeElement("rectangle", { id: "old-rect", x: 10, y: 20, z: "a0" }));
    createElement(oldDoc, createStickyElement({ id: "old-note", z: "a1", x: 0, y: 0, text: "hello" }));
    const oldState = Y.encodeStateAsUpdate(oldDoc);
    oldDoc.destroy();

    const newDoc = new Y.Doc();
    createElement(newDoc, createShapeElement("ellipse", { id: "new-ellipse", x: 50, y: 60, z: "a0" }));
    const newState = Y.encodeStateAsUpdate(newDoc);
    newDoc.destroy();

    const currentDoc = new Y.Doc();
    createElement(currentDoc, createShapeElement("rectangle", { id: "current-rect", x: 1, y: 2, z: "a0" }));
    currentState = Y.encodeStateAsUpdate(currentDoc);
    currentDoc.destroy();

    const db = getDb();
    const oldInserted = await db
      .insert(boardSnapshots)
      .values({
        boardId,
        state: Buffer.from(oldState),
        version: 5,
        createdAt: new Date("2026-01-01T10:00:00.000Z"),
      })
      .returning({ id: boardSnapshots.id });
    oldSnapshotId = oldInserted[0]!.id;
    const newInserted = await db
      .insert(boardSnapshots)
      .values({
        boardId,
        state: Buffer.from(newState),
        version: 9,
        createdAt: new Date("2026-01-02T10:00:00.000Z"),
      })
      .returning({ id: boardSnapshots.id });
    newSnapshotId = newInserted[0]!.id;
    await db
      .update(boardDocuments)
      .set({ state: Buffer.from(currentState), version: 7 })
      .where(eq(boardDocuments.boardId, boardId));
  });

  it("lists snapshots newest first for members and rejects outsiders", async () => {
    const invited = await invite(alice, boardId, bob.email, "viewer");
    expect(invited.status).toBe(201);

    const list = await call(listSnapshotsRoute, {
      path: `/api/boards/${boardId}/snapshots`,
      cookie: bob.cookie,
      params: { id: boardId },
    });
    expect(list.status).toBe(200);
    expect(list.json.data).toEqual([
      { id: newSnapshotId, version: 9, createdAt: "2026-01-02T10:00:00.000Z" },
      { id: oldSnapshotId, version: 5, createdAt: "2026-01-01T10:00:00.000Z" },
    ]);

    expectErrorShape(
      await call(listSnapshotsRoute, {
        path: `/api/boards/${boardId}/snapshots`,
        cookie: dave.cookie,
        params: { id: boardId },
      }),
      403,
      "FORBIDDEN",
    );
    expectErrorShape(
      await call(listSnapshotsRoute, {
        path: `/api/boards/${boardId}/snapshots`,
        params: { id: boardId },
      }),
      401,
      "UNAUTHORIZED",
    );
  });

  it("returns snapshot contents for preview", async () => {
    const detail = await call(getSnapshotRoute, {
      path: `/api/boards/${boardId}/snapshots/${oldSnapshotId}`,
      cookie: bob.cookie,
      params: { id: boardId, snapshotId: oldSnapshotId },
    });
    expect(detail.status).toBe(200);
    expect(detail.json.data.snapshot).toEqual({
      id: oldSnapshotId,
      version: 5,
      createdAt: "2026-01-01T10:00:00.000Z",
    });
    expect(detail.json.data.elements.map((element: { id: string }) => element.id)).toEqual([
      "old-rect",
      "old-note",
    ]);
    expect(detail.json.data.elements[0]).toMatchObject({ type: "rectangle", x: 10, y: 20 });

    const missing = "00000000-0000-4000-8000-000000000001";
    expectErrorShape(
      await call(getSnapshotRoute, {
        path: `/api/boards/${boardId}/snapshots/${missing}`,
        cookie: bob.cookie,
        params: { id: boardId, snapshotId: missing },
      }),
      404,
      "NOT_FOUND",
    );
    const otherBoard = await createBoard(alice, workspaceId, "Other board");
    expectErrorShape(
      await call(getSnapshotRoute, {
        path: `/api/boards/${otherBoard}/snapshots/${oldSnapshotId}`,
        cookie: alice.cookie,
        params: { id: otherBoard, snapshotId: oldSnapshotId },
      }),
      404,
      "NOT_FOUND",
    );
  });

  it("restores snapshots for editors and owners and saves the current state first", async () => {
    expectErrorShape(
      await call(restoreSnapshotRoute, {
        method: "POST",
        path: `/api/boards/${boardId}/snapshots/${oldSnapshotId}/restore`,
        cookie: bob.cookie,
        params: { id: boardId, snapshotId: oldSnapshotId },
      }),
      403,
      "FORBIDDEN",
    );
    expectErrorShape(
      await call(restoreSnapshotRoute, {
        method: "POST",
        path: `/api/boards/${boardId}/snapshots/${oldSnapshotId}/restore`,
        cookie: dave.cookie,
        params: { id: boardId, snapshotId: oldSnapshotId },
      }),
      403,
      "FORBIDDEN",
    );

    const restored = await call(restoreSnapshotRoute, {
      method: "POST",
      path: `/api/boards/${boardId}/snapshots/${oldSnapshotId}/restore`,
      cookie: alice.cookie,
      params: { id: boardId, snapshotId: oldSnapshotId },
    });
    expect(restored.status).toBe(200);
    expect(restored.json.data.snapshot).toMatchObject({ id: oldSnapshotId, version: 5 });
    expect(restored.json.data.elements.map((element: { id: string }) => element.id)).toEqual([
      "old-rect",
      "old-note",
    ]);

    const db = getDb();
    const rows = await db
      .select()
      .from(boardSnapshots)
      .where(eq(boardSnapshots.boardId, boardId));
    const safety = rows.find(
      (row) => row.version === 7 && Buffer.compare(Buffer.from(row.state), Buffer.from(currentState)) === 0,
    );
    expect(safety).toBeDefined();
    expect(rows).toHaveLength(3);
  });

  it("reports unreadable snapshot data as a validation error", async () => {
    const db = getDb();
    const inserted = await db
      .insert(boardSnapshots)
      .values({ boardId, state: Buffer.from([1, 2, 3]), version: 11 })
      .returning({ id: boardSnapshots.id });
    const corruptId = inserted[0]!.id;
    expectErrorShape(
      await call(getSnapshotRoute, {
        path: `/api/boards/${boardId}/snapshots/${corruptId}`,
        cookie: alice.cookie,
        params: { id: boardId, snapshotId: corruptId },
      }),
      422,
      "VALIDATION_ERROR",
    );
    expectErrorShape(
      await call(restoreSnapshotRoute, {
        method: "POST",
        path: `/api/boards/${boardId}/snapshots/${corruptId}/restore`,
        cookie: alice.cookie,
        params: { id: boardId, snapshotId: corruptId },
      }),
      422,
      "VALIDATION_ERROR",
    );
  });
});
