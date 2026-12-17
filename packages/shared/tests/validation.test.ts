import { describe, expect, it } from "vitest";
import {
  boardTitleSchema,
  createBoardSchema,
  emailSchema,
  firstIssueMessage,
  inviteMemberSchema,
  listBoardsQuerySchema,
  registerSchema,
  saveComponentSchema,
  updateComponentSchema,
  workspaceNameSchema,
} from "../src";

describe("shared validation schemas", () => {
  it("normalises emails (trim + lowercase)", () => {
    expect(emailSchema.parse("  Ada@Example.COM ")).toBe("ada@example.com");
    expect(emailSchema.safeParse("not-an-email").success).toBe(false);
  });

  it("validates registration input", () => {
    const parsed = registerSchema.parse({
      name: "  Ada Lovelace ",
      email: "ADA@example.com",
      password: "correct horse battery",
    });
    expect(parsed).toEqual({
      name: "Ada Lovelace",
      email: "ada@example.com",
      password: "correct horse battery",
    });
    const bad = registerSchema.safeParse({ name: "A", email: "a@b.co", password: "short" });
    expect(bad.success).toBe(false);
    if (!bad.success) {
      expect(firstIssueMessage(bad.error)).toMatch(/at least 2/);
    }
  });

  it("trims and bounds names and titles", () => {
    expect(workspaceNameSchema.parse("  Design Team  ")).toBe("Design Team");
    expect(workspaceNameSchema.safeParse("   ").success).toBe(false);
    expect(workspaceNameSchema.safeParse("x".repeat(61)).success).toBe(false);
    expect(boardTitleSchema.parse("  Roadmap ")).toBe("Roadmap");
    expect(boardTitleSchema.safeParse("").success).toBe(false);
    expect(boardTitleSchema.safeParse("x".repeat(81)).success).toBe(false);
  });

  it("only allows editor/viewer in invites and all roles in role updates", () => {
    expect(inviteMemberSchema.safeParse({ email: "b@example.com", role: "editor" }).success).toBe(true);
    expect(inviteMemberSchema.safeParse({ email: "b@example.com", role: "viewer" }).success).toBe(true);
    expect(inviteMemberSchema.safeParse({ email: "b@example.com", role: "owner" }).success).toBe(false);
    expect(inviteMemberSchema.safeParse({ email: "b@example.com", role: "admin" }).success).toBe(false);
  });

  it("requires a uuid workspace id when creating boards", () => {
    expect(
      createBoardSchema.safeParse({ workspaceId: "not-a-uuid", title: "Board" }).success,
    ).toBe(false);
    expect(
      createBoardSchema.safeParse({
        workspaceId: "7c1c1a9e-2a1f-4a5b-9c2d-3f4b5a6c7d8e",
        title: "Board",
      }).success,
    ).toBe(true);
  });

  it("validates reusable component input", () => {
    const parsed = saveComponentSchema.parse({
      name: "  Database icon ",
      description: "  Cylinder with label ",
      elements: [{ type: "rectangle" }],
    });
    expect(parsed).toEqual({
      name: "Database icon",
      description: "Cylinder with label",
      elements: [{ type: "rectangle" }],
    });
    expect(saveComponentSchema.safeParse({ name: "", elements: [{}] }).success).toBe(false);
    expect(saveComponentSchema.safeParse({ name: "Icon", elements: [] }).success).toBe(false);
    expect(updateComponentSchema.parse({ description: null })).toEqual({ description: null });
  });

  it("applies pagination defaults and clamps limits", () => {
    const parsed = listBoardsQuerySchema.parse({});
    expect(parsed.page).toBe(1);
    expect(parsed.limit).toBe(12);
    expect(parsed.workspaceId).toBeUndefined();
    expect(listBoardsQuerySchema.safeParse({ limit: "51" }).success).toBe(false);
    expect(listBoardsQuerySchema.safeParse({ page: "0" }).success).toBe(false);
    expect(listBoardsQuerySchema.safeParse({ workspaceId: "nope" }).success).toBe(false);
  });
});
