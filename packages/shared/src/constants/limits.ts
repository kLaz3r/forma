export const LIMITS = {
  userNameMin: 2,
  userNameMax: 60,
  emailMax: 254,
  passwordMin: 8,
  passwordMax: 128,
  workspaceNameMax: 60,
  boardTitleMax: 80,
  pageSizeDefault: 12,
  pageSizeMax: 50,
  /** Lifetime of a board-scoped collaboration token. */
  collabTokenTtlSeconds: 60,
  /** Lifetime of a guest session cookie issued when joining via a guest link. */
  guestSessionTtlSeconds: 60 * 60 * 24 * 30,
  /** How often an open collaboration connection re-checks membership/role. */
  collabRevalidateIntervalMs: 15_000,
  /** Maximum accepted WebSocket message size on the collaboration server. */
  collabMaxPayloadBytes: 1_500_000,
  /** Maximum number of snapshots kept per board. */
  snapshotRetention: 20,
  /** Create a snapshot at most this often per board (in addition to version milestones). */
  snapshotIntervalMs: 5 * 60_000,
  /** Hocuspocus persistence debounce. */
  persistDebounceMs: 1_500,
  persistMaxDebounceMs: 8_000,
  /** Maximum number of board/workspace rows kept per workspace. */
  maxBoardsPerWorkspace: 100,
  /** Per-board image quotas enforced at upload/finalize time. */
  maxAssetsPerBoard: 200,
  maxAssetStorageBytesPerBoard: 250 * 1024 * 1024,
  /** Maximum number of canvas elements accepted in one board document. */
  maxElementsPerBoard: 10_000,
  /** Maximum number of comment threads accepted in one board document. */
  maxCommentsPerBoard: 5_000,
  /** Account-deletion / security activity retention. */
  activityPageSize: 50,
} as const;
