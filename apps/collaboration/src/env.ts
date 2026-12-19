import { existsSync } from "node:fs";
import { LIMITS } from "@forma/shared";

/** Loads the nearest .env files (cwd, then repository root) if present. */
export function loadEnvFiles(): void {
  for (const file of [".env", "../../.env"]) {
    if (!existsSync(file)) continue;
    try {
      process.loadEnvFile(file);
    } catch {
      // Environment variables may already be provided by the platform.
    }
  }
}

export interface CollabEnv {
  port: number;
  host: string;
  databaseUrl: string;
  /** Direct (non-pooler) connection used for LISTEN/NOTIFY sessions. */
  databaseUrlDirect: string;
  jwtSecret: string;
  quiet: boolean;
  revalidateIntervalMs: number;
  persistDebounceMs: number;
  persistMaxDebounceMs: number;
  maxPayloadBytes: number;
  snapshotEveryVersions: number;
  snapshotIntervalMs: number;
  snapshotRetention: number;
  /** How often failed stores are retried while the document stays in memory. */
  retryFailedStoresMs: number;
  connectionTimeoutMs: number;
}

function intFrom(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function loadEnv(
  source: Record<string, string | undefined> = process.env,
  overrides: Partial<CollabEnv> = {},
): CollabEnv {
  const databaseUrl = source.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required for the collaboration server.");
  }
  const jwtSecret = source.COLLAB_JWT_SECRET;
  if (!jwtSecret || jwtSecret.length < 16) {
    throw new Error("COLLAB_JWT_SECRET (at least 16 characters) is required.");
  }
  const databaseUrlDirect =
    source.DATABASE_URL_UNPOOLED ?? overrides.databaseUrl ?? databaseUrl;
  return {
    port: intFrom(source.COLLAB_PORT, 1234),
    host: source.COLLAB_HOST ?? "0.0.0.0",
    databaseUrl,
    databaseUrlDirect,
    jwtSecret,
    quiet: true,
    revalidateIntervalMs: intFrom(
      source.COLLAB_REVALIDATE_INTERVAL_MS,
      LIMITS.collabRevalidateIntervalMs,
    ),
    persistDebounceMs: intFrom(source.COLLAB_PERSIST_DEBOUNCE_MS, LIMITS.persistDebounceMs),
    persistMaxDebounceMs: intFrom(
      source.COLLAB_PERSIST_MAX_DEBOUNCE_MS,
      LIMITS.persistMaxDebounceMs,
    ),
    maxPayloadBytes: intFrom(source.COLLAB_MAX_PAYLOAD_BYTES, LIMITS.collabMaxPayloadBytes),
    snapshotEveryVersions: intFrom(source.COLLAB_SNAPSHOT_EVERY, 25),
    snapshotIntervalMs: intFrom(source.COLLAB_SNAPSHOT_INTERVAL_MS, LIMITS.snapshotIntervalMs),
    snapshotRetention: intFrom(source.COLLAB_SNAPSHOT_RETENTION, LIMITS.snapshotRetention),
    retryFailedStoresMs: intFrom(source.COLLAB_RETRY_FAILED_STORES_MS, 5_000),
    connectionTimeoutMs: intFrom(source.COLLAB_CONNECTION_TIMEOUT_MS, 30_000),
    ...overrides,
  };
}
