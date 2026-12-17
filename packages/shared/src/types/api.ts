import type { BoardRole, WorkspaceRole } from "../constants/roles";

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

export interface AwarenessState {
  user: PresenceUser;
  cursor: CursorPoint | null;
  selection: string[];
}
