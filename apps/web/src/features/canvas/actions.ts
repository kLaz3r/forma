"use client";

import {
  changeZOrder,
  copyElements,
  createElementId,
  createElements,
  deleteElements,
  materializeElements,
  moveElements,
  preparePaste,
  replaceElements,
  setElementStyle,
  zKeysForAppend,
  type CanvasElement,
  type ElementStyle,
  type ZOrderAction,
} from "@forma/canvas-core";
import type { BoardRuntime } from "./runtime";
import { useCanvasStore } from "./store";

function selectedElements(runtime: BoardRuntime): CanvasElement[] {
  const selection = useCanvasStore.getState().selection;
  if (selection.size === 0) return [];
  return materializeElements(runtime.doc).filter((element) => selection.has(element.id));
}

export function deleteSelectedElements(runtime: BoardRuntime): void {
  const state = useCanvasStore.getState();
  if (!state.canEdit || state.selection.size === 0) return;
  runtime.history.stopCapturing();
  deleteElements(runtime.doc, [...state.selection]);
  runtime.history.stopCapturing();
  state.clearSelection();
  state.setEditingId(null);
  runtime.notifyLocalEdit();
}

export function copySelectedElements(runtime: BoardRuntime): CanvasElement[] {
  const state = useCanvasStore.getState();
  if (state.selection.size === 0) return [];
  const copied = copyElements(materializeElements(runtime.doc), [...state.selection]);
  if (copied.length > 0) state.setClipboard(copied);
  return copied;
}

export function pasteClipboard(runtime: BoardRuntime): string[] {
  const state = useCanvasStore.getState();
  if (!state.canEdit || state.clipboard.length === 0) return [];
  const offset = 24 * (state.pasteCount + 1);
  const pasted = preparePaste(state.clipboard, {
    offset,
    newId: () => createElementId(),
    zKeys: zKeysForAppend(runtime.doc, state.clipboard.length),
  });
  runtime.history.stopCapturing();
  createElements(runtime.doc, pasted);
  runtime.history.stopCapturing();
  state.setSelection(pasted.map((element) => element.id));
  state.bumpPasteCount();
  runtime.notifyLocalEdit();
  return pasted.map((element) => element.id);
}

/** Duplicates the current selection with a small offset and selects the copies. */
export function duplicateSelection(runtime: BoardRuntime, offset = 24): string[] {
  const state = useCanvasStore.getState();
  if (!state.canEdit) return [];
  const source = selectedElements(runtime);
  if (source.length === 0) return [];
  const copies = copyElements(source, source.map((element) => element.id));
  const pasted = preparePaste(copies, {
    offset,
    newId: () => createElementId(),
    zKeys: zKeysForAppend(runtime.doc, copies.length),
  });
  runtime.history.stopCapturing();
  createElements(runtime.doc, pasted);
  runtime.history.stopCapturing();
  state.setSelection(pasted.map((element) => element.id));
  runtime.notifyLocalEdit();
  return pasted.map((element) => element.id);
}

export function nudgeSelection(runtime: BoardRuntime, dx: number, dy: number): void {
  const state = useCanvasStore.getState();
  if (!state.canEdit || state.selection.size === 0) return;
  const moves = selectedElements(runtime)
    .filter((element): element is Exclude<CanvasElement, { type: "connector" }> => element.type !== "connector")
    .map((element) => ({ id: element.id, x: element.x + dx, y: element.y + dy }));
  if (moves.length === 0) return;
  moveElements(runtime.doc, moves);
  runtime.notifyLocalEdit();
}

/**
 * Replaces the canvas contents with a version-history snapshot as one local
 * transaction. Collaborators receive the change through normal sync and the
 * restore itself can be undone like any other edit.
 */
export function restoreElementsFromSnapshot(
  runtime: BoardRuntime,
  elements: CanvasElement[],
): CanvasElement[] {
  const state = useCanvasStore.getState();
  if (!state.canEdit) return [];
  runtime.history.stopCapturing();
  const restored = replaceElements(runtime.doc, elements);
  runtime.history.stopCapturing();
  state.clearSelection();
  state.setEditingId(null);
  runtime.notifyLocalEdit();
  return restored;
}

export function applyStyleToSelection(runtime: BoardRuntime, patch: Partial<ElementStyle>): void {
  const state = useCanvasStore.getState();
  if (!state.canEdit || state.selection.size === 0) return;
  const ids = [...state.selection];
  runtime.history.stopCapturing();
  for (const id of ids) {
    setElementStyle(runtime.doc, id, patch);
  }
  runtime.history.stopCapturing();
  runtime.notifyLocalEdit();
}

export function changeSelectionZOrder(runtime: BoardRuntime, action: ZOrderAction): boolean {
  const state = useCanvasStore.getState();
  if (!state.canEdit || state.selection.size === 0) return false;
  runtime.history.stopCapturing();
  const changed = changeZOrder(runtime.doc, [...state.selection], action);
  runtime.history.stopCapturing();
  if (changed) runtime.notifyLocalEdit();
  return changed;
}
