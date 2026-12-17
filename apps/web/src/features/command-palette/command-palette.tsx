"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowUpRight,
  Circle,
  ClipboardPaste,
  Copy,
  CopyPlus,
  Diamond,
  Download,
  FileCode,
  Frame,
  Group,
  Hand,
  LayoutDashboard,
  Lock,
  LockOpen,
  Magnet,
  Maximize2,
  MessageSquarePlus,
  Moon,
  MousePointer2,
  Move,
  PackagePlus,
  Palette,
  PencilRuler,
  PenLine,
  Redo2,
  RefreshCw,
  RotateCcw,
  Scissors,
  Search,
  Settings,
  Square,
  StickyNote,
  Sun,
  Trash2,
  Type,
  Undo2,
  Ungroup,
  ZoomIn,
  ZoomOut,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import {
  createElement,
  createElementId,
  createFrameElement,
  createShapeElement,
  createStickyElement,
  createTextElement,
  DEFAULT_SIZES,
  FILL_PALETTE,
  fitBounds,
  getElementsBounds,
  lookupFromElements,
  materializeElements,
  nextFrameName,
  nextTopZ,
  resetViewport,
  roundTo,
  screenToWorld,
  STROKE_PALETTE,
  syncFrameMembership,
  TEXT_PALETTE,
  zoomAt,
  zoomBy,
  type CanvasElement,
} from "@forma/canvas-core";
import type { BoardDto, Page } from "@forma/shared";
import { useTheme } from "@/components/theme-provider";
import { Button } from "@/components/ui/button";
import { SimpleTooltip } from "@/components/ui/tooltip";
import { apiFetch, errorMessage } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import {
  applyStyleToSelection,
  changeSelectionZOrder,
  copySelectedElements,
  createFrameFromSelection,
  cutSelectedElements,
  deleteSelectedElements,
  duplicateSelection,
  groupSelection,
  pasteClipboard,
  setSelectionLocked,
  ungroupSelection,
} from "@/features/canvas/actions";
import { useOptionalBoardRuntime } from "@/features/canvas/runtime";
import { useCanvasStore, type Tool } from "@/features/canvas/store";

export const OPEN_COMMAND_PALETTE_EVENT = "forma:open-command-palette";

const GROUP_ORDER = ["Create", "Tools", "Edit", "Colors", "View", "Export", "Theme", "Navigate", "Boards"];

const FILL_COLOR_NAMES: Record<string, string> = {
  "#FFFFFF": "White",
  "#F1F5F9": "Light gray",
  "#FEE2E2": "Red",
  "#FFEDD5": "Orange",
  "#FEF3C7": "Amber",
  "#FEF9C3": "Yellow",
  "#DCFCE7": "Green",
  "#CCFBF1": "Teal",
  "#DBEAFE": "Blue",
  "#E0E7FF": "Indigo",
  "#EDE9FE": "Purple",
  "#FCE7F3": "Pink",
  transparent: "Transparent",
};

const STROKE_COLOR_NAMES: Record<string, string> = {
  "#1F2937": "Charcoal",
  "#64748B": "Slate",
  "#DC2626": "Red",
  "#EA580C": "Orange",
  "#D97706": "Amber",
  "#16A34A": "Green",
  "#0D9488": "Teal",
  "#2563EB": "Blue",
  "#7C3AED": "Violet",
  "#DB2777": "Pink",
};

const TEXT_COLOR_NAMES: Record<string, string> = {
  "#111827": "Black",
  "#475569": "Slate",
  "#DC2626": "Red",
  "#EA580C": "Orange",
  "#D97706": "Amber",
  "#16A34A": "Green",
  "#0D9488": "Teal",
  "#2563EB": "Blue",
  "#7C3AED": "Violet",
  "#DB2777": "Pink",
};

