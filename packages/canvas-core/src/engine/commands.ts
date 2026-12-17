import * as Y from "yjs";
import { normalizeRotation } from "../geometry/math";
import type { ElementLookup } from "../objects/bounds";
import {
  canvasElementSchema,
  isConnectorElement,
  type CanvasElement,
  type ConnectorEndpoint,
  type ElementStyle,
} from "../objects/types";
import { elementToRecord, readElementFromYMap } from "./codec";
import { ELEMENTS_MAP_KEY, META_MAP_KEY, DOCUMENT_SCHEMA_VERSION } from "./keys";
import { compareByZ, zBetween } from "./ordering";
import { LOCAL_ORIGIN } from "./origin";
import { isYMap } from "./codec";

export type ElementsYMap = Y.Map<Y.Map<unknown>>;

export function getElementsMap(doc: Y.Doc): ElementsYMap {
  return doc.getMap<Y.Map<unknown>>(ELEMENTS_MAP_KEY);
}

export function getMetaMap(doc: Y.Doc): Y.Map<unknown> {
  return doc.getMap<unknown>(META_MAP_KEY);
}

/** Ensures document metadata exists. Safe to call repeatedly. */
export function initDocument(doc: Y.Doc, origin: unknown = LOCAL_ORIGIN): void {
  const meta = getMetaMap(doc);
  if (meta.get("schemaVersion") === DOCUMENT_SCHEMA_VERSION) return;
  doc.transact(() => {
    meta.set("schemaVersion", DOCUMENT_SCHEMA_VERSION);
  }, origin);
}

export function readElement(doc: Y.Doc, id: string): CanvasElement | null {
  const ymap = getElementsMap(doc).get(id);
  if (!isYMap(ymap)) return null;
  return readElementFromYMap(id, ymap);
}

/** All valid elements sorted from back to front. */
export function materializeElements(doc: Y.Doc): CanvasElement[] {
  const elements: CanvasElement[] = [];
  const map = getElementsMap(doc);
  map.forEach((value, key) => {
    if (!isYMap(value)) return;
    const element = readElementFromYMap(key, value);
    if (element) elements.push(element);
  });
  elements.sort(compareByZ);
  return elements;
}

export function lookupFromElements(elements: readonly CanvasElement[]): ElementLookup {
  const map = new Map<string, CanvasElement>();
  for (const element of elements) map.set(element.id, element);
  return (id) => map.get(id) ?? null;
}

function writeNewElement(elements: ElementsYMap, element: CanvasElement): void {
  const ymap = new Y.Map<unknown>();
  for (const [key, value] of Object.entries(elementToRecord(element))) {
    ymap.set(key, value);
  }
  elements.set(element.id, ymap);
}

export function createElement(
  doc: Y.Doc,
  element: CanvasElement,
  origin: unknown = LOCAL_ORIGIN,
): CanvasElement {
  const parsed = canvasElementSchema.parse(element);
  const elements = getElementsMap(doc);
  doc.transact(() => {
    writeNewElement(elements, parsed);
  }, origin);
  return parsed;
}

export function createElements(
  doc: Y.Doc,
  elements: readonly CanvasElement[],
  origin: unknown = LOCAL_ORIGIN,
): CanvasElement[] {
  const parsed = elements.map((element) => canvasElementSchema.parse(element));
  const map = getElementsMap(doc);
  doc.transact(() => {
    for (const element of parsed) writeNewElement(map, element);
  }, origin);
  return parsed;
}

/**
 * Replaces every element in the document with the given set in one
 * transaction. Used by snapshot restore: fresh Y.Maps are written for all
 * restored elements so the result matches the snapshot exactly. The local
 * origin keeps the restore undoable with Ctrl/Cmd+Z.
 */
export function replaceElements(
  doc: Y.Doc,
  elements: readonly CanvasElement[],
  origin: unknown = LOCAL_ORIGIN,
): CanvasElement[] {
  const parsed = elements.map((element) => canvasElementSchema.parse(element));
  const map = getElementsMap(doc);
  doc.transact(() => {
    for (const key of [...map.keys()]) map.delete(key);
    for (const element of parsed) writeNewElement(map, element);
  }, origin);
  return parsed;
}

