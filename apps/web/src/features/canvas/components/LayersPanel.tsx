"use client";

import * as React from "react";
import {
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Circle,
  Crosshair,
  Diamond,
  Eye,
  EyeOff,
  Frame,
  Image as ImageIcon,
  Layers,
  Lock,
  LockOpen,
  Pencil,
  PenLine,
  Square,
  StickyNote,
  Type,
  type LucideIcon,
} from "lucide-react";
import {
  getElementCenter,
  patchElement,
  type CanvasElement,
  type ElementType,
} from "@forma/canvas-core";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { changeSelectionZOrder } from "../actions";
import { useDocElements } from "../hooks/use-elements";
import { useBoardRuntime } from "../runtime";
import { useCanvasStore } from "../store";

const TYPE_ICONS: Record<ElementType, LucideIcon> = {
  rectangle: Square,
  ellipse: Circle,
  diamond: Diamond,
  text: Type,
  sticky: StickyNote,
  connector: ArrowUpRight,
  freehand: PenLine,
  image: ImageIcon,
  frame: Frame,
};

const TYPE_LABELS: Record<ElementType, string> = {
  rectangle: "Rectangle",
  ellipse: "Ellipse",
  diamond: "Diamond",
  text: "Text",
  sticky: "Sticky note",
  connector: "Connector",
  freehand: "Drawing",
  image: "Image",
  frame: "Frame",
};

function elementLabel(element: CanvasElement): string {
  const custom = element.name?.trim();
  if (custom && custom.length > 0) return custom;
  if (element.type === "text" || element.type === "sticky") {
    const text = element.text.trim().replace(/\s+/g, " ");
    if (text.length > 0) return text.slice(0, 32);
  }
  return TYPE_LABELS[element.type];
}

