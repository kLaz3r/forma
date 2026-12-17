"use client";

import type { AssetDto } from "@forma/shared";
import { apiFetch } from "@/lib/api-client";

export const MAX_IMAGE_UPLOAD_BYTES = 10 * 1024 * 1024;
const MAX_SOURCE_BYTES = 25 * 1024 * 1024;
const MAX_DIMENSION = 2048;

const ALLOWED_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "image/avif",
]);

async function decodeImage(file: File): Promise<{
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void;
  close: () => void;
}> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (ctx, width, height) => ctx.drawImage(bitmap, 0, 0, width, height),
        close: () => bitmap.close(),
      };
    } catch {
      // Fall through to the HTMLImageElement path.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new window.Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Could not read that image."));
      img.src = url;
    });
    return {
      width: image.naturalWidth,
      height: image.naturalHeight,
      draw: (ctx, width, height) => ctx.drawImage(image, 0, 0, width, height),
      close: () => URL.revokeObjectURL(url),
    };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

/** Validates and downscales/compresses an image in the browser before upload. */
export async function prepareImageFile(file: File): Promise<File> {
  if (!ALLOWED_TYPES.has(file.type)) {
    throw new Error("Unsupported image type. Use PNG, JPEG, WebP, GIF or AVIF.");
  }
  if (file.size > MAX_SOURCE_BYTES) {
    throw new Error("That image is too large. Choose a file under 25 MB.");
  }
  if (file.type === "image/gif") {
    if (file.size > MAX_IMAGE_UPLOAD_BYTES) {
      throw new Error("GIF images must be 10 MB or smaller.");
    }
    return file;
  }
  const decoded = await decodeImage(file);
  try {
    const scale = Math.min(1, MAX_DIMENSION / Math.max(decoded.width, decoded.height));
    const width = Math.max(1, Math.round(decoded.width * scale));
    const height = Math.max(1, Math.round(decoded.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Could not process that image.");
    decoded.draw(context, width, height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((result) => resolve(result), "image/webp", 0.85),
    );
    if (!blob) throw new Error("Could not process that image.");
    if (blob.size > MAX_IMAGE_UPLOAD_BYTES) {
      throw new Error("The compressed image is still larger than 10 MB.");
    }
    const baseName = file.name.replace(/\.[^.]+$/, "") || "image";
    return new File([blob], `${baseName}.webp`, { type: "image/webp" });
  } finally {
    decoded.close();
  }
}

export interface UploadAssetOptions {
  onProgress?: (percent: number) => void;
}

/** Uploads one image to the configured driver and returns its asset record. */
export async function uploadBoardImage(
  boardId: string,
  file: File,
  options: UploadAssetOptions = {},
): Promise<AssetDto> {
  const prepared = await prepareImageFile(file);
  const config = await apiFetch<{ data: { driver: "vercel-blob" | "local" } }>(
    `/api/boards/${boardId}/assets/config`,
  );
  if (config.data.driver === "vercel-blob") {
    const { upload } = await import("@vercel/blob/client");
    const ext =
      prepared.type === "image/gif"
        ? "gif"
        : prepared.type === "image/png"
          ? "png"
          : prepared.type === "image/jpeg"
            ? "jpg"
            : "webp";
    const pathname = `boards/${boardId}/${crypto.randomUUID()}.${ext}`;
    const blob = await upload(pathname, prepared, {
      access: "private",
      handleUploadUrl: `/api/boards/${boardId}/assets/upload`,
      clientPayload: JSON.stringify({ boardId }),
      onUploadProgress: (event) => options.onProgress?.(event.percentage),
    });
    const response = await apiFetch<{ data: AssetDto }>(`/api/boards/${boardId}/assets/finalize`, {
      method: "POST",
      json: { pathname: blob.pathname },
    });
    options.onProgress?.(100);
    return response.data;
  }
  options.onProgress?.(15);
  const form = new FormData();
  form.append("file", prepared, prepared.name || "image");
  const response = await apiFetch<{ data: AssetDto }>(`/api/boards/${boardId}/assets/upload-local`, {
    method: "POST",
    body: form,
  });
  options.onProgress?.(100);
  return response.data;
}
