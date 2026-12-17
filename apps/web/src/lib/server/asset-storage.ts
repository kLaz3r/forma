import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp, { type Metadata } from "sharp";
import { copy, del, get } from "@vercel/blob";
import { ApiError } from "./api";

export type AssetStorageDriver = "vercel-blob" | "local";

export const ASSET_MAX_BYTES = 10 * 1024 * 1024;
export const ASSET_MAX_PIXELS = 50_000_000;

const MIME_BY_FORMAT: Record<string, string> = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  heif: "image/avif",
};

export const ALLOWED_ASSET_CONTENT_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
] as const;

export function getAssetStorageDriver(): AssetStorageDriver {
  const configured = process.env.ASSET_STORAGE_DRIVER;
  if (configured === "local" || configured === "vercel-blob") return configured;
  return process.env.BLOB_READ_WRITE_TOKEN ? "vercel-blob" : "local";
}

export interface ValidatedImage {
  width: number;
  height: number;
  mimeType: string;
  format: string;
}

/** Validates real image bytes and returns server-trusted dimensions/type. */
export async function validateImageBuffer(buffer: Buffer): Promise<ValidatedImage> {
  if (buffer.byteLength === 0) {
    throw new ApiError(422, "VALIDATION_ERROR", "The uploaded file is empty.");
  }
  if (buffer.byteLength > ASSET_MAX_BYTES) {
    throw new ApiError(
      413,
      "PAYLOAD_TOO_LARGE",
      `Images must be at most ${Math.floor(ASSET_MAX_BYTES / (1024 * 1024))} MB.`,
    );
  }
  let metadata: Metadata;
  try {
    metadata = await sharp(buffer, { limitInputPixels: ASSET_MAX_PIXELS }).metadata();
  } catch {
    throw new ApiError(422, "VALIDATION_ERROR", "That file is not a readable image.");
  }
  const format = metadata.format ?? "";
  const mimeType = MIME_BY_FORMAT[format];
  if (!mimeType) {
    throw new ApiError(
      422,
      "VALIDATION_ERROR",
      "Unsupported image format. Use PNG, JPEG, WebP, GIF or AVIF.",
    );
  }
  const width = metadata.width;
  const height = metadata.height;
  if (!width || !height || width > 100_000 || height > 100_000) {
    throw new ApiError(422, "VALIDATION_ERROR", "Image dimensions are invalid or too large.");
  }
  return { width, height, mimeType, format };
}

function localRoot(): string {
  return path.resolve(process.env.ASSET_LOCAL_DIR ?? path.join(process.cwd(), ".data", "uploads"));
}

function localFilePath(pathname: string): string {
  const root = localRoot();
  const resolved = path.resolve(root, pathname);
  if (resolved !== root && !resolved.startsWith(`${root}${path.sep}`)) {
    throw new ApiError(400, "BAD_REQUEST", "Invalid asset path.");
  }
  return resolved;
}

export async function writeLocalAsset(pathname: string, buffer: Buffer): Promise<void> {
  const target = localFilePath(pathname);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, buffer);
}

/** Reads stored bytes from whichever driver is configured. */
export async function readStoredAssetBytes(pathname: string): Promise<Buffer> {
  if (getAssetStorageDriver() === "local") {
    try {
      return await readFile(localFilePath(pathname));
    } catch {
      throw new ApiError(404, "NOT_FOUND", "Asset file not found.");
    }
  }
  try {
    const result = await get(pathname, { access: "private" });
    if (!result || result.statusCode !== 200) {
      throw new ApiError(404, "NOT_FOUND", "Asset file not found.");
    }
    return Buffer.from(await new Response(result.stream).arrayBuffer());
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(404, "NOT_FOUND", "Asset file not found.");
  }
}

/** Copies a stored object to a new pathname (used when duplicating boards). */
export async function copyStoredAsset(sourcePathname: string, destPathname: string): Promise<void> {
  if (getAssetStorageDriver() === "local") {
    const bytes = await readStoredAssetBytes(sourcePathname);
    await writeLocalAsset(destPathname, bytes);
    return;
  }
  await copy(sourcePathname, destPathname, { access: "private" });
}

/** Best-effort removal of stored objects (board/workspace deletion). */
export async function deleteStoredAssets(pathnames: readonly string[]): Promise<void> {
  if (pathnames.length === 0) return;
  try {
    if (getAssetStorageDriver() === "local") {
      await Promise.all(
        pathnames.map(async (pathname) => {
          try {
            await rm(localFilePath(pathname));
          } catch {
            // already gone
          }
        }),
      );
    } else {
      await del([...pathnames]);
    }
  } catch (error) {
    console.error("[assets] failed to delete stored objects:", error);
  }
}
