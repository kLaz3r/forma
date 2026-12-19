import { describe, expect, it } from "vitest";
import { signCollabToken, verifyCollabToken } from "../src/auth/token";

const SECRET = "test-secret-that-is-long-enough-123456";
const OTHER_SECRET = "another-secret-that-is-long-enough-999";

const input = {
  userId: "user-1",
  boardId: "7c1c1a9e-2a1f-4a5b-9c2d-3f4b5a6c7d8e",
  name: "Ada Lovelace",
  email: "ada@example.com",
  avatarUrl: null,
};

describe("collaboration tokens", () => {
  it("signs and verifies a board-scoped token", async () => {
    const token = await signCollabToken(input, SECRET);
    const result = await verifyCollabToken(token, SECRET);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.claims).toMatchObject({
        sub: "user-1",
        boardId: input.boardId,
        name: "Ada Lovelace",
        email: "ada@example.com",
        avatarUrl: null,
        iss: "forma-web",
        aud: "forma-collab",
      });
      expect(result.claims.exp! - result.claims.iat!).toBe(60);
      // no role claim: permissions always come from the database
      expect("role" in result.claims).toBe(false);
    }
  });

  it("signs guest tokens bound to a guest invite link", async () => {
    const guestLinkId = "8d4f1c2b-3e6a-4f9b-a1c2-7d8e9f0a1b2c";
    const token = await signCollabToken(
      {
        ...input,
        email: "",
        name: "Guesty",
        guestLinkId,
      },
      SECRET,
    );
    const result = await verifyCollabToken(token, SECRET);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.claims).toMatchObject({
        sub: "user-1",
        boardId: input.boardId,
        name: "Guesty",
        email: "",
        kind: "guest",
        guestLinkId,
      });
    }
  });

  it("treats an empty guest link id as a regular user token", async () => {
    const token = await signCollabToken({ ...input, guestLinkId: "" }, SECRET);
    const result = await verifyCollabToken(token, SECRET);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.claims.kind).toBe("user");
      expect(result.claims.guestLinkId).toBeUndefined();
    }
  });

  it("rejects tokens signed with a different secret", async () => {
    const token = await signCollabToken(input, SECRET);
    expect(await verifyCollabToken(token, OTHER_SECRET)).toEqual({ ok: false, reason: "invalid" });
  });

  it("rejects tampered payloads", async () => {
    const token = await signCollabToken(input, SECRET);
    const [header, payload, signature] = token.split(".");
    const decoded = JSON.parse(Buffer.from(payload ?? "", "base64url").toString("utf8"));
    decoded.boardId = "00000000-0000-0000-0000-000000000000";
    const tampered = [header, Buffer.from(JSON.stringify(decoded)).toString("base64url"), signature].join(".");
    expect(await verifyCollabToken(tampered, SECRET)).toEqual({ ok: false, reason: "invalid" });
  });

  it("rejects expired tokens", async () => {
    const token = await signCollabToken({ ...input, ttlSeconds: -5 }, SECRET);
    expect(await verifyCollabToken(token, SECRET)).toEqual({ ok: false, reason: "expired" });
  });

  it("rejects garbage and empty tokens", async () => {
    expect(await verifyCollabToken("", SECRET)).toEqual({ ok: false, reason: "invalid" });
    expect(await verifyCollabToken("not.a.jwt", SECRET)).toEqual({ ok: false, reason: "invalid" });
  });

  it("refuses weak secrets", async () => {
    await expect(signCollabToken(input, "short")).rejects.toThrow(/at least 16/);
  });
});
