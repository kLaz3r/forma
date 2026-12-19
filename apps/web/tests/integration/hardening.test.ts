import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { boards, emailNotifications, users, workspaceActivity, workspaces } from "@forma/db";
import { getAuth } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { LIMITS } from "@forma/shared";
import { POST as createWorkspaceRoute } from "@/app/api/workspaces/route";
import { PATCH as renameWorkspaceRoute } from "@/app/api/workspaces/[id]/route";
import { GET as listActivityRoute } from "@/app/api/workspaces/[id]/activity/route";
import { POST as createBoardRoute } from "@/app/api/boards/route";
import { POST as inviteWorkspaceMemberRoute } from "@/app/api/workspaces/[id]/members/route";
import { GET as healthRoute } from "@/app/api/health/route";
import { BASE_URL, call, expectErrorShape, resetDatabase, signUp, type TestUser } from "./helpers";

let alice: TestUser;
let bob: TestUser;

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

async function authRequest(
  path: string,
  init: { method?: string; cookie?: string; body?: unknown; query?: string } = {},
): Promise<Response> {
  const headers: Record<string, string> = { origin: BASE_URL };
  if (init.cookie) headers.cookie = init.cookie;
  if (init.body !== undefined) headers["content-type"] = "application/json";
  return getAuth().handler(
    new Request(`${BASE_URL}/api/auth${path}${init.query ?? ""}`, {
      method: init.method ?? (init.body !== undefined ? "POST" : "GET"),
      headers,
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
    }),
  );
}

beforeAll(async () => {
  await resetDatabase();
  alice = await signUp("Alice Hardening");
  bob = await signUp("Bob Hardening");
});

describe("observability endpoints", () => {
  it("reports health with database status", async () => {
    const response = await healthRoute();
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      status: string;
      checks: { database: { ok: boolean } };
    };
    expect(body.status).toBe("ok");
    expect(body.checks.database.ok).toBe(true);
  });

  it("records worker requests in the audit log and restricts it to owners", async () => {
    const workspaceId = await createWorkspace(alice, "Audit Studio");
    const renamed = await call(renameWorkspaceRoute, {
      method: "PATCH",
      path: `/api/workspaces/${workspaceId}`,
      cookie: alice.cookie,
      params: { id: workspaceId },
      body: { name: "Audit Studio v2" },
    });
    expect(renamed.status).toBe(200);
    const boardId = await createBoard(alice, workspaceId, "Audit Board");
    const invite = await call(inviteWorkspaceMemberRoute, {
      method: "POST",
      path: `/api/workspaces/${workspaceId}/members`,
      cookie: alice.cookie,
      params: { id: workspaceId },
      body: { email: bob.email },
    });
    expect(invite.status).toBe(201);

    const activity = await call(listActivityRoute, {
      path: `/api/workspaces/${workspaceId}/activity`,
      cookie: alice.cookie,
      params: { id: workspaceId },
    });
    expect(activity.status).toBe(200);
    const actions = (activity.json.data as Array<{ action: string; targetId: string | null }>).map(
      (entry) => entry.action,
    );
    expect(actions).toEqual(
      expect.arrayContaining([
        "workspace.created",
        "workspace.renamed",
        "board.created",
        "workspace.member_added",
      ]),
    );
    expect(activity.json.pagination.total).toBeGreaterThanOrEqual(4);

    // Members (non-owners) cannot read the audit log.
    expectErrorShape(
      await call(listActivityRoute, {
        path: `/api/workspaces/${workspaceId}/activity`,
        cookie: bob.cookie,
        params: { id: workspaceId },
      }),
      403,
      "FORBIDDEN",
    );
    const rows = await getDb()
      .select({ boardId: workspaceActivity.boardId })
      .from(workspaceActivity)
      .where(eq(workspaceActivity.targetId, boardId));
    expect(rows[0]?.boardId).toBe(boardId);
  });
});

