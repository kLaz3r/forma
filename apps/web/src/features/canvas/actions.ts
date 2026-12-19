"use client";

import {
  alignElements,
  assignElementsToFrame,
  changeZOrder,
  copyElements,
  createElement,
  createElementId,
  createElements,
  createFrameElement,
  deleteElements,
  distributeElements,
  expandSelectionForMovement,
  expandGroupSelection,
  frameContents,
  getElementsBounds,
  groupElements,
  isFrameElement,
  materializeElements,
  moveElements,
  nextFrameName,
  nextTopZ,
  patchElement,
  preparePaste,
  replaceElements,
  screenToWorld,
  setElementStyle,
  syncFrameMembership,
  translateElements,
  ungroupElements,
  zKeysForAppend,
  type AlignAction,
  type CanvasElement,
  type DistributeAxis,
  type ElementStyle,
  type FrameElement,
  type Point,
  type ZOrderAction,
} from "@forma/canvas-core";
import type { CanvasComponent } from "./lib/component-library";
import type { BoardRuntime } from "./runtime";
import { useCanvasStore } from "./store";

function selectedElements(runtime: BoardRuntime): CanvasElement[] {
  const selection = useCanvasStore.getState().selection;
  if (selection.size === 0) return [];
  return materializeElements(runtime.doc).filter(
    (element) => selection.has(element.id) && !element.locked && !element.hidden,
  );
}

