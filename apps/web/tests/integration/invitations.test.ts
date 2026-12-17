import { beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { emailNotifications, invitations } from "@forma/db";
import { getAuth } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import {
  GET as listReceivedInvitationsRoute,
} from "@/app/api/invitations/route";
import { POST as acceptByIdRoute } from "@/app/api/invitations/[id]/accept/route";
import { POST as rejectByIdRoute } from "@/app/api/invitations/[id]/reject/route";
import { POST as resendInvitationRoute } from "@/app/api/invitations/[id]/resend/route";
import { DELETE as revokeInvitationRoute } from "@/app/api/invitations/[id]/route";
import {
  GET as invitationTokenPreviewRoute,
  POST as invitationTokenResponseRoute,
} from "@/app/api/invitation-tokens/[token]/route";
import {
  GET as listBoardInvitationsRoute,
  POST as createBoardInvitationRoute,
} from "@/app/api/boards/[id]/invitations/route";
import {
  GET as listWorkspaceInvitationsRoute,
  POST as createWorkspaceInvitationRoute,
} from "@/app/api/workspaces/[id]/invitations/route";
import { POST as createWorkspaceRoute } from "@/app/api/workspaces/route";
import { POST as createBoardRoute } from "@/app/api/boards/route";
import { GET as listBoardMembersRoute } from "@/app/api/boards/[id]/members/route";
import { GET as listWorkspaceMembersRoute } from "@/app/api/workspaces/[id]/members/route";
import {
  BASE_URL,
  call,
  expectErrorShape,
  resetDatabase,
  signUp,
  type TestUser,
} from "./helpers";

async function signUpEmail(name: string, email: string): Promise<TestUser> {
  const response = await getAuth().handler(
    new Request(`${BASE_URL}/api/auth/sign-up/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: BASE_URL },
      body: JSON.stringify({ name, email, password: "correct-horse-battery" }),
    }),
  );
  if (!response.ok) throw new Error(`sign-up failed (${response.status}): ${await response.text()}`);
  const payload = (await response.json()) as { user: { id: string; name: string; email: string } };
  const cookies =
    typeof response.headers.getSetCookie === "function"
      ? response.headers.getSetCookie()
      : [response.headers.get("set-cookie") ?? ""];
  const sessionCookie = cookies
    .map((entry) => entry.split(";")[0] ?? "")
    .find((entry) => entry.includes("session_token="));
  if (!sessionCookie) throw new Error("sign-up did not return a session cookie");
  return { id: payload.user.id, name: payload.user.name, email: payload.user.email, cookie: sessionCookie };
}

let alice: TestUser;
let bob: TestUser;
let workspaceId: string;
let boardId: string;
let futureUser: TestUser;
let secondFuture: TestUser;

async function createInvitation(
  user: TestUser,
  scope: "board" | "workspace",
  email: string,
  extra: Record<string, unknown> = {},
) {
  const route = scope === "board" ? createBoardInvitationRoute : createWorkspaceInvitationRoute;
  const targetId = scope === "board" ? boardId : workspaceId;
  return call(route, {
    method: "POST",
    path: `/api/${scope === "board" ? "boards" : "workspaces"}/${targetId}/invitations`,
    cookie: user.cookie,
    body: { email, ...extra },
    params: { id: targetId },
  });
}

beforeAll(async () => {
  await resetDatabase();
  alice = await signUp("Alice Owner");
  bob = await signUp("Bob Member");
  const ws = await call(createWorkspaceRoute, {
    method: "POST",
    path: "/api/workspaces",
    cookie: alice.cookie,
    body: { name: "Invite Studio" },
  });
  workspaceId = ws.json.data.id as string;
  const board = await call(createBoardRoute, {
    method: "POST",
    path: "/api/boards",
    cookie: alice.cookie,
    body: { workspaceId, title: "Launch Board" },
  });
  boardId = board.json.data.id as string;
  futureUser = await signUpEmail("Future User", "future.invitee@example.com");
  secondFuture = await signUpEmail("Second User", "second.invitee@example.com");
});

describe("pending invitations", () => {
  it("creates pending email invitations for people without accounts and records email notifications", async () => {
    const res = await createInvitation(alice, "board", "brandnew@example.com", {
      role: "editor",
      expiresInDays: 7,
    });
    expect(res.status).toBe(201);
    expect(res.json.data).toMatchObject({
      scope: "board",
      boardId,
      targetName: "Launch Board",
      email: "brandnew@example.com",
      role: "editor",
      status: "pending",
    });
    expect(res.json.data.invitedByName).toBe("Alice Owner");
    expect(res.json.data.token).toBeTruthy();
    expect(res.json.data.inviteUrl).toContain("/invitation/");
    expect(["logged", "sent"]).toContain(res.json.data.emailStatus);
    expect(new Date(res.json.data.expiresAt).getTime()).toBeGreaterThan(Date.now());

    // No membership was created before acceptance.
    const members = await call(listBoardMembersRoute, {
      path: `/api/boards/${boardId}/members`,
      cookie: alice.cookie,
      params: { id: boardId },
    });
    expect(members.json.data.map((member: { email: string }) => member.email)).toEqual([
      alice.email,
    ]);

    const notifications = await getDb()
      .select()
      .from(emailNotifications)
      .where(eq(emailNotifications.recipient, "brandnew@example.com"));
    expect(notifications).toHaveLength(1);
    expect(notifications[0]).toMatchObject({
      subject: "Alice Owner invited you to board “Launch Board” on Forma",
      template: "invitation",
    });
    expect(notifications[0]?.body).toContain(res.json.data.inviteUrl);

    const duplicate = await createInvitation(alice, "board", "brandnew@example.com", {
      role: "editor",
    });
    expectErrorShape(duplicate, 409, "CONFLICT");
  });

  it("enforces owner permissions and validates invitation input", async () => {
    expectErrorShape(
      await createInvitation(bob, "board", "someone@example.com"),
      403,
      "FORBIDDEN",
    );
    expectErrorShape(
      await createInvitation(alice, "board", "not-an-email"),
      422,
      "VALIDATION_ERROR",
    );
    expectErrorShape(
      await call(createBoardInvitationRoute, {
        method: "POST",
        path: `/api/boards/${boardId}/invitations`,
        cookie: alice.cookie,
        body: { email: "person@example.com", role: "owner" },
        params: { id: boardId },
      }),
      422,
      "VALIDATION_ERROR",
    );
    expectErrorShape(
      await call(listBoardInvitationsRoute, {
        path: `/api/boards/${boardId}/invitations`,
        cookie: bob.cookie,
        params: { id: boardId },
      }),
      403,
      "FORBIDDEN",
    );
    expectErrorShape(await createInvitation(alice, "board", ""), 422, "VALIDATION_ERROR");
  });

  it("lets an invited user view, reject and then later accept an invitation", async () => {
    const preview = await call(invitationTokenPreviewRoute, {
      path: "/api/invitation-tokens/token",
      params: { token: "not-real" },
    });
    expect(preview.status).toBe(200);
    expect(preview.json.data).toBeNull();

    const created = await createInvitation(alice, "board", futureUser.email, {
      role: "editor",
    });
    expect(created.status).toBe(201);
    const invitationId = created.json.data.id as string;
    const token = created.json.data.token as string;

    const previewByToken = await call(invitationTokenPreviewRoute, {
      path: `/api/invitation-tokens/${token}`,
      params: { token },
    });
    expect(previewByToken.status).toBe(200);
    expect(previewByToken.json.data).toMatchObject({
      id: invitationId,
      targetName: "Launch Board",
      email: futureUser.email,
      status: "pending",
      inviterName: "Alice Owner",
    });

    const received = await call(listReceivedInvitationsRoute, {
      path: "/api/invitations",
      cookie: futureUser.cookie,
    });
    expect(received.status).toBe(200);
    expect(received.json.data.map((item: { id: string }) => item.id)).toContain(invitationId);
    const bobReceived = await call(listReceivedInvitationsRoute, {
      path: "/api/invitations",
      cookie: bob.cookie,
    });
    expect(bobReceived.json.data).toEqual([]);

    // Wrong signed-in account cannot respond.
    expectErrorShape(
      await call(acceptByIdRoute, {
        method: "POST",
        path: `/api/invitations/${invitationId}/accept`,
        cookie: bob.cookie,
        params: { id: invitationId },
      }),
      403,
      "FORBIDDEN",
    );

    const rejected = await call(rejectByIdRoute, {
      method: "POST",
      path: `/api/invitations/${invitationId}/reject`,
      cookie: futureUser.cookie,
      params: { id: invitationId },
    });
    expect(rejected.status).toBe(200);
    expect(rejected.json.data.invitation.status).toBe("rejected");
    expect(rejected.json.data.invitation.respondedByName).toBe("Future User");

    // Declined invitations cannot be accepted later.
    expectErrorShape(
      await call(invitationTokenResponseRoute, {
        method: "POST",
        path: `/api/invitation-tokens/${token}`,
        cookie: futureUser.cookie,
        params: { token },
        body: { action: "accept" },
      }),
      409,
      "CONFLICT",
    );

    const second = await createInvitation(alice, "board", futureUser.email, {
      role: "viewer",
    });
    expect(second.status).toBe(201);
    const accepted = await call(invitationTokenResponseRoute, {
      method: "POST",
      path: `/api/invitation-tokens/${second.json.data.token}`,
      cookie: futureUser.cookie,
      params: { token: second.json.data.token },
      body: { action: "accept" },
    });
    expect(accepted.status).toBe(200);
    expect(accepted.json.data).toMatchObject({
      boardId,
      invitation: { status: "accepted", respondedByName: "Future User" },
    });

    const members = await call(listBoardMembersRoute, {
      path: `/api/boards/${boardId}/members`,
      cookie: alice.cookie,
      params: { id: boardId },
    });
    expect(members.json.data.find((m: { email: string }) => m.email === futureUser.email)).toMatchObject({
      role: "viewer",
    });

    const notifications = await getDb()
      .select()
      .from(emailNotifications)
      .where(eq(emailNotifications.recipient, alice.email));
    expect(notifications.map((entry) => entry.template)).toEqual(
      expect.arrayContaining(["invitation_reject", "invitation_accept"]),
    );
  });

  it("tracks invitation status and supports resend, revoke and expiry", async () => {
    const created = await createInvitation(alice, "board", secondFuture.email, {
      role: "editor",
      expiresInDays: 1,
    });
    const id = created.json.data.id as string;
    expect(created.status).toBe(201);

    const resent = await call(resendInvitationRoute, {
      method: "POST",
      path: `/api/invitations/${id}/resend`,
      cookie: alice.cookie,
      params: { id },
      body: { expiresInDays: 14 },
    });
    expect(resent.status).toBe(200);
    expect(resent.json.data.resendCount).toBe(1);
    expect(resent.json.data.token).not.toBe(created.json.data.token);
    expect(resent.json.data.expiresAt).not.toBe(created.json.data.expiresAt);
    // Old token stops working after resend.
    const oldPreview = await call(invitationTokenPreviewRoute, {
      path: `/api/invitation-tokens/${created.json.data.token}`,
      params: { token: created.json.data.token },
    });
    expect(oldPreview.json.data).toBeNull();

    // Revoke pending invitation.
    expectErrorShape(
      await call(revokeInvitationRoute, {
        method: "DELETE",
        path: `/api/invitations/${id}`,
        cookie: secondFuture.cookie,
        params: { id },
      }),
      403,
      "FORBIDDEN",
    );
    const revoked = await call(revokeInvitationRoute, {
      method: "DELETE",
      path: `/api/invitations/${id}`,
      cookie: alice.cookie,
      params: { id },
    });
    expect(revoked.status).toBe(200);
    expect(revoked.json.data.status).toBe("revoked");

    const listed = await call(listBoardInvitationsRoute, {
      path: `/api/boards/${boardId}/invitations`,
      cookie: alice.cookie,
      params: { id: boardId },
    });
    const statuses = new Map(
      listed.json.data.map((item: { id: string; status: string }) => [item.id, item.status]),
    );
    expect(statuses.get(id)).toBe("revoked");
    expect(listed.json.data.some((item: { status: string }) => item.status === "accepted")).toBe(true);
    expect(listed.json.data.some((item: { status: string }) => item.status === "rejected")).toBe(true);

    // Expired invitations are marked and cannot be accepted.
    const expiring = await createInvitation(alice, "board", secondFuture.email, {
      role: "editor",
    });
    const expiringId = expiring.json.data.id as string;
    await getDb()
      .update(invitations)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(invitations.id, expiringId));
    expectErrorShape(
      await call(acceptByIdRoute, {
        method: "POST",
        path: `/api/invitations/${expiringId}/accept`,
        cookie: secondFuture.cookie,
        params: { id: expiringId },
      }),
      409,
      "CONFLICT",
    );
    const afterExpiry = await getDb()
      .select({ status: invitations.status })
      .from(invitations)
      .where(eq(invitations.id, expiringId));
    expect(afterExpiry[0]?.status).toBe("expired");
    const resentExpired = await call(resendInvitationRoute, {
      method: "POST",
      path: `/api/invitations/${expiringId}/resend`,
      cookie: alice.cookie,
      params: { id: expiringId },
      body: {},
    });
    expect(resentExpired.status).toBe(200);
    expect(resentExpired.json.data.status).toBe("pending");
  });

  it("supports workspace invitations through acceptance", async () => {
    const created = await createInvitation(alice, "workspace", secondFuture.email, {});
    expect(created.status).toBe(201);
    expect(created.json.data).toMatchObject({
      scope: "workspace",
      workspaceId,
      targetName: "Invite Studio",
      role: "member",
      status: "pending",
    });
    const accepted = await call(acceptByIdRoute, {
      method: "POST",
      path: `/api/invitations/${created.json.data.id}/accept`,
      cookie: secondFuture.cookie,
      params: { id: created.json.data.id },
    });
    expect(accepted.status).toBe(200);
    const members = await call(listWorkspaceMembersRoute, {
      path: `/api/workspaces/${workspaceId}/members`,
      cookie: alice.cookie,
      params: { id: workspaceId },
    });
    expect(
      members.json.data.find((m: { email: string }) => m.email === secondFuture.email),
    ).toMatchObject({ role: "member" });

    const listed = await call(listWorkspaceInvitationsRoute, {
      path: `/api/workspaces/${workspaceId}/invitations`,
      cookie: alice.cookie,
      params: { id: workspaceId },
    });
    expect(listed.status).toBe(200);
    expect(
      listed.json.data.find((item: { id: string }) => item.id === created.json.data.id),
    ).toMatchObject({ status: "accepted" });

    // Already a workspace member -> conflict.
    expectErrorShape(
      await createInvitation(alice, "workspace", secondFuture.email, {}),
      409,
      "CONFLICT",
    );

    const pending = await getDb()
      .select({ id: invitations.id })
      .from(invitations)
      .where(and(eq(invitations.workspaceId, workspaceId), eq(invitations.status, "pending")));
    expect(pending).toHaveLength(0);
  });
});