export interface ElementPatch {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  rotation?: number;
  z?: string;
  style?: Partial<ElementStyle>;
  text?: string;
  points?: number[];
  start?: ConnectorEndpoint;
  end?: ConnectorEndpoint;
  startArrow?: boolean;
  endArrow?: boolean;
}

function applyPatch(current: CanvasElement, patch: ElementPatch): CanvasElement {
  const next: Record<string, unknown> = { ...current };
  if (patch.style) {
    next.style = { ...current.style, ...patch.style };
  }
  if (patch.z !== undefined) next.z = patch.z;

  if (isConnectorElement(current)) {
    if (patch.start !== undefined) next.start = patch.start;
    if (patch.end !== undefined) next.end = patch.end;
    if (patch.startArrow !== undefined) next.startArrow = patch.startArrow;
    if (patch.endArrow !== undefined) next.endArrow = patch.endArrow;
  } else {
    if (patch.x !== undefined) next.x = patch.x;
    if (patch.y !== undefined) next.y = patch.y;
    if (patch.width !== undefined) next.width = patch.width;
    if (patch.height !== undefined) next.height = patch.height;
    if (patch.rotation !== undefined) next.rotation = normalizeRotation(patch.rotation);
    if (patch.points !== undefined && current.type === "freehand") next.points = patch.points;
    if (patch.text !== undefined && (current.type === "text" || current.type === "sticky")) {
      next.text = patch.text;
    }
  }
  return canvasElementSchema.parse(next);
}

/**
 * Applies a validated partial update to one element. Returns the updated
 * element, or null when the element does not exist / cannot be read.
 */
export function patchElement(
  doc: Y.Doc,
  id: string,
  patch: ElementPatch,
  origin: unknown = LOCAL_ORIGIN,
): CanvasElement | null {
  const ymap = getElementsMap(doc).get(id);
  if (!isYMap(ymap)) return null;
  const current = readElementFromYMap(id, ymap);
  if (!current) return null;
  const next = applyPatch(current, patch);
  const changes: Array<[string, unknown]> = [];
  for (const [key, value] of Object.entries(elementToRecord(next))) {
    const previous = (current as unknown as Record<string, unknown>)[key];
    if (JSON.stringify(previous) !== JSON.stringify(value)) {
      changes.push([key, value]);
    }
  }
  if (changes.length === 0) return current;
  doc.transact(() => {
    for (const [key, value] of changes) ymap.set(key, value);
  }, origin);
  return next;
}

export function setElementStyle(
  doc: Y.Doc,
  id: string,
  style: Partial<ElementStyle>,
  origin: unknown = LOCAL_ORIGIN,
): CanvasElement | null {
  return patchElement(doc, id, { style }, origin);
}

export interface ElementMove {
  id: string;
  x: number;
  y: number;
}

/** Moves box elements to absolute world positions in a single transaction. */
export function moveElements(
  doc: Y.Doc,
  moves: readonly ElementMove[],
  origin: unknown = LOCAL_ORIGIN,
): void {
  const elements = getElementsMap(doc);
  const valid = moves.filter(
    (move) => Number.isFinite(move.x) && Number.isFinite(move.y),
  );
  if (valid.length === 0) return;
  doc.transact(() => {
    for (const move of valid) {
      const ymap = elements.get(move.id);
      if (!isYMap(ymap)) continue;
      if (ymap.get("type") === "connector") continue;
      ymap.set("x", move.x);
      ymap.set("y", move.y);
    }
  }, origin);
}

export interface DeleteOptions {
  /** Also delete connectors attached to deleted elements (default true). */
  cascadeConnectors?: boolean;
}

