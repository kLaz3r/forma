import * as Y from "yjs";
import type { CanvasElement } from "../objects/types";
import {
  collaborativeTextField,
  isYMap,
  isYText,
  readElementFromYMap,
  replaceYText,
} from "./codec";
import { getElementsMap } from "./commands";
import { LOCAL_ORIGIN } from "./origin";

function textFieldValue(element: CanvasElement, field: "text" | "label"): string {
  if (field === "text") {
    return element.type === "text" || element.type === "sticky" ? element.text : "";
  }
  return element.type === "connector" ? element.label ?? "" : "";
}

/** Returns the collaborative Y.Text for an element if it has one (no migration). */
export function getElementYText(doc: Y.Doc, id: string): Y.Text | null {
  const ymap = getElementsMap(doc).get(id);
  if (!isYMap(ymap)) return null;
  const element = readElementFromYMap(id, ymap);
  if (!element) return null;
  const field = collaborativeTextField(element);
  if (!field) return null;
  const value = ymap.get(field);
  return isYText(value) ? value : null;
}

/**
 * Returns the collaborative text type for an element, promoting legacy plain
 * string fields to Y.Text the first time collaborative editing touches them.
 */
export function ensureElementYText(
  doc: Y.Doc,
  id: string,
  origin: unknown = LOCAL_ORIGIN,
): Y.Text | null {
  const ymap = getElementsMap(doc).get(id);
  if (!isYMap(ymap)) return null;
  const element = readElementFromYMap(id, ymap);
  if (!element) return null;
  const field = collaborativeTextField(element);
  if (!field) return null;
  const existing = ymap.get(field);
  if (isYText(existing)) return existing;
  const initial = textFieldValue(element, field);
  let created: Y.Text | null = null;
  doc.transact(() => {
    const ytext = new Y.Text(initial);
    ymap.set(field, ytext);
    created = ytext;
  }, origin);
  return created;
}

/**
 * Replaces an element's text using a minimal Y.Text splice so concurrent edits
 * from other clients merge instead of being overwritten.
 */
export function updateElementText(
  doc: Y.Doc,
  id: string,
  nextText: string,
  origin: unknown = LOCAL_ORIGIN,
): boolean {
  const ymap = getElementsMap(doc).get(id);
  if (!isYMap(ymap)) return false;
  const element = readElementFromYMap(id, ymap);
  if (!element) return false;
  const field = collaborativeTextField(element);
  if (!field) return false;
  let changed = false;
  doc.transact(() => {
    const existing = ymap.get(field);
    let ytext: Y.Text;
    if (isYText(existing)) {
      ytext = existing;
    } else {
      ytext = new Y.Text(textFieldValue(element, field));
      ymap.set(field, ytext);
    }
    changed = replaceYText(ytext, nextText);
  }, origin);
  return changed;
}