const TOOL_COMMANDS: Array<{
  id: Tool;
  label: string;
  shortcut: string;
  icon: LucideIcon;
  requiresEdit: boolean;
}> = [
  { id: "select", label: "Select tool", shortcut: "V", icon: MousePointer2, requiresEdit: false },
  { id: "hand", label: "Hand / pan tool", shortcut: "H", icon: Hand, requiresEdit: false },
  { id: "rectangle", label: "Rectangle tool", shortcut: "R", icon: Square, requiresEdit: true },
  { id: "ellipse", label: "Ellipse tool", shortcut: "O", icon: Circle, requiresEdit: true },
  { id: "diamond", label: "Diamond tool", shortcut: "D", icon: Diamond, requiresEdit: true },
  { id: "sticky", label: "Sticky note tool", shortcut: "S", icon: StickyNote, requiresEdit: true },
  { id: "text", label: "Text tool", shortcut: "T", icon: Type, requiresEdit: true },
  { id: "frame", label: "Frame tool", shortcut: "F", icon: Frame, requiresEdit: true },
  { id: "connector", label: "Connector tool", shortcut: "C", icon: ArrowUpRight, requiresEdit: true },
  { id: "pen", label: "Freehand tool", shortcut: "P", icon: PenLine, requiresEdit: true },
  {
    id: "comment",
    label: "Comment tool",
    shortcut: "M",
    icon: MessageSquarePlus,
    requiresEdit: false,
  },
];

interface CommandItem {
  id: string;
  label: string;
  group: string;
  keywords?: string;
  shortcut?: string;
  icon: LucideIcon;
  disabled?: boolean;
  disabledReason?: string;
  run: () => unknown;
}

function matchesQuery(item: CommandItem, query: string): boolean {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;
  const haystack = `${item.label} ${item.group} ${item.keywords ?? ""} ${item.shortcut ?? ""}`.toLowerCase();
  return tokens.every((token) => haystack.includes(token));
}

function commandScore(item: CommandItem, query: string): number {
  const term = query.trim().toLowerCase();
  if (!term) return 0;
  const label = item.label.toLowerCase();
  if (label.startsWith(term)) return 3;
  if (label.includes(term)) return 2;
  return 1;
}

