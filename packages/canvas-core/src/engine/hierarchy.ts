import type * as Y from "yjs";
import { createLookup, getElementBounds } from "../objects/bounds";
import {
  isFrameElement,
  type CanvasElement,
  type FrameElement,
} from "../objects/types";
import { materializeElements, patchElement } from "./commands";
import { LOCAL_ORIGIN } from "./origin";

function isContainerMember(element: CanvasElement): boolean {
  return element.type !== "frame";
}

/** All ids belonging to any group touched by the selected ids. */
export function expandGroupSelection(
  elements: readonly CanvasElement[],
  ids: Iterable<string>,
): Set<string> {
  const selected = new Set(ids);
  const groupIds = new Set<string>();
  for (const element of elements) {
    if (selected.has(element.id) && element.groupId) groupIds.add(element.groupId);
  }
  if (groupIds.size === 0) return selected;
  for (const element of elements) {
    if (element.groupId && groupIds.has(element.groupId)) selected.add(element.id);
  }
  return selected;
}

/** Ids of all movable elements that should travel with the given selection. */
export function expandSelectionForMovement(
  elements: readonly CanvasElement[],
  ids: Iterable<string>,
): Set<string> {
  const selected = new Set<string>();
  const byId = new Map(elements.map((element) => [element.id, element]));
  for (const id of ids) {
    const element = byId.get(id);
    if (element && !element.locked && !element.hidden) selected.add(id);
  }

  let changed = true;
  while (changed) {
    changed = false;
    const groupIds = new Set<string>();
    const frames: FrameElement[] = [];
    for (const id of selected) {
      const element = byId.get(id);
      if (!element) continue;
      if (element.groupId) groupIds.add(element.groupId);
      if (isFrameElement(element)) frames.push(element);
    }
    for (const element of elements) {
      if (selected.has(element.id) || element.locked || element.hidden) continue;
      if (!isContainerMember(element)) continue;
      const inGroup = element.groupId && groupIds.has(element.groupId);
      const inFrame =
        frames.length > 0 &&
        frames.some((frame) => element.frameId === frame.id || elementInsideFrame(element, frame));
      if (inGroup || inFrame) {
        selected.add(element.id);
        changed = true;
      }
    }
  }
  return selected;
}

export function elementInsideFrame(
  element: CanvasElement,
  frame: FrameElement,
  lookup?: (id: string) => CanvasElement | null | undefined,
): boolean {
  if (element.type === "frame") return false;
  const bounds = getElementBounds(element, lookup);
  const centerX = bounds.x + bounds.width / 2;
  const centerY = bounds.y + bounds.height / 2;
  const frameBounds = getElementBounds(frame, lookup);
  return (
    centerX >= frameBounds.x &&
    centerX <= frameBounds.x + frameBounds.width &&
    centerY >= frameBounds.y &&
    centerY <= frameBounds.y + frameBounds.height
  );
}

/** Elements visually or explicitly contained by a frame. */
export function frameContents(
  elements: readonly CanvasElement[],
  frameId: string,
): CanvasElement[] {
  const frame = elements.find((element) => element.id === frameId);
  if (!frame || !isFrameElement(frame)) return [];
  const lookup = createLookup(elements);
  return elements.filter((element) => {
    if (element.id === frame.id || isFrameElement(element)) return false;
    if (element.locked || element.hidden) return false;
    return element.frameId === frame.id || elementInsideFrame(element, frame, lookup);
  });
}

/** Finds the smallest frame containing the element's centre, if any. */
export function findContainingFrame(
  elements: readonly CanvasElement[],
  element: CanvasElement,
): FrameElement | null {
  if (isFrameElement(element)) return null;
  const lookup = createLookup(elements);
  let best: FrameElement | null = null;
  let bestArea = Number.POSITIVE_INFINITY;
  for (const candidate of elements) {
    if (!isFrameElement(candidate) || candidate.hidden) continue;
    if (!elementInsideFrame(element, candidate, lookup)) continue;
    const area = candidate.width * candidate.height;
    if (
      area < bestArea ||
      (area === bestArea && best && candidate.z > best.z)
    ) {
      best = candidate;
      bestArea = area;
    }
  }
  return best;
}

/** Builds a unique default frame name such as "Frame 3". */
export function nextFrameName(elements: readonly CanvasElement[]): string {
  const names = new Set(
    elements
      .filter(isFrameElement)
      .map((frame) => frame.name?.trim())
      .filter((name): name is string => Boolean(name)),
  );
  let index = 1;
  while (names.has(`Frame ${index}`)) index += 1;
  return `Frame ${index}`;
}

export interface GroupResult {
  groupId: string;
  elementIds: string[];
}

/** Assigns a shared group id to the selected unlocked elements. */
export function groupElements(
  doc: Y.Doc,
  ids: readonly string[],
  groupId: string,
  origin: unknown = LOCAL_ORIGIN,
): GroupResult | null {
  const selected = new Set(ids);
  const elements = materializeElements(doc).filter(
    (element) => selected.has(element.id) && !element.locked && !element.hidden,
  );
  if (elements.length < 2) return null;
  for (const element of elements) {
    patchElement(doc, element.id, { groupId }, origin);
  }
  return { groupId, elementIds: elements.map((element) => element.id) };
}

/** Removes group membership from every element in each touched group. */
export function ungroupElements(
  doc: Y.Doc,
  ids: readonly string[],
  origin: unknown = LOCAL_ORIGIN,
): boolean {
  const selected = new Set(ids);
  const elements = materializeElements(doc);
  const groupIds = new Set<string>();
  for (const element of elements) {
    if (selected.has(element.id) && element.groupId) groupIds.add(element.groupId);
  }
  if (groupIds.size === 0) return false;
  let changed = false;
  for (const element of elements) {
    if (!element.groupId || !groupIds.has(element.groupId)) continue;
    patchElement(doc, element.id, { groupId: null }, origin);
    changed = true;
  }
  return changed;
}

/** Assigns elements to a frame explicitly, clearing membership when `frameId` is null. */
export function assignElementsToFrame(
  doc: Y.Doc,
  frameId: string | null,
  ids: readonly string[],
  origin: unknown = LOCAL_ORIGIN,
): boolean {
  const selected = new Set(ids);
  const elements = materializeElements(doc);
  let changed = false;
  for (const element of elements) {
    if (!selected.has(element.id) || !isContainerMember(element)) continue;
    if ((element.frameId ?? null) === frameId) continue;
    patchElement(doc, element.id, { frameId }, origin);
    changed = true;
  }
  return changed;
}

/**
 * Recomputes frame membership for moved/created elements based on which
 * frame now contains their centre.
 */
export function syncFrameMembership(
  doc: Y.Doc,
  ids: readonly string[],
  origin: unknown = LOCAL_ORIGIN,
): boolean {
  const elements = materializeElements(doc);
  const selected = new Set(ids);
  let changed = false;
  for (const element of elements) {
    if (!selected.has(element.id) || !isContainerMember(element)) continue;
    const frame = findContainingFrame(elements, element);
    const nextFrameId = frame?.id ?? null;
    if ((element.frameId ?? null) === nextFrameId) continue;
    patchElement(doc, element.id, { frameId: nextFrameId }, origin);
    changed = true;
  }
  return changed;
}