export function deleteSelectedElements(runtime: BoardRuntime): void {
  const state = useCanvasStore.getState();
  if (!state.canEdit || state.selection.size === 0) return;
  const ids = selectedElements(runtime).map((element) => element.id);
  if (ids.length === 0) return;
  const all = materializeElements(runtime.doc);
  const deletedSet = new Set(ids);
  const deletedFrameIds = new Set(
    all
      .filter((element) => deletedSet.has(element.id) && isFrameElement(element))
      .map((element) => element.id),
  );
  runtime.history.stopCapturing();
  if (deletedFrameIds.size > 0) {
    for (const element of all) {
      if (element.frameId && deletedFrameIds.has(element.frameId)) {
        patchElement(runtime.doc, element.id, { frameId: null });
      }
    }
  }
  for (const element of all) {
    if (
      element.type === "text" &&
      element.containerId &&
      deletedSet.has(element.containerId) &&
      !deletedSet.has(element.id)
    ) {
      patchElement(runtime.doc, element.id, { containerId: null });
    }
  }
  deleteElements(runtime.doc, ids);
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

/** Copies the selection to the internal clipboard and removes it. */
export function cutSelectedElements(runtime: BoardRuntime): string[] {
  const state = useCanvasStore.getState();
  if (!state.canEdit || state.selection.size === 0) return [];
  const copied = copySelectedElements(runtime);
  if (copied.length === 0) return [];
  deleteSelectedElements(runtime);
  return copied.map((element) => element.id);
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
  syncFrameMembership(
    runtime.doc,
    pasted.filter((element) => !isFrameElement(element)).map((element) => element.id),
  );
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
  syncFrameMembership(
    runtime.doc,
    pasted.filter((element) => !isFrameElement(element)).map((element) => element.id),
  );
  runtime.history.stopCapturing();
  state.setSelection(pasted.map((element) => element.id));
  runtime.notifyLocalEdit();
  return pasted.map((element) => element.id);
}

export function nudgeSelection(runtime: BoardRuntime, dx: number, dy: number): void {
  const state = useCanvasStore.getState();
  if (!state.canEdit || state.selection.size === 0) return;
  const elements = materializeElements(runtime.doc);
  const ids = expandSelectionForMovement(elements, state.selection);
  const moves = elements
    .filter((element) => ids.has(element.id))
    .filter((element): element is Exclude<CanvasElement, { type: "connector" }> => element.type !== "connector")
    .map((element) => ({ id: element.id, x: element.x + dx, y: element.y + dy }));
  if (moves.length === 0) return;
  moveElements(runtime.doc, moves);
  syncFrameMembership(runtime.doc, moves.map((move) => move.id));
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
  const ids = selectedElements(runtime).map((element) => element.id);
  if (ids.length === 0) return;
  runtime.history.stopCapturing();
  for (const id of ids) {
    setElementStyle(runtime.doc, id, patch);
  }
  runtime.history.stopCapturing();
  runtime.notifyLocalEdit();
}

export function alignSelection(runtime: BoardRuntime, action: AlignAction): boolean {
  const state = useCanvasStore.getState();
  if (!state.canEdit || state.selection.size < 2) return false;
  runtime.history.stopCapturing();
  const changed = alignElements(runtime.doc, [...state.selection], action);
  runtime.history.stopCapturing();
  if (changed) runtime.notifyLocalEdit();
  return changed;
}

export function distributeSelection(runtime: BoardRuntime, axis: DistributeAxis): boolean {
  const state = useCanvasStore.getState();
  if (!state.canEdit || state.selection.size < 3) return false;
  runtime.history.stopCapturing();
  const changed = distributeElements(runtime.doc, [...state.selection], axis);
  runtime.history.stopCapturing();
  if (changed) runtime.notifyLocalEdit();
  return changed;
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

/** Groups the current selection under a fresh shared group id. */
export function groupSelection(runtime: BoardRuntime): string | null {
  const state = useCanvasStore.getState();
  if (!state.canEdit || state.selection.size < 2) return null;
  runtime.history.stopCapturing();
  const result = groupElements(runtime.doc, [...state.selection], createElementId());
  runtime.history.stopCapturing();
  if (result) runtime.notifyLocalEdit();
  return result?.groupId ?? null;
}

/** Removes group membership from every group touched by the selection. */
export function ungroupSelection(runtime: BoardRuntime): boolean {
  const state = useCanvasStore.getState();
  if (!state.canEdit || state.selection.size === 0) return false;
  runtime.history.stopCapturing();
  const changed = ungroupElements(runtime.doc, [...state.selection]);
  runtime.history.stopCapturing();
  if (changed) runtime.notifyLocalEdit();
  return changed;
}

export function setSelectionLocked(runtime: BoardRuntime, locked: boolean): boolean {
  const state = useCanvasStore.getState();
  if (!state.canEdit || state.selection.size === 0) return false;
  const elements = materializeElements(runtime.doc).filter(
    (element) => state.selection.has(element.id) && !element.hidden,
  );
  if (elements.length === 0) return false;
  runtime.history.stopCapturing();
  for (const element of elements) {
    if ((element.locked === true) !== locked) {
      patchElement(runtime.doc, element.id, { locked });
    }
  }
  runtime.history.stopCapturing();
  runtime.notifyLocalEdit();
  return true;
}

/** Selects all unlocked elements inside a frame (or the selected frame). */
export function selectFrameContents(runtime: BoardRuntime, frameId?: string): string[] {
  const state = useCanvasStore.getState();
  const elements = materializeElements(runtime.doc);
  const targetId =
    frameId ??
    elements.find((element) => state.selection.has(element.id) && isFrameElement(element))?.id;
  if (!targetId) return [];
  const ids = frameContents(elements, targetId).map((element) => element.id);
  if (ids.length > 0) state.setSelection(ids);
  return ids;
}

/** Wraps the selected elements in a new named frame. */
export function createFrameFromSelection(runtime: BoardRuntime): FrameElement | null {
  const state = useCanvasStore.getState();
  if (!state.canEdit || state.selection.size === 0) return null;
  const elements = materializeElements(runtime.doc);
  const selected = elements.filter(
    (element) =>
      state.selection.has(element.id) &&
      !isFrameElement(element) &&
      !element.locked &&
      !element.hidden,
  );
  const bounds = getElementsBounds(selected);
  if (!bounds) return null;
  const padding = 32;
  const frame = createFrameElement({
    id: createElementId(),
    x: Math.round((bounds.x - padding) * 100) / 100,
    y: Math.round((bounds.y - padding) * 100) / 100,
    width: Math.round((bounds.width + padding * 2) * 100) / 100,
    height: Math.round((bounds.height + padding * 2) * 100) / 100,
    z: nextTopZ(runtime.doc),
    name: nextFrameName(elements),
  });
  runtime.history.stopCapturing();
  createElement(runtime.doc, frame);
  syncFrameMembership(
    runtime.doc,
    elements.filter((element) => !isFrameElement(element)).map((element) => element.id),
  );
  assignElementsToFrame(
    runtime.doc,
    frame.id,
    selected.map((element) => element.id),
  );
  runtime.history.stopCapturing();
  useCanvasStore.getState().setSelection([frame.id]);
  runtime.notifyLocalEdit();
  return frame;
}

/**
 * Inserts a saved reusable component with fresh ids, centred on a world point
 * (or the current viewport centre when omitted).
 */
export function insertComponent(
  runtime: BoardRuntime,
  component: CanvasComponent,
  worldPoint: Point | null = null,
): string[] {
  const state = useCanvasStore.getState();
  if (!state.canEdit || component.elements.length === 0) return [];
  const center =
    worldPoint ??
    screenToWorld(
      { x: state.stageSize.width / 2, y: state.stageSize.height / 2 },
      state.viewport,
    );
  const prepared = preparePaste(component.elements, {
    offset: 0,
    newId: () => createElementId(),
    zKeys: zKeysForAppend(runtime.doc, component.elements.length),
  });
  const dx = center.x - component.width / 2;
  const dy = center.y - component.height / 2;
  const placed = translateElements(prepared, dx, dy);
  runtime.history.stopCapturing();
  createElements(runtime.doc, placed);
  syncFrameMembership(
    runtime.doc,
    placed.filter((element) => !isFrameElement(element)).map((element) => element.id),
  );
  runtime.history.stopCapturing();
  state.setSelection(placed.map((element) => element.id));
  runtime.notifyLocalEdit();
  return placed.map((element) => element.id);
}

/** Expand a selection so selecting one grouped element selects the whole group. */
export function expandSelectionByGroups(
  runtime: BoardRuntime,
  ids: Iterable<string>,
): string[] {
  const elements = materializeElements(runtime.doc);
  return [...expandGroupSelection(elements, ids)].filter((id) => {
    const element = elements.find((candidate) => candidate.id === id);
    return element && !element.locked && !element.hidden;
  });
}
