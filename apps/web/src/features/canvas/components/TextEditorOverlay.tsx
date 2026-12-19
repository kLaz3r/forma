"use client";

import * as React from "react";
import type * as Y from "yjs";
import {
  ensureElementYText,
  estimateTextHeight,
  getCanvasPalette,
  getCenteredTextPosition,
  isShapeElement,
  LOCAL_ORIGIN,
  mapCanvasColor,
  MAX_STICKY_LENGTH,
  MAX_TEXT_LENGTH,
  patchElement,
  readElement,
  STICKY_PADDING,
  TEXT_LINE_HEIGHT,
  TEXT_PADDING,
  updateElementText,
  type ElementPatch,
  type TextElement,
  type StickyElement,
} from "@forma/canvas-core";
import { useTheme } from "@/components/theme-provider";
import { useBoardRuntime, type BoardRuntime } from "../runtime";
import { useCanvasStore } from "../store";

function readTextual(doc: BoardRuntime["doc"], id: string): TextElement | StickyElement | null {
  const element = readElement(doc, id);
  return element && (element.type === "text" || element.type === "sticky") ? element : null;
}

function transformIndexByDelta(
  delta: readonly { retain?: number; insert?: unknown; delete?: number }[],
  position: number,
): number {
  let oldIndex = 0;
  let nextPosition = position;
  for (const operation of delta) {
    if (operation.retain !== undefined) {
      oldIndex += operation.retain;
    } else if (operation.insert !== undefined) {
      const insertedLength =
        typeof operation.insert === "string" ? operation.insert.length : 1;
      if (oldIndex <= nextPosition) nextPosition += insertedLength;
    } else if (operation.delete !== undefined) {
      const deleteEnd = oldIndex + operation.delete;
      if (deleteEnd <= nextPosition) nextPosition -= operation.delete;
      else if (oldIndex < nextPosition) nextPosition = oldIndex;
      oldIndex = deleteEnd;
    }
  }
  return Math.max(0, nextPosition);
}

/**
 * In-place collaborative text editor: a transparent textarea positioned over
 * the element in screen space, bound directly to the element's Y.Text.
 */