/** Deletes elements (and attached connectors) in a single transaction. */
export function deleteElements(
  doc: Y.Doc,
  ids: readonly string[],
  options: DeleteOptions = {},
  origin: unknown = LOCAL_ORIGIN,
): string[] {
  const elements = getElementsMap(doc);
  const targets = new Set(ids.filter((id) => elements.has(id)));
  if (targets.size === 0) return [];

  if (options.cascadeConnectors !== false) {
    elements.forEach((value, key) => {
      if (targets.has(key) || !isYMap(value)) return;
      if (value.get("type") !== "connector") return;
      const element = readElementFromYMap(key, value);
      if (!element || !isConnectorElement(element)) return;
      const startId = element.start.elementId;
      const endId = element.end.elementId;
      if ((startId && targets.has(startId)) || (endId && targets.has(endId))) {
        targets.add(key);
      }
    });
  }

  const deleted = [...targets];
  doc.transact(() => {
    for (const id of deleted) elements.delete(id);
  }, origin);
  return deleted;
}

/** Assigns keys after the current topmost element. */
export function zKeysForAppend(doc: Y.Doc, count: number): string[] {
  const elements = materializeElements(doc);
  let previous = elements.length > 0 ? (elements[elements.length - 1]?.z ?? null) : null;
  const keys: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const key = zBetween(previous, null);
    keys.push(key);
    previous = key;
  }
  return keys;
}

/** Next z key that places a new element on top of everything. */
export function nextTopZ(doc: Y.Doc): string {
  return zKeysForAppend(doc, 1)[0] as string;
}

export type ZOrderAction = "front" | "back" | "forward" | "backward";

/**
 * Changes stacking order of the selected elements. Returns true when the
 * order changed.
 */
export function changeZOrder(
  doc: Y.Doc,
  ids: readonly string[],
  action: ZOrderAction,
  origin: unknown = LOCAL_ORIGIN,
): boolean {
  const selected = new Set(ids);
  const sorted = materializeElements(doc).filter((element) => selected.has(element.id));
  if (sorted.length === 0) return false;

  const updates = new Map<string, string>();
  if (action === "front") {
    const all = materializeElements(doc);
    let previous = all.length > 0 ? (all[all.length - 1]?.z ?? null) : null;
    for (const element of sorted) {
      const z = zBetween(previous, null);
      updates.set(element.id, z);
      previous = z;
    }
  } else if (action === "back") {
    const all = materializeElements(doc);
    let next = all.length > 0 ? (all[0]?.z ?? null) : null;
    for (const element of [...sorted].reverse()) {
      const z = zBetween(null, next);
      updates.set(element.id, z);
      next = z;
    }
  } else if (action === "forward") {
    const all = materializeElements(doc);
    for (let i = all.length - 2; i >= 0; i -= 1) {
      const lower = all[i];
      const upper = all[i + 1];
      if (!lower || !upper) continue;
      if (!selected.has(lower.id) || selected.has(upper.id)) continue;
      updates.set(lower.id, upper.z);
      updates.set(upper.id, lower.z);
      all[i] = upper;
      all[i + 1] = lower;
    }
  } else {
    const all = materializeElements(doc);
    for (let i = 1; i < all.length; i += 1) {
      const upper = all[i];
      const lower = all[i - 1];
      if (!upper || !lower) continue;
      if (!selected.has(upper.id) || selected.has(lower.id)) continue;
      updates.set(upper.id, lower.z);
      updates.set(lower.id, upper.z);
      all[i] = lower;
      all[i - 1] = upper;
    }
  }

  if (updates.size === 0) return false;
  const elements = getElementsMap(doc);
  doc.transact(() => {
    for (const [id, z] of updates) {
      const ymap = elements.get(id);
      if (isYMap(ymap)) ymap.set("z", z);
    }
  }, origin);
  return true;
}

/** True when the given elements and their connectors form a valid graph. */
export function findAttachedConnectors(
  elements: readonly CanvasElement[],
  targetIds: ReadonlySet<string>,
): CanvasElement[] {
  return elements.filter(
    (element) =>
      isConnectorElement(element) &&
      ((element.start.elementId !== null && targetIds.has(element.start.elementId)) ||
        (element.end.elementId !== null && targetIds.has(element.end.elementId))),
  );
}
