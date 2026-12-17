"use client";

import * as React from "react";
import {
  estimateTextHeight,
  MAX_STICKY_LENGTH,
  MAX_TEXT_LENGTH,
  patchElement,
  readElement,
  STICKY_PADDING,
  TEXT_LINE_HEIGHT,
  TEXT_PADDING,
  type ElementPatch,
  type TextElement,
  type StickyElement,
} from "@forma/canvas-core";
import { useBoardRuntime, type BoardRuntime } from "../runtime";
import { useCanvasStore } from "../store";

function readTextual(doc: BoardRuntime["doc"], id: string): TextElement | StickyElement | null {
  const element = readElement(doc, id);
  return element && (element.type === "text" || element.type === "sticky") ? element : null;
}

/**
 * In-place text editor: a transparent textarea positioned over the element in
 * screen space. The underlying Konva text is hidden while editing.
 */
export function TextEditorOverlay() {
  const runtime = useBoardRuntime();
  const editingId = useCanvasStore((state) => state.editingId);
  const canEdit = useCanvasStore((state) => state.canEdit);
  const viewport = useCanvasStore((state) => state.viewport);
  const elementsVersion = useCanvasStore((state) => state.elementsVersion);

  if (!editingId || !canEdit) return null;
  const element = readTextual(runtime.doc, editingId);
  if (!element) return null;

  return (
    <TextEditorArea
      key={editingId}
      editingId={editingId}
      runtime={runtime}
      initialText={element.text}
      scale={viewport.scale}
      offsetX={viewport.x}
      offsetY={viewport.y}
      version={elementsVersion}
    />
  );
}

function TextEditorArea({
  editingId,
  runtime,
  initialText,
  scale,
  offsetX,
  offsetY,
}: {
  editingId: string;
  runtime: BoardRuntime;
  initialText: string;
  scale: number;
  offsetX: number;
  offsetY: number;
  version: number;
}) {
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);
  const [value, setValue] = React.useState(initialText);
  const valueRef = React.useRef(initialText);
  const finishedRef = React.useRef(false);
  const commitTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const element = readTextual(runtime.doc, editingId);

  const commit = React.useCallback(
    (nextValue: string, exit: boolean) => {
      if (exit) runtime.history.stopCapturing();
      const current = readTextual(runtime.doc, editingId);
      if (current) {
        const maxLength = current.type === "text" ? MAX_TEXT_LENGTH : MAX_STICKY_LENGTH;
        const text = nextValue.slice(0, maxLength);
        const patch: ElementPatch = { text };
        if (current.type === "text") {
          patch.height = Math.max(
            current.style.fontSize * 1.3 + 8,
            estimateTextHeight(text || " ", current.style.fontSize, current.width),
          );
        }
        const textChanged = text !== current.text;
        const heightChanged = patch.height !== undefined && patch.height !== current.height;
        if (textChanged || heightChanged) {
          patchElement(runtime.doc, editingId, patch);
          runtime.notifyLocalEdit();
        }
      }
      if (exit) {
        runtime.history.stopCapturing();
        useCanvasStore.getState().setEditingId(null);
      }
    },
    [runtime, editingId],
  );

  React.useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.focus({ preventScroll: true });
    const end = textarea.value.length;
    textarea.setSelectionRange(end, end);
    runtime.history.stopCapturing();
    return () => {
      if (commitTimerRef.current) {
        clearTimeout(commitTimerRef.current);
        commitTimerRef.current = null;
      }
    };
  }, [runtime]);

  const finish = React.useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    if (commitTimerRef.current) {
      clearTimeout(commitTimerRef.current);
      commitTimerRef.current = null;
    }
    commit(valueRef.current, true);
  }, [commit]);

  const handleChange = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
    const next = event.target.value;
    valueRef.current = next;
    setValue(next);
    if (commitTimerRef.current) clearTimeout(commitTimerRef.current);
    commitTimerRef.current = setTimeout(() => {
      commitTimerRef.current = null;
      commit(valueRef.current, false);
    }, 220);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Escape" || (event.key === "Enter" && (event.metaKey || event.ctrlKey))) {
      event.preventDefault();
      event.stopPropagation();
      event.nativeEvent.stopImmediatePropagation?.();
      finish();
    }
  };

  if (!element) return null;
  const isSticky = element.type === "sticky";
  const fontSize = element.style.fontSize * scale;
  const style: React.CSSProperties = {
    position: "absolute",
    left: element.x * scale + offsetX,
    top: element.y * scale + offsetY,
    width: element.width * scale,
    height: element.height * scale,
    transform: element.rotation ? `rotate(${element.rotation}deg)` : undefined,
    transformOrigin: "center center",
    padding: (isSticky ? STICKY_PADDING : TEXT_PADDING) * scale,
    fontSize,
    lineHeight: String(TEXT_LINE_HEIGHT),
    fontFamily: "inherit",
    fontWeight: 400,
    color: element.style.textColor,
    background: isSticky
      ? element.style.fill === "transparent"
        ? "#FEF3C7"
        : element.style.fill
      : "transparent",
    borderRadius: isSticky ? 8 * scale : 0,
    outline: "none",
    resize: "none",
    overflow: "hidden",
    boxShadow: isSticky ? undefined : "0 0 0 2px rgba(99, 102, 241, 0.55)",
    caretColor: "#4F46E5",
  };

  return (
    <textarea
      ref={textareaRef}
      value={value}
      onChange={handleChange}
      onBlur={finish}
      onKeyDown={handleKeyDown}
      spellCheck={false}
      autoCapitalize="sentences"
      aria-label="Edit text"
      data-testid="canvas-text-editor"
      maxLength={isSticky ? MAX_STICKY_LENGTH : MAX_TEXT_LENGTH}
      className="z-overlay m-0 block border-0"
      style={style}
    />
  );
}
