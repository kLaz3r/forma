"use client";

import * as React from "react";
import { materializeElements } from "@forma/canvas-core";
import {
  copySelectedElements,
  deleteSelectedElements,
  duplicateSelection,
  nudgeSelection,
  pasteClipboard,
} from "../actions";
import { useBoardRuntime } from "../runtime";
import { useCanvasStore, type Tool } from "../store";

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

const TOOL_KEYS: Record<string, Tool> = {
  v: "select",
  h: "hand",
  r: "rectangle",
  o: "ellipse",
  d: "diamond",
  s: "sticky",
  t: "text",
  c: "connector",
  p: "pen",
};

/**
 * Global canvas shortcuts. Shortcuts are ignored while typing in inputs,
 * textareas (including the canvas text editor) or contenteditable elements.
 */
export function useKeyboardShortcuts(): void {
  const runtime = useBoardRuntime();

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const state = useCanvasStore.getState();
      if (isEditableTarget(event.target) || state.editingId !== null) return;
      if (state.accessRevoked) return;

      const mod = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();

      // Space + drag pans the canvas.
      if (event.code === "Space" || key === " ") {
        event.preventDefault();
        if (!event.repeat) state.setSpaceDown(true);
        return;
      }

      if (mod && key === "z") {
        event.preventDefault();
        if (event.shiftKey) runtime.history.redo();
        else runtime.history.undo();
        runtime.notifyLocalEdit();
        return;
      }
      if (mod && key === "y") {
        event.preventDefault();
        runtime.history.redo();
        runtime.notifyLocalEdit();
        return;
      }
      if (mod && key === "a") {
        event.preventDefault();
        state.setSelection(materializeElements(runtime.doc).map((element) => element.id));
        return;
      }
      if (mod && key === "c") {
        if (state.selection.size > 0) copySelectedElements(runtime);
        return;
      }
      if (mod && key === "v") {
        if (state.canEdit && state.clipboard.length > 0) {
          event.preventDefault();
          pasteClipboard(runtime);
        }
        return;
      }
      if (mod && key === "d") {
        if (state.canEdit && state.selection.size > 0) {
          event.preventDefault();
          duplicateSelection(runtime);
        }
        return;
      }
      if (mod || event.altKey) return;

      if (key === "delete" || key === "backspace") {
        if (state.canEdit && state.selection.size > 0) {
          event.preventDefault();
          deleteSelectedElements(runtime);
        }
        return;
      }
      if (key === "escape") {
        if (state.tool !== "select") state.setTool("select");
        else if (state.selection.size > 0) state.clearSelection();
        return;
      }
      if (key.startsWith("arrow")) {
        if (!state.canEdit || state.selection.size === 0) return;
        const step = event.shiftKey ? 10 : 1;
        const dx = key === "arrowleft" ? -step : key === "arrowright" ? step : 0;
        const dy = key === "arrowup" ? -step : key === "arrowdown" ? step : 0;
        if (dx !== 0 || dy !== 0) {
          event.preventDefault();
          nudgeSelection(runtime, dx, dy);
        }
        return;
      }
      const tool = TOOL_KEYS[key];
      if (tool) {
        if (!state.canEdit && tool !== "select" && tool !== "hand") return;
        state.setTool(tool);
      }
    };

    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === "Space" || event.key === " ") {
        useCanvasStore.getState().setSpaceDown(false);
      }
    };
    const onBlur = () => {
      useCanvasStore.getState().setSpaceDown(false);
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [runtime]);
}
