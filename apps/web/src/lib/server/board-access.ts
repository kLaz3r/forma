import { eq } from "drizzle-orm";
import { resolveBoardAccess, boards, type BoardAccess, type Database } from "@forma/db";
import { boardRoleAtLeast, type BoardRole } from "@forma/shared";
import { ApiError } from "./api";

/**
 * Central HTTP authorisation helper for boards. Distinguishes "does not
 * exist" (404) from "not allowed" (403) and enforces the minimum role.
 */
export async function requireBoardAccess(
  db: Database,
  userId: string,
  boardId: string,
  minimumRole: BoardRole = "viewer",
): Promise<BoardAccess> {
  const existing = await db
    .select({ id: boards.id })
    .from(boards)
    .where(eq(boards.id, boardId))
    .limit(1);
  if (!existing[0]) {
    throw new ApiError(404, "NOT_FOUND", "Board not found.");
  }
  const access = await resolveBoardAccess(db, userId, boardId);
  if (!access) {
    throw new ApiError(403, "FORBIDDEN", "You do not have permission to access this board.");
  }
  if (!boardRoleAtLeast(access.role, minimumRole)) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      minimumRole === "owner"
        ? "Only board owners can manage this board."
        : "You need edit access to do that.",
    );
  }
  return access;
}