export function TextEditorOverlay() {
  const runtime = useBoardRuntime();
  const editingId = useCanvasStore((state) => state.editingId);
  const canEdit = useCanvasStore((state) => state.canEdit);
  const viewport = useCanvasStore((state) => state.viewport);
  const elementsVersion = useCanvasStore((state) => state.elementsVersion);
  const presence = useCanvasStore((state) => state.presence);

  const remoteEditors = React.useMemo(() => {
    if (!editingId) return [];
    return presence.filter((entry) => entry.state.textCursor?.elementId === editingId);
  }, [editingId, presence]);

  if (!editingId || !canEdit) return null;
  const element = readTextual(runtime.doc, editingId);
  if (!element) return null;

  const isSticky = element.type === "sticky";

  return (
    <>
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
      {remoteEditors.length > 0 ? (
        <div
          className="pointer-events-none absolute z-overlay flex flex-wrap gap-1"
          style={{
            left: element.x * viewport.scale + viewport.x,
            top: element.y * viewport.scale + viewport.y - (isSticky ? 18 : 22) * viewport.scale,
            maxWidth: Math.max(120, element.width * viewport.scale),
          }}
          data-testid="remote-text-presence"
        >
          {remoteEditors.map((entry) => {
            const state = entry.state;
            return (
              <span
                key={entry.clientId}
                className="rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white shadow-sm"
                style={{ backgroundColor: state.user.color }}
                title={`${state.user.name} is editing this text`}
              >
                {state.user.name}
              </span>
            );
          })}
        </div>
      ) : null}
    </>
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
  const { theme } = useTheme();
  const palette = getCanvasPalette(theme);
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);
  const yTextRef = React.useRef<Y.Text | null>(null);
  const valueRef = React.useRef(initialText);
  const [value, setValue] = React.useState(initialText);
  const finishedRef = React.useRef(false);
  const pendingSelectionRef = React.useRef<{ start: number; end: number } | null>(null);
  const heightTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const composingRef = React.useRef(false);

  const element = readTextual(runtime.doc, editingId);

  const flushHeight = React.useCallback(
    (nextText?: string) => {
      const current = readTextual(runtime.doc, editingId);
      if (!current || current.type !== "text") return;
      const text = nextText ?? yTextRef.current?.toString() ?? valueRef.current;
      const height = Math.max(
        current.style.fontSize * 1.3 + 8,
        estimateTextHeight(text || " ", current.style.fontSize, current.width),
      );
      const patch: ElementPatch = {};
      if (Math.abs(height - current.height) > 0.5) patch.height = height;
      if (current.containerId) {
        const container = readElement(runtime.doc, current.containerId);
        if (container && isShapeElement(container)) {
          const position = getCenteredTextPosition(container, current.width, height);
          if (
            Math.abs(position.x - current.x) > 0.01 ||
            Math.abs(position.y - current.y) > 0.01 ||
            Math.abs(container.rotation - current.rotation) > 0.01
          ) {
            patch.x = position.x;
            patch.y = position.y;
            patch.rotation = container.rotation;
          }
        }
      }
      if (Object.keys(patch).length > 0) {
        patchElement(runtime.doc, editingId, patch, LOCAL_ORIGIN);
        runtime.notifyLocalEdit();
      }
    },
    [runtime, editingId],
  );

  const scheduleHeight = React.useCallback(
    (nextText: string) => {
      if (heightTimerRef.current) clearTimeout(heightTimerRef.current);
      heightTimerRef.current = setTimeout(() => {
        heightTimerRef.current = null;
        flushHeight(nextText);
      }, 120);
    },
    [flushHeight],
  );

  const publishSelection = React.useCallback(() => {
    const textarea = textareaRef.current;
    const awareness = runtime.awareness;
    if (!awareness) return;
    if (!textarea) {
      awareness.setLocalStateField("textCursor", null);
      return;
    }
    awareness.setLocalStateField("textCursor", {
      elementId: editingId,
      anchor: textarea.selectionStart,
      head: textarea.selectionEnd,
    });
  }, [runtime, editingId]);

  React.useEffect(() => {
    const ytext = ensureElementYText(runtime.doc, editingId);
    yTextRef.current = ytext;
    const textarea = textareaRef.current;
    if (ytext) {
      const initial = ytext.toString();
      valueRef.current = initial;
      setValue(initial);
      const handler = (
        event: Y.YTextEvent,
        transaction: Y.Transaction,
      ) => {
        const nextText = ytext.toString();
        if (transaction.origin !== LOCAL_ORIGIN && textarea && !composingRef.current) {
          const start = textarea.selectionStart ?? nextText.length;
          const end = textarea.selectionEnd ?? nextText.length;
          const nextStart = transformIndexByDelta(event.delta, start);
          const nextEnd = transformIndexByDelta(event.delta, end);
          pendingSelectionRef.current = {
            start: Math.min(nextStart, nextEnd),
            end: Math.max(nextStart, nextEnd),
          };
        }
        valueRef.current = nextText;
        setValue(nextText);
        if (readTextual(runtime.doc, editingId)?.type === "text") {
          scheduleHeight(nextText);
        }
      };
      ytext.observe(handler);
      runtime.history.stopCapturing();
      if (textarea) {
        textarea.focus({ preventScroll: true });
        const end = ytext.length;
        textarea.setSelectionRange(end, end);
        publishSelection();
      }
      return () => {
        ytext.unobserve(handler);
        if (heightTimerRef.current) {
          clearTimeout(heightTimerRef.current);
          heightTimerRef.current = null;
        }
        runtime.awareness?.setLocalStateField("textCursor", null);
      };
    }
    runtime.history.stopCapturing();
    if (textarea) {
      textarea.focus({ preventScroll: true });
      const end = textarea.value.length;
      textarea.setSelectionRange(end, end);
      publishSelection();
    }
    return () => {
      if (heightTimerRef.current) {
        clearTimeout(heightTimerRef.current);
        heightTimerRef.current = null;
      }
      runtime.awareness?.setLocalStateField("textCursor", null);
    };
  }, [runtime, editingId, scheduleHeight, publishSelection]);

  React.useLayoutEffect(() => {
    const pending = pendingSelectionRef.current;
    const textarea = textareaRef.current;
    if (!pending || !textarea) return;
    pendingSelectionRef.current = null;
    textarea.setSelectionRange(pending.start, pending.end);
    publishSelection();
  }, [value, publishSelection]);

  const finish = React.useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    if (heightTimerRef.current) {
      clearTimeout(heightTimerRef.current);
      heightTimerRef.current = null;
    }
    flushHeight();
    runtime.history.stopCapturing();
    runtime.awareness?.setLocalStateField("textCursor", null);
    useCanvasStore.getState().setEditingId(null);
  }, [runtime, flushHeight]);

  const handleChange = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
    const current = readTextual(runtime.doc, editingId);
    const maxLength = current?.type === "sticky" ? MAX_STICKY_LENGTH : MAX_TEXT_LENGTH;
    const raw = event.target.value;
    const next = raw.slice(0, maxLength);
    if (next !== raw) event.target.value = next;
    if (!yTextRef.current) {
      yTextRef.current = ensureElementYText(runtime.doc, editingId);
    }
    const changed = updateElementText(runtime.doc, editingId, next, LOCAL_ORIGIN);
    if (changed) {
      runtime.notifyLocalEdit();
      if (current?.type === "text") scheduleHeight(next);
    } else if (valueRef.current !== next) {
      valueRef.current = next;
      setValue(next);
    }
    publishSelection();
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
  const textColor = mapCanvasColor(element.style.textColor, theme);
  const styledFill = mapCanvasColor(element.style.fill, theme);
  const stickyBackground = isSticky
    ? styledFill === "transparent"
      ? palette.stickyFallbackFill
      : styledFill
    : "transparent";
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
    fontWeight: element.style.fontWeight === "bold" ? 700 : 400,
    fontStyle: element.style.fontStyle,
    textDecoration: element.style.textDecoration === "underline" ? "underline" : "none",
    textAlign: element.style.textAlign,
    color: textColor,
    background: stickyBackground,
    borderRadius: isSticky ? 8 * scale : 0,
    outline: "none",
    resize: "none",
    overflow: "hidden",
    boxShadow: isSticky ? undefined : `0 0 0 2px ${palette.draftSelection}8c`,
    caretColor: palette.selection,
  };

  return (
    <textarea
      ref={textareaRef}
      value={value}
      onChange={handleChange}
      onBlur={finish}
      onKeyDown={handleKeyDown}
      onSelect={publishSelection}
      onMouseUp={publishSelection}
      onKeyUp={publishSelection}
      onCompositionStart={() => {
        composingRef.current = true;
      }}
      onCompositionEnd={() => {
        composingRef.current = false;
        publishSelection();
      }}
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
