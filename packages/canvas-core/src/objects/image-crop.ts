import { clamp, rotatePoint, roundTo } from "../geometry/math";
import type { Rect } from "../geometry/rect";
import type { ImageCrop, ImageElement } from "./types";

export const FULL_IMAGE_CROP: ImageCrop = { x: 0, y: 0, width: 1, height: 1 };
export const MIN_IMAGE_CROP_FRACTION = 0.04;

export interface CropSelection {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ImageCropGeometry {
  x: number;
  y: number;
  width: number;
  height: number;
  crop: ImageCrop | null;
}

export function getImageCrop(element: ImageElement): ImageCrop {
  return element.crop ?? FULL_IMAGE_CROP;
}

export function isImageCropped(element: ImageElement): boolean {
  const crop = getImageCrop(element);
  return (
    crop.x > 1e-4 ||
    crop.y > 1e-4 ||
    crop.width < 1 - 1e-4 ||
    crop.height < 1 - 1e-4
  );
}

/** Source-pixel crop rectangle for Konva's `crop` prop and SVG export. */
export function getImageCropPixels(element: ImageElement): Rect {
  const crop = getImageCrop(element);
  return {
    x: crop.x * element.naturalWidth,
    y: crop.y * element.naturalHeight,
    width: Math.max(1, crop.width * element.naturalWidth),
    height: Math.max(1, crop.height * element.naturalHeight),
  };
}

export function clampCropSelection(selection: CropSelection): CropSelection {
  const width = clamp(selection.width, MIN_IMAGE_CROP_FRACTION, 1);
  const height = clamp(selection.height, MIN_IMAGE_CROP_FRACTION, 1);
  return {
    x: clamp(selection.x, 0, 1 - width),
    y: clamp(selection.y, 0, 1 - height),
    width,
    height,
  };
}

/**
 * Converts a selection rectangle (fractions of the currently displayed image
 * box) into an updated element box and source crop. The kept pixels stay in
 * the same world position, including for rotated images.
 */
export function cropImageElement(
  element: ImageElement,
  rawSelection: CropSelection,
): ImageCropGeometry {
  const selection = clampCropSelection(rawSelection);
  const parent = getImageCrop(element);
  const center = {
    x: element.x + element.width / 2,
    y: element.y + element.height / 2,
  };
  const localCenter = {
    x: center.x + (selection.x + selection.width / 2 - 0.5) * element.width,
    y: center.y + (selection.y + selection.height / 2 - 0.5) * element.height,
  };
  const rotatedCenter = rotatePoint(
    localCenter,
    center,
    (element.rotation * Math.PI) / 180,
  );
  const width = Math.max(1, roundTo(element.width * selection.width, 2));
  const height = Math.max(1, roundTo(element.height * selection.height, 2));
  const cropX = roundTo(clamp(parent.x + selection.x * parent.width, 0, 1), 6);
  const cropY = roundTo(clamp(parent.y + selection.y * parent.height, 0, 1), 6);
  const cropWidth = roundTo(
    Math.max(0.0001, Math.min(selection.width * parent.width, 1 - cropX)),
    6,
  );
  const cropHeight = roundTo(
    Math.max(0.0001, Math.min(selection.height * parent.height, 1 - cropY)),
    6,
  );
  return {
    x: roundTo(rotatedCenter.x - width / 2, 2),
    y: roundTo(rotatedCenter.y - height / 2, 2),
    width,
    height,
    crop: { x: cropX, y: cropY, width: cropWidth, height: cropHeight },
  };
}

/** Restores the full source image while keeping its centre and scale. */
export function resetImageCrop(element: ImageElement): {
  x: number;
  y: number;
  width: number;
  height: number;
  crop: null;
} {
  const parent = getImageCrop(element);
  const fullWidth = roundTo(Math.max(1, element.width / parent.width), 2);
  const fullHeight = roundTo(Math.max(1, element.height / parent.height), 2);
  const center = {
    x: element.x + element.width / 2,
    y: element.y + element.height / 2,
  };
  const fullCenter = rotatePoint(
    {
      x: center.x + (0.5 - (parent.x + parent.width / 2)) * fullWidth,
      y: center.y + (0.5 - (parent.y + parent.height / 2)) * fullHeight,
    },
    center,
    (element.rotation * Math.PI) / 180,
  );
  return {
    x: roundTo(fullCenter.x - fullWidth / 2, 2),
    y: roundTo(fullCenter.y - fullHeight / 2, 2),
    width: fullWidth,
    height: fullHeight,
    crop: null,
  };
}
