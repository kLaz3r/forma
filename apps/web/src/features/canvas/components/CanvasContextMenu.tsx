"use client";

import * as React from "react";
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpToLine,
  BoxSelect,
  ClipboardPaste,
  Copy,
  CopyPlus,
  Group,
  Lock,
  LockOpen,
  Maximize2,
  MousePointer2,
  PackagePlus,
  Pencil,
  Scissors,
  Trash2,
  Ungroup,
  type LucideIcon,
} from "lucide-react";
import {
  fitBounds,
  getElementsBounds,
  lookupFromElements,
  materializeElements,
  readElement,
} from "@forma/canvas-core";
import { cn } from "@/lib/utils";
import {
  changeSelectionZOrder,
  copySelectedElements,
  cutSelectedElements,
  deleteSelectedElements,
  duplicateSelection,
  groupSelection,
  pasteClipboard,
  selectFrameContents,
  setSelectionLocked,
  ungroupSelection,
} from "../actions";
import { useBoardRuntime } from "../runtime";
import { useCanvasStore } from "../store";

export interface CanvasContextMenuProps {
  /** Position relative to the canvas container. */
  x: number;
  y: number;
  elementId: string | null;
  onClose: () => void;
}

function MenuItem({
  icon: Icon,
  label,
  onSelect,
  disabled,
}: {
  icon: LucideIcon;
  label: string;
  onSelect: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={onSelect}
      className={cn(
        "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-foreground transition-colors",
        "hover:bg-surface-muted focus-visible:bg-surface-muted focus-visible:outline-none",
        "disabled:pointer-events-none disabled:opacity-40",
      )}
    >
      <Icon className="size-4 text-muted-foreground" />
      {label}
    </button>
  );
}

function MenuSeparator() {
  return <div role="separator" className="my-1 h-px bg-border" />;
}

/**
 * Right-click menu for the canvas. Shows element actions when opened on an
 * element and canvas actions when opened on empty space.
 */