export function LayersPanel() {
  const runtime = useBoardRuntime();
  const canEdit = useCanvasStore((state) => state.canEdit);
  const selection = useCanvasStore((state) => state.selection);
  const elements = useDocElements(runtime.doc);
  const [open, setOpen] = React.useState(false);
  const [renamingId, setRenamingId] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState("");

  const layers = React.useMemo(() => [...elements].reverse(), [elements]);

  const updateElement = (id: string, patch: Parameters<typeof patchElement>[2]) => {
    runtime.history.stopCapturing();
    patchElement(runtime.doc, id, patch);
    runtime.history.stopCapturing();
    runtime.notifyLocalEdit();
  };

  const deselectIfNeeded = (id: string) => {
    const state = useCanvasStore.getState();
    if (state.selection.has(id)) {
      state.setSelection([...state.selection].filter((selected) => selected !== id));
    }
    if (state.editingId === id) state.setEditingId(null);
  };

  const toggleLocked = (element: CanvasElement) => {
    const next = !(element.locked === true);
    updateElement(element.id, { locked: next });
    if (next) deselectIfNeeded(element.id);
  };

  const toggleHidden = (element: CanvasElement) => {
    const next = !(element.hidden === true);
    updateElement(element.id, { hidden: next });
    if (next) deselectIfNeeded(element.id);
  };

  const startRename = (element: CanvasElement) => {
    if (!canEdit) return;
    setDraft(element.name ?? elementLabel(element));
    setRenamingId(element.id);
  };

  const locate = (element: CanvasElement) => {
    const state = useCanvasStore.getState();
    const center = getElementCenter(element);
    state.setViewport({
      ...state.viewport,
      x: state.stageSize.width / 2 - center.x * state.viewport.scale,
      y: state.stageSize.height / 2 - center.y * state.viewport.scale,
    });
  };

  const reorder = (element: CanvasElement, action: "forward" | "backward") => {
    useCanvasStore.getState().setSelection([element.id]);
    changeSelectionZOrder(runtime, action);
  };

  const commitRename = (element: CanvasElement) => {
    if (renamingId !== element.id) return;
    const name = draft.trim().slice(0, 120);
    setRenamingId(null);
    if (name !== (element.name ?? "")) updateElement(element.id, { name });
  };

  return (
    <div className="relative">
      <Button
        variant={open ? "default" : "outline"}
        size="sm"
        aria-expanded={open}
        aria-controls="layers-panel"
        data-testid="layers-button"
        onClick={() => setOpen((value) => !value)}
      >
        <Layers />
        <span className="hidden md:inline">Layers</span>
      </Button>
      {open ? (
        <div
          id="layers-panel"
          data-testid="layers-panel"
          className="forma-rise absolute right-0 top-10 w-80 overflow-hidden rounded-xl border border-border bg-card shadow-lg"
        >
          <div className="flex items-center justify-between border-b border-border px-3 py-2 text-xs font-medium text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <Layers className="size-3.5" /> Layers
            </span>
            <span className="tabular-nums">{elements.length}</span>
          </div>
          {layers.length === 0 ? (
            <p className="px-3 py-4 text-sm text-muted-foreground">Nothing on this board yet.</p>
          ) : (
            <ul className="scrollbar-thin max-h-[min(60vh,28rem)] divide-y divide-border overflow-y-auto">
              {layers.map((element) => {
                const Icon = TYPE_ICONS[element.type];
                const label = elementLabel(element);
                const locked = element.locked === true;
                const hidden = element.hidden === true;
                const selected = selection.has(element.id);
                return (
                  <li
                    key={element.id}
                    className={cn(
                      "flex items-center gap-1 px-2 py-1.5 text-sm",
                      selected && "bg-primary-soft text-primary-soft-foreground",
                      hidden && "opacity-60",
                    )}
                  >
                    {renamingId === element.id ? (
                      <input
                        autoFocus
                        value={draft}
                        maxLength={120}
                        aria-label="Layer name"
                        data-testid="layer-name-input"
                        onChange={(event) => setDraft(event.target.value)}
                        onBlur={() => commitRename(element)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault();
                            commitRename(element);
                          } else if (event.key === "Escape") {
                            event.preventDefault();
                            setRenamingId(null);
                          }
                        }}
                        className="h-7 min-w-0 flex-1 rounded-md border border-ring bg-card px-2 text-sm text-foreground shadow-xs outline-none ring-2 ring-ring/20"
                      />
                    ) : (
                      <button
                        type="button"
                        disabled={locked || hidden}
                        aria-pressed={selected}
                        title={hidden ? "Hidden layer" : locked ? "Locked layer" : label}
                        onClick={() => {
                          if (locked || hidden) return;
                          const state = useCanvasStore.getState();
                          state.setSelection([element.id]);
                          if (state.editingId !== element.id) state.setEditingId(null);
                        }}
                        onDoubleClick={() => startRename(element)}
                        className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1 py-1 text-left transition-colors hover:bg-surface-muted disabled:cursor-default disabled:hover:bg-transparent"
                      >
                        <Icon className="size-4 shrink-0 text-muted-foreground" />
                        <span className={cn("truncate", element.name?.trim() && "font-medium")}>
                          {label}
                        </span>
                      </button>
                    )}
                    <div className="flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        aria-label={`Locate ${label}`}
                        title="Jump to layer"
                        className="flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground"
                        onClick={() => locate(element)}
                      >
                        <Crosshair className="size-3.5" />
                      </button>
                    {canEdit ? (
                      <>
                        <button
                          type="button"
                          aria-label={`Move ${label} forward`}
                          title="Bring forward"
                          disabled={locked || hidden}
                          className="flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
                          onClick={() => reorder(element, "forward")}
                        >
                          <ChevronUp className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Move ${label} backward`}
                          title="Send backward"
                          disabled={locked || hidden}
                          className="flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
                          onClick={() => reorder(element, "backward")}
                        >
                          <ChevronDown className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Rename ${label}`}
                          title="Rename"
                          className="flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground"
                          onClick={() => startRename(element)}
                        >
                          <Pencil className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={locked ? `Unlock ${label}` : `Lock ${label}`}
                          aria-pressed={locked}
                          title={locked ? "Unlock layer" : "Lock layer"}
                          data-testid="layer-lock"
                          className={cn(
                            "flex size-6 items-center justify-center rounded-md transition-colors hover:bg-surface-muted hover:text-foreground",
                            locked ? "text-primary" : "text-muted-foreground",
                          )}
                          onClick={() => toggleLocked(element)}
                        >
                          {locked ? <Lock className="size-3.5" /> : <LockOpen className="size-3.5" />}
                        </button>
                        <button
                          type="button"
                          aria-label={hidden ? `Show ${label}` : `Hide ${label}`}
                          aria-pressed={hidden}
                          title={hidden ? "Show layer" : "Hide layer"}
                          data-testid="layer-hide"
                          className={cn(
                            "flex size-6 items-center justify-center rounded-md transition-colors hover:bg-surface-muted hover:text-foreground",
                            hidden ? "text-primary" : "text-muted-foreground",
                          )}
                          onClick={() => toggleHidden(element)}
                        >
                          {hidden ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                        </button>
                      </>
                    ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
