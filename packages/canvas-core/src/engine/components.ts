import { roundTo } from "../geometry/math";
import { getElementsBounds, createLookup } from "../objects/bounds";
import type { CanvasElement } from "../objects/types";

export interface ComponentSnapshot {
  elements: CanvasElement[];
  width: number;
  height: number;
}

/** Moves box elements and connector endpoints by a world-space delta. */
export function translateElements(
  elements: readonly CanvasElement[],
  dx: number,
  dy: number,
): CanvasElement[] {
  return elements.map((element) => {
    const copy = structuredClone(element);
    if (copy.type === "connector") {
      copy.start = { ...copy.start, x: roundTo(copy.start.x + dx, 2), y: roundTo(copy.start.y + dy, 2) };
      copy.end = { ...copy.end, x: roundTo(copy.end.x + dx, 2), y: roundTo(copy.end.y + dy, 2) };
    } else {
      copy.x = roundTo(copy.x + dx, 2);
      copy.y = roundTo(copy.y + dy, 2);
    }
    return copy;
  });
}

/**
 * Prepares a selection for storage in a reusable library: detaches links to
 * elements outside the selection, clears lock/visibility flags, and shifts
 * the content so its bounds start at (0, 0).
 */
export function normalizeComponentElements(
  elements: readonly CanvasElement[],
): ComponentSnapshot | null {
  if (elements.length === 0) return null;
  const selectedIds = new Set(elements.map((element) => element.id));
  const copies = elements.map((element) => {
    const copy = structuredClone(element);
    delete copy.locked;
    delete copy.hidden;
    if (copy.frameId && !selectedIds.has(copy.frameId)) delete copy.frameId;
    if (copy.type === "text" && copy.containerId && !selectedIds.has(copy.containerId)) {
      delete copy.containerId;
    }
    if (copy.type === "connector") {
      if (copy.start.elementId && !selectedIds.has(copy.start.elementId)) {
        copy.start.elementId = null;
      }
      if (copy.end.elementId && !selectedIds.has(copy.end.elementId)) {
        copy.end.elementId = null;
      }
    }
    return copy;
  });
  const bounds = getElementsBounds(copies, createLookup(copies));
  if (!bounds) return null;
  const translated = translateElements(copies, -bounds.x, -bounds.y);
  return {
    elements: translated,
    width: Math.max(1, roundTo(bounds.width, 2)),
    height: Math.max(1, roundTo(bounds.height, 2)),
  };
}
