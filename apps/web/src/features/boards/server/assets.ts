import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { assets, type Database } from "@forma/db";
import type { AssetDto } from "@forma/shared";
import { ApiError } from "@/lib/server/api";
import {
  requireBoardAccessForActor,
  toBoardPrincipal,
  type BoardActor,
} from "@/lib/server/board-access";
import type { GuestSession } from "@/lib/server/guest";
import {
  ASSET_MAX_BYTES,
  deleteStoredAssets,
  getAssetStorageDriver,
  readStoredAssetBytes,
  validateImageBuffer,
  writeLocalAsset,
} from "@/lib/server/asset-storage";

const EXT_BY_FORMAT: Record<string, string> = {
  jpeg: "jpg",
  png: "png",
  webp: "webp",
  gif: "gif",
  avif: "avif",
  heif: "avif",
};

function toDto(row: typeof assets.$inferSelect): AssetDto {
  return {
    id: row.id,
    boardId: row.boardId,
    url: `/api/assets/${row.id}`,
    width: row.width,
    height: row.height,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
  };
}

function assertBoardPathname(boardId: string, pathname: string): void {
  if (
    !pathname.startsWith(`boards/${boardId}/`) ||
    pathname.includes("..") ||
    pathname.length > 512 ||
    !/^[A-Za-z0-9/._-]+$/.test(pathname)
  ) {
    throw new ApiError(422, "VALIDATION_ERROR", "Invalid asset pathname.");
  }
}

/**
 * Verifies a blob uploaded directly from the browser to Vercel Blob, checks
 * its real bytes/dimensions and records it against the board.
 */
function creatorIdForActor(actor: BoardActor): string | null {
  const principal = toBoardPrincipal(actor);
  return principal.kind === "user" ? principal.userId : null;
}

export async function finalizeBlobAsset(
  db: Database,
  actor: BoardActor,
  boardId: string,
  pathname: string,
): Promise<AssetDto> {
  await requireBoardAccessForActor(db, actor, boardId, "editor");
  if (getAssetStorageDriver() !== "vercel-blob") {
    throw new ApiError(400, "BAD_REQUEST", "Blob storage is not configured.");
  }
  assertBoardPathname(boardId, pathname);
  const buffer = await readStoredAssetBytes(pathname);
  const image = await validateImageBuffer(buffer);
  const inserted = await db
    .insert(assets)
    .values({
      boardId,
      createdBy: creatorIdForActor(actor),
      pathname,
      mimeType: image.mimeType,
      sizeBytes: buffer.byteLength,
      width: image.width,
      height: image.height,
    })
    .returning();
  const row = inserted[0];
  if (!row) throw new ApiError(500, "INTERNAL_ERROR", "Could not save the image.");
  return toDto(row);
}

/** Stores an uploaded image on the local filesystem driver (development/self-host). */
export async function createLocalAsset(
  db: Database,
  actor: BoardActor,
  boardId: string,
  file: File,
): Promise<AssetDto> {
  await requireBoardAccessForActor(db, actor, boardId, "editor");
  if (getAssetStorageDriver() !== "local") {
    throw new ApiError(400, "BAD_REQUEST", "Local asset storage is not configured.");
  }
  if (file.size <= 0) {
    throw new ApiError(422, "VALIDATION_ERROR", "The uploaded file is empty.");
  }
  if (file.size > ASSET_MAX_BYTES) {
    throw new ApiError(
      413,
      "PAYLOAD_TOO_LARGE",
      `Images must be at most ${Math.floor(ASSET_MAX_BYTES / (1024 * 1024))} MB.`,
    );
  }
  const buffer = Buffer.from(await file.arrayBuffer());
  const image = await validateImageBuffer(buffer);
  const ext = EXT_BY_FORMAT[image.format] ?? "img";
  const pathname = `boards/${boardId}/${randomUUID()}.${ext}`;
  await writeLocalAsset(pathname, buffer);
  try {
    const inserted = await db
      .insert(assets)
      .values({
        boardId,
        createdBy: creatorIdForActor(actor),
        pathname,
        mimeType: image.mimeType,
        sizeBytes: buffer.byteLength,
        width: image.width,
        height: image.height,
      })
      .returning();
    const row = inserted[0];
    if (!row) throw new ApiError(500, "INTERNAL_ERROR", "Could not save the image.");
    return toDto(row);
  } catch (error) {
    await deleteStoredAssets([pathname]);
    throw error;
  }
}

async function findAsset(db: Database, assetId: string): Promise<typeof assets.$inferSelect> {
  const rows = await db.select().from(assets).where(eq(assets.id, assetId)).limit(1);
  const asset = rows[0];
  if (!asset) throw new ApiError(404, "NOT_FOUND", "Asset not found.");
  return asset;
}

/** Returns asset metadata + bytes after enforcing board viewer access. */
export async function loadAssetForActor(
  db: Database,
  actor: BoardActor,
  assetId: string,
): Promise<{ asset: typeof assets.$inferSelect; bytes: Buffer }> {
  const asset = await findAsset(db, assetId);
  await requireBoardAccessForActor(db, actor, asset.boardId, "viewer");
  const bytes = await readStoredAssetBytes(asset.pathname);
  return { asset, bytes };
}

/** Backwards-compatible account-only asset loader. */
export async function loadAssetForUser(
  db: Database,
  userId: string,
  assetId: string,
): Promise<{ asset: typeof assets.$inferSelect; bytes: Buffer }> {
  return loadAssetForActor(db, userId, assetId);
}

/** Resolves the guest session matching an asset's board, if any. */
export async function loadAssetForGuestSessions(
  db: Database,
  sessions: GuestSession[],
  assetId: string,
): Promise<{ asset: typeof assets.$inferSelect; bytes: Buffer }> {
  const asset = await findAsset(db, assetId);
  const session = sessions.find((entry) => entry.boardId === asset.boardId);
  if (!session) {
    throw new ApiError(403, "FORBIDDEN", "You do not have permission to access this asset.");
  }
  return loadAssetForActor(
    db,
    { kind: "guest", guestId: session.guestId, linkId: session.linkId, name: session.name },
    assetId,
  );
}

/** Asset pathnames belonging to a board, used for storage cleanup on deletion. */
export async function listBoardAssetPathnames(db: Database, boardId: string): Promise<string[]> {
  const rows = await db
    .select({ pathname: assets.pathname })
    .from(assets)
    .where(eq(assets.boardId, boardId));
  return rows.map((row) => row.pathname);
}