export function CanvasContextMenu({ x, y, elementId, onClose }: CanvasContextMenuProps) {
  const runtime = useBoardRuntime();
  const ref = React.useRef<HTMLDivElement>(null);
  const selection = useCanvasStore((state) => state.selection);
  const canEdit = useCanvasStore((state) => state.canEdit);
  const clipboard = useCanvasStore((state) => state.clipboard);
  const editingId = useCanvasStore((state) => state.editingId);
  const isGuest = useCanvasStore((state) => state.isGuest);

  React.useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (ref.current && event.target instanceof Node && ref.current.contains(event.target)) {
        return;
      }
      onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose]);

  const run = (action: () => void) => () => {
    action();
    onClose();
  };

  const target = elementId ? readElement(runtime.doc, elementId) : null;
  const selectedElements = materializeElements(runtime.doc).filter((element) =>
    selection.has(element.id),
  );
  const hasGroup = selectedElements.some((element) => Boolean(element.groupId));
  const allLocked =
    selectedElements.length > 0 && selectedElements.every((element) => element.locked === true);
  const canEditText =
    canEdit &&
    editingId === null &&
    selection.size === 1 &&
    target !== null &&
    (target.type === "text" || target.type === "sticky");
  const hasSelection = selection.size > 0;

  const editText = () => {
    if (!elementId) return;
    runtime.history.stopCapturing();
    useCanvasStore.getState().setSelection([elementId]);
    useCanvasStore.getState().setEditingId(elementId);
  };

  const selectAll = () => {
    useCanvasStore
      .getState()
      .setSelection(materializeElements(runtime.doc).map((element) => element.id));
  };

  const fitContent = () => {
    const state = useCanvasStore.getState();
    const elements = materializeElements(runtime.doc);
    const bounds = getElementsBounds(elements, lookupFromElements(elements));
    state.setViewport(fitBounds(bounds, state.stageSize, { padding: 80, maxScale: 1 }));
  };

  return (
    <div
      ref={ref}
      role="menu"
      aria-label={elementId ? "Element actions" : "Canvas actions"}
      data-testid="canvas-context-menu"
      className="forma-rise absolute z-panel w-52 rounded-xl border border-border bg-card p-1 shadow-lg"
      style={{ left: x, top: y }}
      onContextMenu={(event) => event.preventDefault()}
    >
      {elementId ? (
        <>
          {canEditText ? (
            <>
              <MenuItem icon={Pencil} label="Edit text" onSelect={run(editText)} />
              <MenuSeparator />
            </>
          ) : null}
          <MenuItem
            icon={CopyPlus}
            label="Duplicate"
            disabled={!canEdit || !hasSelection}
            onSelect={run(() => duplicateSelection(runtime))}
          />
          <MenuItem
            icon={Copy}
            label="Copy"
            disabled={!hasSelection}
            onSelect={run(() => copySelectedElements(runtime))}
          />
          <MenuItem
            icon={Scissors}
            label="Cut"
            disabled={!canEdit || !hasSelection}
            onSelect={run(() => cutSelectedElements(runtime))}
          />
          {canEdit && clipboard.length > 0 ? (
            <MenuItem icon={ClipboardPaste} label="Paste" onSelect={run(() => pasteClipboard(runtime))} />
          ) : null}
          {canEdit && hasSelection && !isGuest ? (
            <MenuItem
              icon={PackagePlus}
              label="Save to library…"
              onSelect={run(() => useCanvasStore.getState().setSaveComponentOpen(true))}
            />
          ) : null}
          {canEdit && target?.type === "frame" ? (
            <MenuItem
              icon={BoxSelect}
              label="Select contents"
              onSelect={run(() => selectFrameContents(runtime, target.id))}
            />
          ) : null}
          {canEdit && hasSelection && selection.size >= 2 ? (
            <MenuItem
              icon={Group}
              label="Group"
              onSelect={run(() => groupSelection(runtime))}
            />
          ) : null}
          {canEdit && hasGroup ? (
            <MenuItem
              icon={Ungroup}
              label="Ungroup"
              onSelect={run(() => ungroupSelection(runtime))}
            />
          ) : null}
          {canEdit && hasSelection ? (
            <MenuItem
              icon={allLocked ? LockOpen : Lock}
              label={allLocked ? "Unlock" : "Lock"}
              onSelect={run(() => setSelectionLocked(runtime, !allLocked))}
            />
          ) : null}
          <MenuSeparator />
          <MenuItem
            icon={ArrowUpToLine}
            label="Bring to front"
            disabled={!canEdit || !hasSelection}
            onSelect={run(() => changeSelectionZOrder(runtime, "front"))}
          />
          <MenuItem
            icon={ArrowUp}
            label="Bring forward"
            disabled={!canEdit || !hasSelection}
            onSelect={run(() => changeSelectionZOrder(runtime, "forward"))}
          />
          <MenuItem
            icon={ArrowDown}
            label="Send backward"
            disabled={!canEdit || !hasSelection}
            onSelect={run(() => changeSelectionZOrder(runtime, "backward"))}
          />
          <MenuItem
            icon={ArrowDownToLine}
            label="Send to back"
            disabled={!canEdit || !hasSelection}
            onSelect={run(() => changeSelectionZOrder(runtime, "back"))}
          />
          <MenuSeparator />
          <MenuItem
            icon={Trash2}
            label="Delete"
            disabled={!canEdit || !hasSelection}
            onSelect={run(() => deleteSelectedElements(runtime))}
          />
        </>
      ) : (
        <>
          <MenuItem
            icon={ClipboardPaste}
            label="Paste"
            disabled={!canEdit || clipboard.length === 0}
            onSelect={run(() => pasteClipboard(runtime))}
          />
          <MenuItem icon={MousePointer2} label="Select all" onSelect={run(selectAll)} />
          <MenuItem icon={Maximize2} label="Fit content" onSelect={run(fitContent)} />
        </>
      )}
    </div>
  );
}
