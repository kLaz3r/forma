import type {
  BoardRole,
  InvitableBoardRole,
  InviteLinkKind,
  WorkspaceRole,
} from "../constants/roles";

export const API_ERROR_CODES = [
  "BAD_REQUEST",
  "VALIDATION_ERROR",
  "UNAUTHORIZED",
  "FORBIDDEN",
  "NOT_FOUND",
  "CONFLICT",
  "RATE_LIMITED",
  "PAYLOAD_TOO_LARGE",
  "INTERNAL_ERROR",
] as const;
export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

export interface ApiErrorPayload {
  error: {
    code: ApiErrorCode;
    message: string;
    details?: unknown;
  };
}

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface Page<T> {
  data: T[];
  pagination: Pagination;
}

export interface UserDto {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  /** Present for account sessions; guests do not have verified email flows. */
  emailVerified?: boolean;
}

export type WorkspaceActivityAction =
  | "workspace.created"
  | "workspace.renamed"
  | "workspace.member_added"
  | "workspace.member_removed"
  | "workspace.invited"
  | "workspace.invitation_revoked"
  | "board.created"
  | "board.renamed"
  | "board.deleted"
  | "board.archived"
  | "board.restored"
  | "board.moved"
  | "board.duplicated"
  | "board.member_added"
  | "board.member_removed"
  | "board.member_role_changed"
  | "board.invited"
  | "board.invitation_revoked"
  | "board.link_created"
  | "board.link_revoked"
  | "board.snapshot_restored"
  | "board.asset_uploaded"
  | "security.account_deleted"
  | "security.password_reset";

export interface WorkspaceActivityDto {
  id: string;
  workspaceId: string;
  boardId: string | null;
  actorId: string | null;
  actorName: string;
  action: WorkspaceActivityAction;
  targetType: string;
  targetId: string | null;
  targetLabel: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface WorkspaceDto {
  id: string;
  name: string;
  ownerId: string;
  /** Role of the requesting user in this workspace. */
  role: WorkspaceRole;
  boardCount: number;
  memberCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface BoardDto {
  id: string;
  workspaceId: string;
  workspaceName: string;
  title: string;
  /** Effective role of the requesting user on this board. */
  role: BoardRole;
  createdById: string;
  createdByName: string;
  memberCount: number;
  /** True when the requesting user starred this board. */
  isFavorite: boolean;
  /** Archived boards are hidden from the default dashboard listing. */
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BoardMemberDto {
  userId: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  role: BoardRole;
  createdAt: string;
  /** True for access derived from workspace ownership rather than a board_members row. */
  implicit?: boolean;
}

export interface WorkspaceMemberDto {
  userId: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  role: WorkspaceRole;
  joinedAt: string;
  /** True for access derived from workspace ownership rather than a workspace_members row. */
  implicit?: boolean;
}

/** Uploaded board image asset metadata. */
export interface AssetDto {
  id: string;
  boardId: string;
  url: string;
  width: number;
  height: number;
  mimeType: string;
  sizeBytes: number;
}

export type InvitationScope = "board" | "workspace";
export type InvitationStatus = "pending" | "accepted" | "rejected" | "revoked" | "expired";
export type InvitationEmailStatus = "sent" | "logged" | "failed";

/** A pending or historical invitation to a board or workspace. */
export interface InvitationDto {
  id: string;
  scope: InvitationScope;
  boardId: string | null;
  workspaceId: string | null;
  /** Board title or workspace name. */
  targetName: string;
  email: string;
  role: string;
  status: InvitationStatus;
  invitedBy: string;
  invitedByName: string;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
  respondedAt: string | null;
  respondedByName: string | null;
  resendCount: number;
  lastSentAt: string;
}

/** Returned once when an invitation is created or resent; includes the raw token link. */
export interface InvitationCreatedDto extends InvitationDto {
  token: string;
  inviteUrl: string;
  emailStatus: InvitationEmailStatus;
}

export interface InvitationPreviewDto {
  id: string;
  scope: InvitationScope;
  boardId: string | null;
  workspaceId: string | null;
  targetName: string;
  email: string;
  role: string;
  status: InvitationStatus;
  inviterName: string;
  expiresAt: string;
}

export interface InvitationResponseDto {
  invitation: InvitationDto;
  boardId: string | null;
  workspaceId: string | null;
}

/** User-saved reusable component made from canvas elements. */
export interface ReusableComponentDto {
  id: string;
  name: string;
  description: string | null;
  /** Normalised element records (bounds start at 0,0). */
  elements: unknown[];
  width: number;
  height: number;
  elementCount: number;
  createdAt: string;
  updatedAt: string;
}

/** Shareable link that grants a board role when accepted. */
export interface BoardInviteLinkDto {
  id: string;
  boardId: string;
  token: string;
  role: InvitableBoardRole;
  kind: InviteLinkKind;
  expiresAt: string | null;
  createdAt: string;
}

/** Public-ish preview shown on the invite acceptance page. */
export interface BoardInvitePreviewDto {
  boardId: string;
  boardTitle: string;
  workspaceName: string;
  role: InvitableBoardRole;
  kind: InviteLinkKind;
  expiresAt: string | null;
}

/** A guest session created by redeeming a guest invite link. */
export interface GuestSessionDto {
  guestId: string;
  name: string;
  boardId: string;
  role: BoardRole;
}

/** Metadata for a point-in-time board snapshot (version history entry). */
export interface BoardSnapshotDto {
  id: string;
  version: number;
  createdAt: string;
}

export interface CollabTokenResponse {
  token: string;
  /** Token lifetime in seconds. */
  expiresIn: number;
  boardId: string;
  role: BoardRole;
  user: UserDto;
}

/** Claims embedded in the short-lived token used to authenticate WebSockets. */
export interface CollabTokenClaims {
  sub: string;
  boardId: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  /** Absent or "user" for account holders; "guest" for guest-link sessions. */
  kind?: "user" | "guest";
  /** Guest invite link id that authorises a guest connection. */
  guestLinkId?: string;
  iat?: number;
  exp?: number;
  iss?: string;
  aud?: string;
}

export const COLLAB_TOKEN_ISSUER = "forma-web";
export const COLLAB_TOKEN_AUDIENCE = "forma-collab";

/**
 * Stateless messages exchanged between the collaboration server and clients
 * outside of the shared document (never persisted in Yjs).
 */
export interface PersistedMessage {
  type: "persisted";
  version: number;
  at: number;
}

export function isPersistedMessage(value: unknown): value is PersistedMessage {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    record.type === "persisted" &&
    typeof record.version === "number" &&
    typeof record.at === "number"
  );
}

/** Awareness payload published by every connected client. */
export interface PresenceUser {
  id: string;
  name: string;
  color: string;
  avatarUrl: string | null;
}

export interface CursorPoint {
  /** World-space coordinates. */
  x: number;
  y: number;
}

/** Text-editing cursor/selection position within a collaborative text element. */
export interface TextCursorState {
  elementId: string;
  /** UTF-16 offset where the selection starts. */
  anchor: number;
  /** UTF-16 offset where the selection ends (caret when equal to anchor). */
  head: number;
}

export interface AwarenessState {
  user: PresenceUser;
  cursor: CursorPoint | null;
  selection: string[];
  textCursor?: TextCursorState | null;
}
