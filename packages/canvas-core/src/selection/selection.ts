import { rotatePoint, type Point } from "../geometry/math";
import { expandRect, rectsIntersect, unionRects, type Rect, type Size } from "../geometry/rect";
import type { SpatialIndex } from "../geometry/spatial-index";
import { visibleWorldRect, type Viewport } from "../geometry/viewport";
import { compareByZ } from "../engine/ordering";
import { createLookup, getElementBounds, type ElementLookup } from "../objects/bounds";
import type { CanvasElement } from "../objects/types";

/** Extra world/screen margin kept rendered around the viewport to avoid popping while panning. */
export const VIEWPORT_CULL_MARGIN_PX = 256;

export interface ViewportCullOptions {
  /** Margin in screen pixels around the visible viewport (defaults to 256). */
  marginPx?: number;
}

/** World-space rectangle expanded by the culling margin for a viewport. */
export function viewportCullRect(
  viewport: Viewport,
  screen: Size,
  options: ViewportCullOptions = {},
): Rect {
  const marginPx = options.marginPx ?? VIEWPORT_CULL_MARGIN_PX;
  const marginWorld = marginPx / Math.max(viewport.scale, 0.000001);
  return expandRect(visibleWorldRect(viewport, screen), marginWorld);
}

/** True when an element's bounds intersect the culling rectangle. */
export function elementIntersectsCullRect(
  element: CanvasElement,
  cullRect: Rect,
  lookup?: ElementLookup,
): boolean {
  return rectsIntersect(getElementBounds(element, lookup), cullRect);
}

/**
 * Filters elements down to those inside or near the visible viewport. Hidden
 * elements are omitted; `alwaysRender` can force selected/editing elements to
 * stay mounted even when they are offscreen.
 */
export function cullElementsToViewport(
  elements: readonly CanvasElement[],
  viewport: Viewport,
  screen: Size,
  options: ViewportCullOptions & {
    lookup?: ElementLookup;
    alwaysRender?: ReadonlySet<string>;
  } = {},
): CanvasElement[] {
  const cullRect = viewportCullRect(viewport, screen, options);
  const lookup = options.lookup ?? createLookup(elements);
  return elements.filter((element) => {
    if (options.alwaysRender?.has(element.id)) return true;
    if (element.hidden) return false;
    return elementIntersectsCullRect(element, cullRect, lookup);
  });
}

/** Axis-aligned bounding box around the selected elements. */
export function selectionBounds(
  elements: readonly CanvasElement[],
  selectedIds: ReadonlySet<string>,
  lookup?: ElementLookup,
): Rect | null {
  const resolve = lookup ?? createLookup(elements);
  const rects: Rect[] = [];
  for (const element of elements) {
    if (selectedIds.has(element.id)) rects.push(getElementBounds(element, resolve));
  }
  return unionRects(rects);
}

/**
 * Ids of elements whose bounds intersect a marquee rectangle. When a spatial
 * index is supplied, broad-phase candidate lookup is accelerated by the index.
 */
export function marqueeHits(
  elements: readonly CanvasElement[],
  marquee: Rect,
  lookup?: ElementLookup,
  index?: SpatialIndex,
): string[] {
  const resolve = lookup ?? createLookup(elements);
  const candidateIds = index ? new Set(index.search(marquee)) : null;
  const hits: string[] = [];
  for (const element of elements) {
    if (candidateIds && !candidateIds.has(element.id)) continue;
    if (rectsIntersect(getElementBounds(element, resolve), marquee)) hits.push(element.id);
  }
  return hits;
}

/** Exact/near-exact point-in-shape test in world coordinates. */
export function elementContainsPoint(
  element: CanvasElement,
  point: Point,
  padding = 0,
  lookup?: ElementLookup,
): boolean {
  if (element.type === "connector") {
    return rectsIntersect(getElementBounds(element, lookup), {
      x: point.x - padding,
      y: point.y - padding,
      width: padding * 2,
      height: padding * 2,
    });
  }
  const center = {
    x: element.x + element.width / 2,
    y: element.y + element.height / 2,
  };
  const local = element.rotation
    ? rotatePoint(point, center, (-element.rotation * Math.PI) / 180)
    : point;
  const dx = local.x - center.x;
  const dy = local.y - center.y;
  const halfWidth = element.width / 2 + padding;
  const halfHeight = element.height / 2 + padding;
  if (halfWidth <= 0 || halfHeight <= 0) return false;
  if (element.type === "ellipse") {
    return (dx / halfWidth) ** 2 + (dy / halfHeight) ** 2 <= 1;
  }
  if (element.type === "diamond") {
    return Math.abs(dx) / halfWidth + Math.abs(dy) / halfHeight <= 1;
  }
  return Math.abs(dx) <= halfWidth && Math.abs(dy) <= halfHeight;
}

export interface HitTestOptions {
  lookup?: ElementLookup;
  index?: SpatialIndex;
  /** Extra world-space tolerance around shapes. */
  padding?: number;
  includeLocked?: boolean;
  includeHidden?: boolean;
  filter?: (element: CanvasElement) => boolean;
}

/**
 * Returns elements under a world-space point, topmost first. A spatial index
 * narrows broad-phase candidates before exact shape checks.
 */
export function hitTestElements(
  elements: readonly CanvasElement[],
  point: Point,
  options: HitTestOptions = {},
): CanvasElement[] {
  const lookup = options.lookup ?? createLookup(elements);
  const padding = options.padding ?? 0;
  const candidateIds = options.index
    ? new Set(options.index.queryPoint(point, padding))
    : null;
  const ordered = [...elements].sort(compareByZ);
  const hits: CanvasElement[] = [];
  for (let index = ordered.length - 1; index >= 0; index -= 1) {
    const element = ordered[index] as CanvasElement;
    if (element.hidden && !options.includeHidden) continue;
    if (element.locked && !options.includeLocked) continue;
    if (options.filter && !options.filter(element)) continue;
    if (candidateIds && !candidateIds.has(element.id)) continue;
    if (elementContainsPoint(element, point, padding, lookup)) hits.push(element);
  }
  return hits;
}

/** Point hit test accelerated by an existing spatial index and lookup. */
export function hitTestAtPoint(
  lookup: ElementLookup,
  index: SpatialIndex,
  point: Point,
  options: Omit<HitTestOptions, "lookup" | "index"> = {},
): CanvasElement[] {
  const padding = options.padding ?? 0;
  const candidates: CanvasElement[] = [];
  for (const id of index.queryPoint(point, padding)) {
    const element = lookup(id);
    if (element) candidates.push(element);
  }
  return hitTestElements(candidates, point, { ...options, lookup });
}

/** Removes ids that no longer exist in the document. */
export function pruneSelection(
  selectedIds: ReadonlySet<string>,
  elements: readonly CanvasElement[],
): Set<string> {
  const existing = new Set(elements.map((element) => element.id));
  const next = new Set<string>();
  for (const id of selectedIds) {
    if (existing.has(id)) next.add(id);
  }
  return next;
}

/** Adds/removes an id for additive selection. */
export function toggleSelection(
  selectedIds: ReadonlySet<string>,
  id: string,
  additive: boolean,
): Set<string> {
  if (!additive) return new Set([id]);
  const next = new Set(selectedIds);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}
