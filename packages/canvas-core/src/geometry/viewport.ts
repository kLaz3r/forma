import { clamp } from "./math";
import type { Point } from "./math";
import type { Rect, Size } from "./rect";

/**
 * Viewport maps world (document) coordinates to screen (stage CSS pixel)
 * coordinates:  screen = world * scale + translation.
 */
export interface Viewport {
  x: number;
  y: number;
  scale: number;
}

export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 4;
export const DEFAULT_VIEWPORT: Viewport = Object.freeze({ x: 0, y: 0, scale: 1 });

export function worldToScreen(point: Point, viewport: Viewport): Point {
  return {
    x: point.x * viewport.scale + viewport.x,
    y: point.y * viewport.scale + viewport.y,
  };
}

export function screenToWorld(point: Point, viewport: Viewport): Point {
  return {
    x: (point.x - viewport.x) / viewport.scale,
    y: (point.y - viewport.y) / viewport.scale,
  };
}

/**
 * Zooms to `nextScale` (clamped to the allowed range) while keeping the world
 * point under `screenPoint` fixed on screen.
 */
export function zoomAt(viewport: Viewport, screenPoint: Point, nextScale: number): Viewport {
  const scale = clamp(nextScale, MIN_ZOOM, MAX_ZOOM);
  if (scale === viewport.scale) return viewport;
  const anchor = screenToWorld(screenPoint, viewport);
  return {
    scale,
    x: screenPoint.x - anchor.x * scale,
    y: screenPoint.y - anchor.y * scale,
  };
}

export function zoomBy(viewport: Viewport, screenPoint: Point, factor: number): Viewport {
  return zoomAt(viewport, screenPoint, viewport.scale * factor);
}

/** Converts a wheel delta into an exponential zoom step. */
export function wheelZoomFactor(deltaY: number): number {
  const clamped = clamp(deltaY, -240, 240);
  return Math.exp(-clamped * 0.0018);
}

export function zoomByWheel(viewport: Viewport, screenPoint: Point, deltaY: number): Viewport {
  return zoomBy(viewport, screenPoint, wheelZoomFactor(deltaY));
}

export function panBy(viewport: Viewport, dx: number, dy: number): Viewport {
  return { ...viewport, x: viewport.x + dx, y: viewport.y + dy };
}

export function resetViewport(): Viewport {
  return { ...DEFAULT_VIEWPORT };
}

export interface FitOptions {
  padding?: number;
  minScale?: number;
  maxScale?: number;
}

/**
 * Computes a viewport that centres `bounds` inside the given screen size.
 * Returns the default viewport when there is nothing to fit.
 */
export function fitBounds(
  bounds: Rect | null,
  screen: Size,
  options: FitOptions = {},
): Viewport {
  if (!bounds || screen.width <= 0 || screen.height <= 0) return resetViewport();
  const padding = options.padding ?? 64;
  const minScale = options.minScale ?? MIN_ZOOM;
  const maxScale = options.maxScale ?? 1;
  const availableWidth = Math.max(1, screen.width - padding * 2);
  const availableHeight = Math.max(1, screen.height - padding * 2);
  const boundsWidth = Math.max(1, bounds.width);
  const boundsHeight = Math.max(1, bounds.height);
  const scale = clamp(
    Math.min(availableWidth / boundsWidth, availableHeight / boundsHeight),
    minScale,
    maxScale,
  );
  const centerX = bounds.x + bounds.width / 2;
  const centerY = bounds.y + bounds.height / 2;
  return {
    scale,
    x: screen.width / 2 - centerX * scale,
    y: screen.height / 2 - centerY * scale,
  };
}

/** World-space rectangle currently visible in a viewport of `screen` size. */
export function visibleWorldRect(viewport: Viewport, screen: Size): Rect {
  const topLeft = screenToWorld({ x: 0, y: 0 }, viewport);
  const bottomRight = screenToWorld({ x: screen.width, y: screen.height }, viewport);
  return {
    x: topLeft.x,
    y: topLeft.y,
    width: bottomRight.x - topLeft.x,
    height: bottomRight.y - topLeft.y,
  };
}
