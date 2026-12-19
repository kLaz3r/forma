/**
 * Role model
 * ----------
 * Workspace roles describe membership of the workspace container:
 *  - `owner`  created the workspace, can rename/delete it, and has implicit
 *             `owner` access to every board inside it.
 *  - `member` can see the workspace and create boards in it, but cannot open
 *             boards they were not explicitly invited to.
 *
 * Board access is explicit. Effective board access is the caller's
 * `board_members` row, or `owner` when they own the board's workspace.
 * Authorization is always evaluated server-side with these helpers.
 */
export const WORKSPACE_ROLES = ["owner", "member"] as const;
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];

export const BOARD_ROLES = ["owner", "editor", "viewer"] as const;
export type BoardRole = (typeof BOARD_ROLES)[number];

/** Roles that can be granted through the invite flow. */
export const INVITABLE_BOARD_ROLES = ["editor", "viewer"] as const;
export type InvitableBoardRole = (typeof INVITABLE_BOARD_ROLES)[number];

/**
 * Invite links come in two flavours:
 *  - `member`: requires a Forma account; accepting creates board membership.
 *  - `guest`: can be redeemed without an account as a board-scoped guest.
 */
export const INVITE_LINK_KINDS = ["member", "guest"] as const;
export type InviteLinkKind = (typeof INVITE_LINK_KINDS)[number];

export const BOARD_ROLE_RANK: Record<BoardRole, number> = {
  viewer: 1,
  editor: 2,
  owner: 3,
};

export function isBoardRole(value: unknown): value is BoardRole {
  return typeof value === "string" && (BOARD_ROLES as readonly string[]).includes(value);
}

export function isWorkspaceRole(value: unknown): value is WorkspaceRole {
  return typeof value === "string" && (WORKSPACE_ROLES as readonly string[]).includes(value);
}

export function boardRoleAtLeast(role: BoardRole, minimum: BoardRole): boolean {
  return BOARD_ROLE_RANK[role] >= BOARD_ROLE_RANK[minimum];
}

export function canEditBoard(role: BoardRole): boolean {
  return boardRoleAtLeast(role, "editor");
}

export function canManageBoard(role: BoardRole): boolean {
  return role === "owner";
}

export function highestBoardRole(
  a: BoardRole | null | undefined,
  b: BoardRole | null | undefined,
): BoardRole | null {
  if (!a) return b ?? null;
  if (!b) return a;
  return BOARD_ROLE_RANK[a] >= BOARD_ROLE_RANK[b] ? a : b;
}
