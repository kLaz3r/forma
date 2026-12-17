import { rectsIntersect, unionRects, type Rect } from "../geometry/rect";
import { createLookup, getElementBounds, type ElementLookup } from "../objects/bounds";
import type { CanvasElement } from "../objects/types";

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

/** Ids of elements whose bounds intersect a marquee rectangle. */
export function marqueeHits(
  elements: readonly CanvasElement[],
  marquee: Rect,
  lookup?: ElementLookup,
): string[] {
  const resolve = lookup ?? createLookup(elements);
  const hits: string[] = [];
  for (const element of elements) {
    if (rectsIntersect(getElementBounds(element, resolve), marquee)) hits.push(element.id);
  }
  return hits;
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