export function CommandPalette() {
  const router = useRouter();
  const pathname = usePathname();
  const runtime = useOptionalBoardRuntime();
  const { theme, toggleTheme } = useTheme();
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [activeIndex, setActiveIndex] = React.useState(0);
  const [boards, setBoards] = React.useState<BoardDto[]>([]);
  const [boardsLoading, setBoardsLoading] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);

  const selectionCount = useCanvasStore((state) => state.selection.size);
  const canEdit = useCanvasStore((state) => state.canEdit);
  const canUndo = useCanvasStore((state) => state.canUndo);
  const canRedo = useCanvasStore((state) => state.canRedo);
  const snapToGrid = useCanvasStore((state) => state.snapToGrid);
  const sketchRendering = useCanvasStore((state) => state.sketchRendering);
  const clipboardCount = useCanvasStore((state) => state.clipboard.length);

  const onBoard = Boolean(runtime) && pathname.startsWith("/boards/");

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing) return;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((value) => !value);
      }
    };
    const onOpenEvent = () => setOpen(true);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener(OPEN_COMMAND_PALETTE_EVENT, onOpenEvent);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener(OPEN_COMMAND_PALETTE_EVENT, onOpenEvent);
    };
  }, []);

  React.useEffect(() => {
    if (!open) return;
    setQuery("");
    setActiveIndex(0);
    const timer = setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 0);
    let active = true;
    setBoardsLoading(true);
    apiFetch<Page<BoardDto>>("/api/boards?limit=50")
      .then((page) => {
        if (active) setBoards(page.data);
      })
      .catch(() => {
        if (active) setBoards([]);
      })
      .finally(() => {
        if (active) setBoardsLoading(false);
      });
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open]);

  const createAtCenter = React.useCallback(
    (kind: "rectangle" | "ellipse" | "diamond" | "sticky" | "text" | "frame") => {
      if (!runtime) return;
      const state = useCanvasStore.getState();
      if (!state.canEdit) return;
      const world = screenToWorld(
        { x: state.stageSize.width / 2, y: state.stageSize.height / 2 },
        state.viewport,
      );
      const id = createElementId();
      const z = nextTopZ(runtime.doc);
      let element: CanvasElement;
      if (kind === "rectangle" || kind === "ellipse" || kind === "diamond") {
        const size = DEFAULT_SIZES[kind];
        element = createShapeElement(kind, {
          id,
          z,
          x: roundTo(world.x - size.width / 2, 2),
          y: roundTo(world.y - size.height / 2, 2),
          width: size.width,
          height: size.height,
        });
      } else if (kind === "sticky") {
        const size = DEFAULT_SIZES.sticky;
        element = createStickyElement({
          id,
          z,
          x: roundTo(world.x - size.width / 2, 2),
          y: roundTo(world.y - size.height / 2, 2),
          width: size.width,
          height: size.height,
        });
      } else if (kind === "text") {
        const created = createTextElement({
          id,
          z,
          x: 0,
          y: 0,
          width: DEFAULT_SIZES.text.width,
        });
        element = {
          ...created,
          x: roundTo(world.x - created.width / 2, 2),
          y: roundTo(world.y - created.height / 2, 2),
        };
      } else {
        const size = DEFAULT_SIZES.frame;
        element = createFrameElement({
          id,
          z,
          x: roundTo(world.x - size.width / 2, 2),
          y: roundTo(world.y - size.height / 2, 2),
          width: size.width,
          height: size.height,
          name: nextFrameName(materializeElements(runtime.doc)),
        });
      }
      runtime.history.stopCapturing();
      createElement(runtime.doc, element);
      syncFrameMembership(runtime.doc, [id]);
      runtime.history.stopCapturing();
      state.setSelection([id]);
      state.setTool("select");
      runtime.notifyLocalEdit();
      if (kind === "text" || kind === "sticky") state.setEditingId(id);
    },
    [runtime],
  );

  const undo = React.useCallback(() => {
    if (!runtime) return;
    runtime.history.undo();
    runtime.notifyLocalEdit();
  }, [runtime]);

  const redo = React.useCallback(() => {
    if (!runtime) return;
    runtime.history.redo();
    runtime.notifyLocalEdit();
  }, [runtime]);

  const fitContent = React.useCallback(() => {
    if (!runtime) return;
    const state = useCanvasStore.getState();
    const elements = materializeElements(runtime.doc);
    const bounds = getElementsBounds(elements, lookupFromElements(elements));
    state.setViewport(fitBounds(bounds, state.stageSize, { padding: 80, maxScale: 1 }));
  }, [runtime]);

  const zoomByStep = React.useCallback((factor: number) => {
    const state = useCanvasStore.getState();
    const center = { x: state.stageSize.width / 2, y: state.stageSize.height / 2 };
    state.setViewport(zoomBy(state.viewport, center, factor));
  }, []);

  const resetZoom = React.useCallback(() => {
    const state = useCanvasStore.getState();
    const center = { x: state.stageSize.width / 2, y: state.stageSize.height / 2 };
    state.setViewport(zoomAt(state.viewport, center, 1));
  }, []);

  const exportBoard = React.useCallback(
    async (kind: "png" | "svg") => {
      if (!runtime) return;
      const elements = materializeElements(runtime.doc).filter((element) => !element.hidden);
      try {
        if (kind === "png") {
          const { exportBoardToPng } = await import("@/features/canvas/export/export-png");
          await exportBoardToPng(elements, runtime.boardTitle, theme, sketchRendering);
        } else {
          const { exportBoardToSvg } = await import("@/features/canvas/export/export-svg");
          await exportBoardToSvg(elements, runtime.boardTitle, theme, sketchRendering);
        }
        toast.success(`Exported board as ${kind.toUpperCase()}`);
      } catch (error) {
        toast.error(errorMessage(error, "Export failed. Please try again."));
      }
    },
    [runtime, theme, sketchRendering],
  );

  const commands = React.useMemo<CommandItem[]>(() => {
    const list: CommandItem[] = [];

    if (onBoard && runtime) {
      list.push(
        {
          id: "create-rectangle",
          label: "Create rectangle",
          group: "Create",
          keywords: "shape add new box square insert",
          icon: Square,
          disabled: !canEdit,
          run: () => createAtCenter("rectangle"),
        },
        {
          id: "create-ellipse",
          label: "Create ellipse",
          group: "Create",
          keywords: "shape add new oval circle insert",
          icon: Circle,
          disabled: !canEdit,
          run: () => createAtCenter("ellipse"),
        },
        {
          id: "create-diamond",
          label: "Create diamond",
          group: "Create",
          keywords: "shape add new rhombus decision insert",
          icon: Diamond,
          disabled: !canEdit,
          run: () => createAtCenter("diamond"),
        },
        {
          id: "create-sticky",
          label: "Create sticky note",
          group: "Create",
          keywords: "shape note add new post-it insert",
          icon: StickyNote,
          disabled: !canEdit,
          run: () => createAtCenter("sticky"),
        },
        {
          id: "create-text",
          label: "Create text",
          group: "Create",
          keywords: "label type add new write insert",
          icon: Type,
          disabled: !canEdit,
          run: () => createAtCenter("text"),
        },
        {
          id: "create-frame",
          label: "Create frame",
          group: "Create",
          keywords: "section artboard slide add new insert",
          icon: Frame,
          disabled: !canEdit,
          run: () => createAtCenter("frame"),
        },
      );

      for (const tool of TOOL_COMMANDS) {
        list.push({
          id: `tool-${tool.id}`,
          label: tool.label,
          group: "Tools",
          keywords: "switch draw select pan",
          shortcut: tool.shortcut,
          icon: tool.icon,
          disabled: tool.requiresEdit && !canEdit,
          run: () => useCanvasStore.getState().setTool(tool.id),
        });
      }

      list.push(
        {
          id: "undo",
          label: "Undo",
          group: "Edit",
          keywords: "revert history back",
          shortcut: "Ctrl/⌘ Z",
          icon: Undo2,
          disabled: !canEdit || !canUndo,
          run: undo,
        },
        {
          id: "redo",
          label: "Redo",
          group: "Edit",
          keywords: "history forward repeat",
          shortcut: "Ctrl/⌘ Shift Z",
          icon: Redo2,
          disabled: !canEdit || !canRedo,
          run: redo,
        },
        {
          id: "select-all",
          label: "Select all",
          group: "Edit",
          keywords: "everything objects",
          shortcut: "Ctrl/⌘ A",
          icon: MousePointer2,
          run: () => {
            const state = useCanvasStore.getState();
            state.setSelection(
              materializeElements(runtime.doc)
                .filter((element) => !element.locked && !element.hidden)
                .map((element) => element.id),
            );
          },
        },
        {
          id: "deselect",
          label: "Deselect all",
          group: "Edit",
          keywords: "clear selection escape",
          icon: MousePointer2,
          disabled: selectionCount === 0,
          run: () => useCanvasStore.getState().clearSelection(),
        },
        {
          id: "copy",
          label: "Copy selection",
          group: "Edit",
          keywords: "clipboard duplicate",
          shortcut: "Ctrl/⌘ C",
          icon: Copy,
          disabled: selectionCount === 0,
          run: () => copySelectedElements(runtime),
        },
        {
          id: "cut",
          label: "Cut selection",
          group: "Edit",
          keywords: "clipboard remove",
          shortcut: "Ctrl/⌘ X",
          icon: Scissors,
          disabled: !canEdit || selectionCount === 0,
          run: () => cutSelectedElements(runtime),
        },
        {
          id: "paste",
          label: "Paste",
          group: "Edit",
          keywords: "clipboard insert",
          shortcut: "Ctrl/⌘ V",
          icon: ClipboardPaste,
          disabled: !canEdit || clipboardCount === 0,
          run: () => pasteClipboard(runtime),
        },
        {
          id: "duplicate",
          label: "Duplicate selection",
          group: "Edit",
          keywords: "copy clone repeat",
          shortcut: "Ctrl/⌘ D",
          icon: CopyPlus,
          disabled: !canEdit || selectionCount === 0,
          run: () => duplicateSelection(runtime),
        },
        {
          id: "delete",
          label: "Delete selection",
          group: "Edit",
          keywords: "remove trash erase",
          shortcut: "Del",
          icon: Trash2,
          disabled: !canEdit || selectionCount === 0,
          run: () => deleteSelectedElements(runtime),
        },
        {
          id: "group",
          label: "Group selection",
          group: "Edit",
          keywords: "combine objects",
          shortcut: "Ctrl/⌘ G",
          icon: Group,
          disabled: !canEdit || selectionCount < 2,
          run: () => groupSelection(runtime),
        },
        {
          id: "ungroup",
          label: "Ungroup selection",
          group: "Edit",
          keywords: "split separate objects",
          shortcut: "Ctrl/⌘ Shift G",
          icon: Ungroup,
          disabled: !canEdit || selectionCount === 0,
          run: () => ungroupSelection(runtime),
        },
        {
          id: "lock",
          label: "Lock selection",
          group: "Edit",
          keywords: "freeze protect objects",
          shortcut: "Ctrl/⌘ Shift L",
          icon: Lock,
          disabled: !canEdit || selectionCount === 0,
          run: () => setSelectionLocked(runtime, true),
        },
        {
          id: "unlock",
          label: "Unlock selection",
          group: "Edit",
          keywords: "unfreeze release objects",
          icon: LockOpen,
          disabled: !canEdit || selectionCount === 0,
          run: () => setSelectionLocked(runtime, false),
        },
        {
          id: "frame-selection",
          label: "Frame selection",
          group: "Edit",
          keywords: "wrap contain section",
          icon: Frame,
          disabled: !canEdit || selectionCount === 0,
          run: () => createFrameFromSelection(runtime),
        },
        {
          id: "bring-front",
          label: "Bring selection to front",
          group: "Edit",
          keywords: "layer order z-index top",
          icon: Move,
          disabled: !canEdit || selectionCount === 0,
          run: () => changeSelectionZOrder(runtime, "front"),
        },
        {
          id: "send-back",
          label: "Send selection to back",
          group: "Edit",
          keywords: "layer order z-index bottom",
          icon: Move,
          disabled: !canEdit || selectionCount === 0,
          run: () => changeSelectionZOrder(runtime, "back"),
        },
        {
          id: "save-component",
          label: "Save selection to shape library",
          group: "Edit",
          keywords: "component reusable library template",
          icon: PackagePlus,
          disabled: !canEdit || selectionCount === 0,
          run: () => useCanvasStore.getState().setSaveComponentOpen(true),
        },
      );

      if (canEdit && selectionCount > 0) {
        for (const color of FILL_PALETTE) {
          const name = FILL_COLOR_NAMES[color] ?? color;
          list.push({
            id: `fill-${color}`,
            label: `Fill color: ${name}`,
            group: "Colors",
            keywords: `background shape style ${color}`,
            icon: Palette,
            run: () => applyStyleToSelection(runtime, { fill: color }),
          });
        }
        for (const color of STROKE_PALETTE) {
          const name = STROKE_COLOR_NAMES[color] ?? color;
          list.push({
            id: `stroke-${color}`,
            label: `Stroke color: ${name}`,
            group: "Colors",
            keywords: `border line outline style ${color}`,
            icon: Palette,
            run: () => applyStyleToSelection(runtime, { stroke: color }),
          });
        }
        for (const color of TEXT_PALETTE) {
          const name = TEXT_COLOR_NAMES[color] ?? color;
          list.push({
            id: `text-${color}`,
            label: `Text color: ${name}`,
            group: "Colors",
            keywords: `font ink label style ${color}`,
            icon: Palette,
            run: () => applyStyleToSelection(runtime, { textColor: color }),
          });
        }
      }

      list.push(
        {
          id: "zoom-in",
          label: "Zoom in",
          group: "View",
          keywords: "magnify larger scale",
          icon: ZoomIn,
          run: () => zoomByStep(1.25),
        },
        {
          id: "zoom-out",
          label: "Zoom out",
          group: "View",
          keywords: "magnify smaller scale",
          icon: ZoomOut,
          run: () => zoomByStep(1 / 1.25),
        },
        {
          id: "zoom-reset",
          label: "Reset zoom to 100%",
          group: "View",
          keywords: "scale actual size",
          icon: RotateCcw,
          run: resetZoom,
        },
        {
          id: "zoom-fit",
          label: "Fit content to screen",
          group: "View",
          keywords: "zoom all objects",
          icon: Maximize2,
          run: fitContent,
        },
        {
          id: "view-reset",
          label: "Reset view",
          group: "View",
          keywords: "pan origin default viewport",
          icon: Move,
          run: () => useCanvasStore.getState().setViewport(resetViewport()),
        },
        {
          id: "toggle-snap",
          label: snapToGrid ? "Turn snap to grid off" : "Turn snap to grid on",
          group: "View",
          keywords: "snapping magnet grid align",
          icon: Magnet,
          run: () => {
            const state = useCanvasStore.getState();
            state.setSnapToGrid(!state.snapToGrid);
          },
        },
        {
          id: "toggle-sketch",
          label: sketchRendering
            ? "Turn sketch rendering off"
            : "Turn sketch rendering on",
          group: "View",
          keywords: "rough hand-drawn sketchy clean style render",
          icon: PencilRuler,
          run: () => {
            const state = useCanvasStore.getState();
            state.setSketchRendering(!state.sketchRendering);
          },
        },
        {
          id: "retry-sync",
          label: "Retry sync connection",
          group: "View",
          keywords: "offline reconnect unsynced save retry changes",
          icon: RefreshCw,
          run: () => runtime.retryConnection?.(),
        },
        {
          id: "export-png",
          label: "Export board as PNG",
          group: "Export",
          keywords: "download image save",
          icon: Download,
          run: () => exportBoard("png"),
        },
        {
          id: "export-svg",
          label: "Export board as SVG",
          group: "Export",
          keywords: "download vector image save",
          icon: FileCode,
          run: () => exportBoard("svg"),
        },
      );
    }

    list.push({
      id: "toggle-theme",
      label: theme === "dark" ? "Switch to light mode" : "Switch to dark mode",
      group: "Theme",
      keywords: "dark light appearance theme color scheme",
      icon: theme === "dark" ? Sun : Moon,
      run: toggleTheme,
    });

    if (pathname !== "/dashboard") {
      list.push({
        id: "navigate-dashboard",
        label: "Go to dashboard",
        group: "Navigate",
        keywords: "home boards overview",
        icon: LayoutDashboard,
        run: () => router.push("/dashboard"),
      });
    }
    if (pathname !== "/settings") {
      list.push({
        id: "navigate-settings",
        label: "Go to settings",
        group: "Navigate",
        keywords: "preferences account profile",
        icon: Settings,
        run: () => router.push("/settings"),
      });
    }

    const currentBoard = boards.find((board) => board.id === runtime?.boardId);
    if (onBoard && currentBoard) {
      list.push({
        id: "navigate-workspace",
        label: `Go to workspace: ${currentBoard.workspaceName}`,
        group: "Navigate",
        keywords: "boards home workspace",
        icon: Frame,
        run: () => router.push(`/workspaces/${currentBoard.workspaceId}`),
      });
    }

    for (const board of boards) {
      if (board.id === runtime?.boardId) continue;
      list.push({
        id: `board-${board.id}`,
        label: `Open board: ${board.title}`,
        group: "Boards",
        keywords: `${board.workspaceName} board navigate switch go to`,
        icon: Frame,
        run: () => router.push(`/boards/${board.id}`),
      });
    }

    return list;
  }, [
    boards,
    canEdit,
    canRedo,
    canUndo,
    clipboardCount,
    createAtCenter,
    exportBoard,
    fitContent,
    onBoard,
    pathname,
    resetZoom,
    router,
    runtime,
    selectionCount,
    sketchRendering,
    snapToGrid,
    theme,
    toggleTheme,
    undo,
    redo,
    zoomByStep,
  ]);

  const filtered = React.useMemo(() => {
    return commands
      .filter((item) => matchesQuery(item, query))
      .sort((a, b) => {
        const scoreDiff = commandScore(b, query) - commandScore(a, query);
        if (scoreDiff !== 0) return scoreDiff;
        const groupDiff = GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group);
        return groupDiff;
      });
  }, [commands, query]);

  const safeActive = filtered.length === 0 ? -1 : Math.min(activeIndex, filtered.length - 1);

  const run = (item: CommandItem | undefined) => {
    if (!item || item.disabled) return;
    setOpen(false);
    try {
      const result = item.run();
      if (result && typeof (result as PromiseLike<unknown>).then === "function") {
        void Promise.resolve(result).catch((error) => {
          toast.error(errorMessage(error, "That command failed."));
        });
      }
    } catch (error) {
      toast.error(errorMessage(error, "That command failed."));
    }
  };

  const moveActive = (direction: 1 | -1) => {
    if (filtered.length === 0) return;
    let next = safeActive;
    for (let attempt = 0; attempt < filtered.length; attempt += 1) {
      next = (next + direction + filtered.length) % filtered.length;
      if (!filtered[next]?.disabled) break;
    }
    setActiveIndex(next);
  };

  if (!open) return null;

  let lastGroup = "";
  return (
    <div
      className="fixed inset-0 z-dialog flex items-start justify-center bg-zinc-950/35 p-4 pt-[12vh] backdrop-blur-[2px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) setOpen(false);
      }}
      data-testid="command-palette-overlay"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        data-testid="command-palette"
        className="forma-rise w-full max-w-xl overflow-hidden rounded-2xl border border-border bg-popover text-popover-foreground shadow-lg"
      >
        <div className="flex items-center gap-2.5 border-b border-border px-4">
          <Search className="size-4 shrink-0 text-muted-foreground" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") {
                event.preventDefault();
                moveActive(1);
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                moveActive(-1);
              } else if (event.key === "Enter") {
                event.preventDefault();
                run(filtered[safeActive]);
              } else if (event.key === "Escape") {
                event.preventDefault();
                setOpen(false);
              }
            }}
            placeholder="Search actions, boards, colors…"
            aria-label="Search commands"
            role="combobox"
            aria-expanded="true"
            aria-controls="command-palette-results"
            aria-activedescendant={
              safeActive >= 0 ? `command-option-${filtered[safeActive]?.id}` : undefined
            }
            data-testid="command-palette-input"
            className="h-12 min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
          />
          <kbd className="hidden shrink-0 rounded border border-border bg-surface-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground sm:inline">
            Esc
          </kbd>
        </div>
        <div
          id="command-palette-results"
          role="listbox"
          aria-label="Commands"
          className="scrollbar-thin max-h-[min(55vh,24rem)] overflow-y-auto p-1.5"
        >
          {boardsLoading && filtered.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">Loading…</p>
          ) : filtered.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">
              No matching commands.
            </p>
          ) : (
            filtered.map((item, index) => {
              const Icon = item.icon;
              const active = index === safeActive;
              const showGroup = item.group !== lastGroup;
              lastGroup = item.group;
              return (
                <React.Fragment key={item.id}>
                  {showGroup ? (
                    <p className="px-2 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-subtle-foreground">
                      {item.group}
                    </p>
                  ) : null}
                  <button
                    type="button"
                    id={`command-option-${item.id}`}
                    role="option"
                    aria-selected={active}
                    aria-disabled={item.disabled}
                    disabled={item.disabled}
                    data-testid="command-palette-item"
                    data-command-id={item.id}
                    onMouseEnter={() => {
                      if (!item.disabled) setActiveIndex(index);
                    }}
                    onClick={() => run(item)}
                    className={cn(
                      "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors",
                      active && !item.disabled
                        ? "bg-primary-soft text-primary-soft-foreground"
                        : "text-foreground",
                      !item.disabled && !active && "hover:bg-surface-muted",
                      item.disabled && "cursor-not-allowed opacity-45",
                    )}
                  >
                    <Icon className="size-4 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1 truncate">{item.label}</span>
                    {item.shortcut ? (
                      <kbd className="shrink-0 rounded border border-border bg-surface-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                        {item.shortcut}
                      </kbd>
                    ) : null}
                  </button>
                </React.Fragment>
              );
            })
          )}
        </div>
        <div className="flex items-center justify-between border-t border-border bg-surface-subtle px-4 py-2 text-[11px] text-muted-foreground">
          <span>Search actions, shapes, colors and boards</span>
          <span className="flex items-center gap-2">
            <span>↑↓ navigate</span>
            <span>↵ select</span>
            <span>esc close</span>
          </span>
        </div>
      </div>
    </div>
  );
}

export function CommandPaletteButton({ className }: { className?: string }) {
  return (
    <SimpleTooltip label="Command palette (Ctrl/⌘ K)">
      <Button
        variant="outline"
        size="sm"
        aria-label="Open command palette"
        data-testid="command-palette-button"
        className={cn("gap-1.5 text-muted-foreground", className)}
        onClick={() => window.dispatchEvent(new Event(OPEN_COMMAND_PALETTE_EVENT))}
      >
        <Search />
        <span className="hidden lg:inline">Commands</span>
        <kbd className="hidden rounded border border-border bg-surface-muted px-1 py-0.5 text-[10px] font-medium xl:inline">
          ⌘K
        </kbd>
      </Button>
    </SimpleTooltip>
  );
}
