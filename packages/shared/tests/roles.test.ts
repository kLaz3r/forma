import { describe, expect, it } from "vitest";
import {
  boardRoleAtLeast,
  canEditBoard,
  canManageBoard,
  highestBoardRole,
  initialsFor,
  isBoardRole,
  presenceColorFor,
  PRESENCE_COLORS,
} from "../src";

describe("role helpers", () => {
  it("ranks board roles viewer < editor < owner", () => {
    expect(boardRoleAtLeast("owner", "editor")).toBe(true);
    expect(boardRoleAtLeast("editor", "editor")).toBe(true);
    expect(boardRoleAtLeast("viewer", "editor")).toBe(false);
    expect(boardRoleAtLeast("editor", "owner")).toBe(false);
    expect(canEditBoard("viewer")).toBe(false);
    expect(canEditBoard("editor")).toBe(true);
    expect(canManageBoard("editor")).toBe(false);
    expect(canManageBoard("owner")).toBe(true);
  });

  it("computes the highest role across sources", () => {
    expect(highestBoardRole("viewer", "editor")).toBe("editor");
    expect(highestBoardRole("owner", "editor")).toBe("owner");
    expect(highestBoardRole(null, "viewer")).toBe("viewer");
    expect(highestBoardRole(undefined, null)).toBeNull();
  });

  it("guards role values", () => {
    expect(isBoardRole("owner")).toBe(true);
    expect(isBoardRole("admin")).toBe(false);
    expect(isBoardRole(42)).toBe(false);
  });
});

describe("presentation helpers", () => {
  it("derives initials", () => {
    expect(initialsFor("Ada Lovelace")).toBe("AL");
    expect(initialsFor("  grace   brewster  hopper ")).toBe("GH");
    expect(initialsFor("Prince")).toBe("P");
    expect(initialsFor("")).toBe("?");
  });

  it("derives stable presence colours", () => {
    const first = presenceColorFor("user-1");
    expect(presenceColorFor("user-1")).toBe(first);
    expect(PRESENCE_COLORS).toContain(first);
  });
});