describe("quotas", () => {
  it("enforces the per-workspace board quota", async () => {
    const workspaceId = await createWorkspace(alice, "Quota Studio");
    const db = getDb();
    const rows = Array.from({ length: LIMITS.maxBoardsPerWorkspace }, (_, index) => ({
      workspaceId,
      createdBy: alice.id,
      title: `Board ${index}`,
    }));
    await db.insert(boards).values(rows);
    const over = await call(createBoardRoute, {
      method: "POST",
      path: "/api/boards",
      cookie: alice.cookie,
      body: { workspaceId, title: "One too many" },
    });
    expectErrorShape(over, 409, "CONFLICT");
  });
});

describe("password reset, email verification and account deletion", () => {
  it("sends a verification email on sign-up and verifies the token", async () => {
    const db = getDb();
    const rows = await db
      .select()
      .from(emailNotifications)
      .where(eq(emailNotifications.recipient, bob.email));
    const verification = rows.find((row) => row.template === "email_verification");
    expect(verification).toBeDefined();
    const match = (verification?.body ?? "").match(/\/verify-email\?token=([A-Za-z0-9_.-]+)/);
    expect(match?.[1]).toBeTruthy();
    const response = await authRequest("/verify-email", {
      query: `?token=${encodeURIComponent(match?.[1] ?? "")}`,
    });
    expect(response.status).toBeLessThan(400);
    const userRows = await db
      .select({ emailVerified: users.emailVerified })
      .from(users)
      .where(eq(users.id, bob.id));
    expect(userRows[0]?.emailVerified).toBe(true);
  });

  it("supports requesting and completing a password reset", async () => {
    const response = await authRequest("/request-password-reset", {
      body: { email: alice.email, redirectTo: "/reset-password" },
    });
    expect(response.status).toBe(200);
    const db = getDb();
    const rows = await db
      .select()
      .from(emailNotifications)
      .where(eq(emailNotifications.recipient, alice.email));
    const reset = rows.find((row) => row.template === "password_reset");
    expect(reset).toBeDefined();
    const match = (reset?.body ?? "").match(/\/reset-password\?token=([A-Za-z0-9_-]+)/);
    expect(match?.[1]).toBeTruthy();

    const newPassword = "a-brand-new-password-123";
    const resetResponse = await authRequest("/reset-password", {
      body: { newPassword, token: match?.[1] },
    });
    expect(resetResponse.status).toBe(200);

    const signIn = await authRequest("/sign-in/email", {
      body: { email: alice.email, password: newPassword },
    });
    expect(signIn.status).toBe(200);
  });

  it("deletes owned workspaces, transfers boards in other workspaces, and removes the account", async () => {
    const db = getDb();
    const bobWorkspace = await createWorkspace(bob, "Bob Studio");
    const addAlice = await call(inviteWorkspaceMemberRoute, {
      method: "POST",
      path: `/api/workspaces/${bobWorkspace}/members`,
      cookie: bob.cookie,
      params: { id: bobWorkspace },
      body: { email: alice.email },
    });
    expect(addAlice.status).toBe(201);

    const transferredBoard = await createBoard(alice, bobWorkspace, "Alice's shared board");

    const aliceOwnWorkspace = await createWorkspace(alice, "Alice Private Studio");
    const ownedBoard = await createBoard(alice, aliceOwnWorkspace, "Alice owned board");

    const deleteResponse = await authRequest("/delete-user", {
      cookie: alice.cookie,
      body: { password: "a-brand-new-password-123" },
    });
    expect(deleteResponse.status).toBe(200);

    const userRows = await db.select().from(users).where(eq(users.id, alice.id));
    expect(userRows).toHaveLength(0);
    const ownedWorkspaces = await db
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, aliceOwnWorkspace));
    expect(ownedWorkspaces).toHaveLength(0);
    const ownedBoardRows = await db.select().from(boards).where(eq(boards.id, ownedBoard));
    expect(ownedBoardRows).toHaveLength(0);
    const transferredRows = await db
      .select({ createdBy: boards.createdBy })
      .from(boards)
      .where(eq(boards.id, transferredBoard));
    expect(transferredRows[0]?.createdBy).toBe(bob.id);
  });
});
