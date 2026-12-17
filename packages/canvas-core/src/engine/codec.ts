import * as Y from "yjs";
import { safeParseElement, type CanvasElement } from "../objects/types";

export type ElementRecord = Record<string, unknown>;

/** Duck-typed check for Y.Text across Yjs module instances. */
export function isYText(value: unknown): value is Y.Text {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.insert === "function" &&
    typeof candidate.delete === "function" &&
    typeof candidate.toString === "function" &&
    typeof candidate.observe === "function" &&
    typeof candidate.toJSON === "function"
  );
}

/** Field stored as a collaborative Y.Text on this element, if any. */
export function collaborativeTextField(
  element: CanvasElement,
): "text" | "label" | null {
  if (element.type === "text" || element.type === "sticky") return "text";
  if (element.type === "connector") return "label";
  return null;
}

/** Converts an element into the fields stored in its per-element Y.Map. */
export function elementToRecord(element: CanvasElement): ElementRecord {
  const record: ElementRecord = {};
  for (const [key, value] of Object.entries(element)) {
    if (key === "id") continue;
    record[key] = value;
  }
  return record;
}

/** Duck-typed check that tolerates duplicate Yjs module instances. */
export function isYMap(value: unknown): value is Y.Map<unknown> {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.get === "function" &&
    typeof candidate.set === "function" &&
    typeof candidate.toJSON === "function" &&
    typeof candidate.observe === "function"
  );
}

/** Stores a field in a Y.Map, promoting textual fields to nested Y.Text. */
export function writeFieldToYMap(
  ymap: Y.Map<unknown>,
  key: string,
  value: unknown,
  elementType: CanvasElement["type"],
): void {
  if (key === "text" && (elementType === "text" || elementType === "sticky") && typeof value === "string") {
    ymap.set(key, new Y.Text(value));
    return;
  }
  if (key === "label" && elementType === "connector" && typeof value === "string") {
    ymap.set(key, new Y.Text(value));
    return;
  }
  ymap.set(key, value);
}

/**
 * Replaces a Y.Text's contents using the smallest common-prefix/suffix splice,
 * which preserves concurrent edits made by collaborators.
 */
export function replaceYText(ytext: Y.Text, nextValue: string): boolean {
  const previous = ytext.toString();
  if (previous === nextValue) return false;
  let start = 0;
  const minLength = Math.min(previous.length, nextValue.length);
  while (start < minLength && previous.charCodeAt(start) === nextValue.charCodeAt(start)) {
    start += 1;
  }
  let previousEnd = previous.length;
  let nextEnd = nextValue.length;
  while (
    previousEnd > start &&
    nextEnd > start &&
    previous.charCodeAt(previousEnd - 1) === nextValue.charCodeAt(nextEnd - 1)
  ) {
    previousEnd -= 1;
    nextEnd -= 1;
  }
  const deleteCount = previousEnd - start;
  if (deleteCount > 0) ytext.delete(start, deleteCount);
  if (nextEnd > start) ytext.insert(start, nextValue.slice(start, nextEnd));
  return true;
}

/**
 * Reads and validates an element from its Y.Map. Nested Y.Text fields are
 * materialised as plain strings; legacy string fields remain supported.
 */
export function readElementFromYMap(id: string, ymap: Y.Map<unknown>): CanvasElement | null {
  let raw: unknown;
  try {
    raw = ymap.toJSON();
  } catch {
    return null;
  }
  if (typeof raw !== "object" || raw === null) return null;
  const record = raw as Record<string, unknown>;
  const textValue = ymap.get("text");
  if (isYText(textValue)) record.text = textValue.toString();
  const labelValue = ymap.get("label");
  if (isYText(labelValue)) record.label = labelValue.toString();
  const result = safeParseElement({ ...record, id });
  return result.success ? result.data : null;
}
