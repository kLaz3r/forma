import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { assets, type Database } from "@forma/db";
import type { AssetDto } from "@forma/shared";
import { ApiError } from "@/lib/server/api";
import { requireBoardAccess } from "@/lib/server/board-access";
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
export async function finalizeBlobAsset(
  db: Database,
  userId: string,
  boardId: string,
  pathname: string,
): Promise<AssetDto> {
  await requireBoardAccess(db, userId, boardId, "editor");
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
      createdBy: userId,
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
  userId: string,
  boardId: string,
  file: File,
): Promise<AssetDto> {
  await requireBoardAccess(db, userId, boardId, "editor");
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
        createdBy: userId,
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

/** Returns asset metadata + bytes after enforcing board viewer access. */
export async function loadAssetForUser(
  db: Database,
  userId: string,
  assetId: string,
): Promise<{ asset: typeof assets.$inferSelect; bytes: Buffer }> {
  const rows = await db.select().from(assets).where(eq(assets.id, assetId)).limit(1);
  const asset = rows[0];
  if (!asset) throw new ApiError(404, "NOT_FOUND", "Asset not found.");
  await requireBoardAccess(db, userId, asset.boardId, "viewer");
  const bytes = await readStoredAssetBytes(asset.pathname);
  return { asset, bytes };
}

/** Asset pathnames belonging to a board, used for storage cleanup on deletion. */
export async function listBoardAssetPathnames(db: Database, boardId: string): Promise<string[]> {
  const rows = await db
    .select({ pathname: assets.pathname })
    .from(assets)
    .where(eq(assets.boardId, boardId));
  return rows.map((row) => row.pathname);
}
