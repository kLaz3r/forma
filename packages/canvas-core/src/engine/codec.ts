import type * as Y from "yjs";
import { safeParseElement, type CanvasElement } from "../objects/types";

export type ElementRecord = Record<string, unknown>;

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

/**
 * Reads and validates an element from its Y.Map. Invalid or partially
 * corrupted records are skipped (returns null) instead of crashing a board.
 */
export function readElementFromYMap(id: string, ymap: Y.Map<unknown>): CanvasElement | null {
  let raw: unknown;
  try {
    raw = ymap.toJSON();
  } catch {
    return null;
  }
  if (typeof raw !== "object" || raw === null) return null;
  const result = safeParseElement({ ...(raw as Record<string, unknown>), id });
  return result.success ? result.data : null;
}
