"use client";

import * as React from "react";
import { Circle, Ellipse, Group, Layer, Line, Rect, Shape, Stage, Text, Transformer } from "react-konva";
import type Konva from "konva";
import type { KonvaEventObject } from "konva/lib/Node";
import type { Group as KonvaGroup } from "konva/lib/Group";
import {
  clamp,
  createConnectorElement,
  createElement,
  createElementId,
  createFrameElement,
  createFreehandElement,
  createShapeElement,
  createStickyElement,
  computeSnapMove,
  createTextElement,
  createTextElementInShape,
  cropImageElement,
  DEFAULT_SIZES,
  distance,
  elementContainsPoint,
  estimateTextHeight,
  expandGroupSelection,
  expandSelectionForMovement,
  frameContents,
  getCanvasPalette,
  getCenteredTextPosition,
  getElementBounds,
  getElementCenter,
  hitTestAtPoint,
  isShapeElement,
  lookupFromElements,
  marqueeHits,
  materializeElements,
  MIN_IMAGE_CROP_FRACTION,
  moveElements,
  nextFrameName,
  nextTopZ,
  panBy,
  patchElement,
  projectOntoElement,
  readElement,
  rectFromPoints,
  rotatePoint,
  roundTo,
  screenToWorld,
  snapRectToGrid,
  snapScalarToGrid,
  SpatialIndex,
  syncFrameMembership,
  unionRects,
  visibleWorldRect,
  zoomAt,
  zoomByWheel,
  type AlignmentGuides,
  type CanvasElement,
  type CanvasPalette,
  type CommentAnchor,
  type CropSelection,
  type ElementPatch,
  type ImageElement,
  type Point,
  type Rect as WorldRect,
  type Viewport,
} from "@forma/canvas-core";
import { useTheme } from "@/components/theme-provider";
import { useBoardRuntime } from "../runtime";
import { SNAP_GRID_SIZE, useCanvasStore } from "../store";
import type { DocSpatialIndex } from "../hooks/use-elements";
import {
  boxNodeGeometry,
  isResizable,
  isRotatable,
  readTransformedBox,
  scaleFreehandPoints,
} from "../lib/node-transform";
import { simplifyPath } from "../lib/simplify";
import { CanvasContextMenu } from "./CanvasContextMenu";
import { ElementsLayer } from "./ElementsLayer";
import { RemoteSelections } from "./RemoteSelections";
import type { CanvasPointerEvent, ElementPointerHandler, RegisterNode } from "./ElementNode";

type CreateTool = "rectangle" | "ellipse" | "diamond" | "sticky" | "text" | "frame";

type Draft =
  | { kind: "shape"; tool: "rectangle" | "ellipse" | "diamond" | "sticky" | "frame"; rect: WorldRect }
  | { kind: "marquee"; rect: WorldRect }
  | { kind: "connector"; start: Point; end: Point }
  | { kind: "pen"; points: number[] }
  | null;

type Gesture =
  | { kind: "pan"; lastScreen: Point }
  | {
      kind: "move";
      startWorld: Point;
      origins: MoveOrigins;
      targetBounds: WorldRect[];
      lastCommit: number;
      moved: boolean;
    }
  | {
      kind: "create";
      tool: CreateTool;
      startWorld: Point;
      currentWorld: Point;
      constrain: boolean;
    }
  | {
      kind: "marquee";
      startWorld: Point;
      currentWorld: Point;
      additive: boolean;
      baseSelection: string[];
    }
  | {
      kind: "connector";
      start: Point;
      startElementId: string | null;
      currentWorld: Point;
      hoverTargetId: string | null;
    }
  | { kind: "pen"; points: number[]; lastWorld: Point }
  | {
      kind: "crop";
      elementId: string;
      handle: CropHandle | "move";
      startLocal: Point;
      initialSelection: CropSelection;
      selection: CropSelection;
      moved: boolean;
    };

const COMMIT_INTERVAL_MS = 70;
const DRAG_THRESHOLD_PX = 4;
const ROTATION_SNAPS = Array.from({ length: 24 }, (_, index) => index * 15);

type CropHandle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";
const FULL_CROP_SELECTION: CropSelection = { x: 0, y: 0, width: 1, height: 1 };
const CROP_HANDLE_HIT_PX = 11;

function worldToImageLocal(point: Point, element: ImageElement): Point {
  const center = {
    x: element.x + element.width / 2,
    y: element.y + element.height / 2,
  };
  const unrotated = rotatePoint(point, center, (-element.rotation * Math.PI) / 180);
  return {
    x: (unrotated.x - element.x) / element.width,
    y: (unrotated.y - element.y) / element.height,
  };
}

function cropHandlePoints(selection: CropSelection): Array<{ handle: CropHandle; x: number; y: number }> {
  const x0 = selection.x;
  const y0 = selection.y;
  const x1 = selection.x + selection.width;
  const y1 = selection.y + selection.height;
  const mx = (x0 + x1) / 2;
  const my = (y0 + y1) / 2;
  return [
    { handle: "nw", x: x0, y: y0 },
    { handle: "n", x: mx, y: y0 },
    { handle: "ne", x: x1, y: y0 },
    { handle: "e", x: x1, y: my },
    { handle: "se", x: x1, y: y1 },
    { handle: "s", x: mx, y: y1 },
    { handle: "sw", x: x0, y: y1 },
    { handle: "w", x: x0, y: my },
  ];
}

function hitCropTarget(
  local: Point,
  selection: CropSelection,
  element: ImageElement,
  scale: number,
): CropHandle | "move" | null {
  const hitRadius = CROP_HANDLE_HIT_PX / scale;
  for (const point of cropHandlePoints(selection)) {
    const dx = (local.x - point.x) * element.width;
    const dy = (local.y - point.y) * element.height;
    if (Math.hypot(dx, dy) <= hitRadius) return point.handle;
  }
  if (
    local.x >= selection.x &&
    local.x <= selection.x + selection.width &&
    local.y >= selection.y &&
    local.y <= selection.y + selection.height
  ) {
    return "move";
  }
  return null;
}

function nextCropSelection(
  gesture: Extract<Gesture, { kind: "crop" }>,
  local: Point,
): CropSelection {
  const initial = gesture.initialSelection;
  if (gesture.handle === "move") {
    return {
      x: clamp(initial.x + local.x - gesture.startLocal.x, 0, 1 - initial.width),
      y: clamp(initial.y + local.y - gesture.startLocal.y, 0, 1 - initial.height),
      width: initial.width,
      height: initial.height,
    };
  }
  let x0 = initial.x;
  let y0 = initial.y;
  let x1 = initial.x + initial.width;
  let y1 = initial.y + initial.height;
  const min = MIN_IMAGE_CROP_FRACTION;
  if (gesture.handle.includes("w")) x0 = clamp(local.x, 0, x1 - min);
  if (gesture.handle.includes("e")) x1 = clamp(local.x, x0 + min, 1);
  if (gesture.handle.includes("n")) y0 = clamp(local.y, 0, y1 - min);
  if (gesture.handle.includes("s")) y1 = clamp(local.y, y0 + min, 1);
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

type MoveOrigins = Map<string, { x: number; y: number; width: number; height: number }>;

function rectFromGesture(start: Point, end: Point, constrain: boolean): WorldRect {
  const raw = rectFromPoints(start, end);
  if (!constrain) return raw;
  const size = Math.max(raw.width, raw.height);
  return {
    x: end.x < start.x ? start.x - size : start.x,
    y: end.y < start.y ? start.y - size : start.y,
    width: size,
    height: size,
  };
}

const SNAP_THRESHOLD_PX = 6;

function computeMoveDelta(
  origins: MoveOrigins,
  targetBounds: readonly WorldRect[],
  rawDx: number,
  rawDy: number,
  grid: number,
  scale: number,
): { dx: number; dy: number; guides: AlignmentGuides | null } {
  const moving = unionRects([...origins.values()]);
  if (!moving) return { dx: rawDx, dy: rawDy, guides: null };
  return computeSnapMove(moving, targetBounds, rawDx, rawDy, {
    gridSize: grid,
    threshold: SNAP_THRESHOLD_PX / scale,
  });
}

function getScreenPointer(stage: Konva.Stage | null): Point | null {
  if (!stage) return null;
  const pos = stage.getPointerPosition();
  return pos ? { x: pos.x, y: pos.y } : null;
}

function findElementIdAt(stage: Konva.Stage, screen: Point): string | null {
  const node = stage.getIntersection(screen);
  let current: Konva.Node | null = node;
  while (current && current !== stage) {
    const id = current.getAttr("elementId");
    if (typeof id === "string") return id;
    current = current.getParent();
  }
  return null;
}

function isTransformerNode(target: Konva.Node, stage: Konva.Stage): boolean {
  let current: Konva.Node | null = target;
  while (current && current !== stage) {
    if (current.getClassName() === "Transformer") return true;
    current = current.getParent();
  }
  return false;
}

function modifiersFrom(evt: Event): { additive: boolean; button: number } {
  const mouse = evt as MouseEvent;
  const shift = typeof mouse.shiftKey === "boolean" && mouse.shiftKey;
  const meta = typeof mouse.metaKey === "boolean" && mouse.metaKey;
  const ctrl = typeof mouse.ctrlKey === "boolean" && mouse.ctrlKey;
  const button = typeof mouse.button === "number" ? mouse.button : 0;
  return { additive: Boolean(shift || meta || ctrl), button };
}

interface ResolvedConnectorDraft {
  startPoint: Point;
  endPoint: Point;
  targetId: string | null;
}

function resolveConnectorDraft(
  doc: Parameters<typeof readElement>[0],
  startElementId: string | null,
  startFallback: Point,
  pointerWorld: Point,
  targetId: string | null,
): ResolvedConnectorDraft {
  const startCandidate = startElementId ? readElement(doc, startElementId) : null;
  const startElement =
    startCandidate && startCandidate.type !== "connector" ? startCandidate : null;
  const targetCandidate = targetId && targetId !== startElementId ? readElement(doc, targetId) : null;
  const targetElement =
    targetCandidate && targetCandidate.type !== "connector" ? targetCandidate : null;
  const resolvedTargetId = targetElement ? targetElement.id : null;

  const startPoint: Point = { x: startFallback.x, y: startFallback.y };
  let endPoint: Point = { x: pointerWorld.x, y: pointerWorld.y };
  let resolvedStart: Point = startElement ? getElementCenter(startElement) : startPoint;

  if (targetElement) {
    endPoint = projectOntoElement(targetElement, resolvedStart);
  }
  if (startElement) {
    resolvedStart = projectOntoElement(startElement, endPoint);
  }
  return { startPoint: resolvedStart, endPoint, targetId: resolvedTargetId };
}

export function CanvasStage() {
  const runtime = useBoardRuntime();
  const { theme } = useTheme();
  const palette = getCanvasPalette(theme);
  const containerRef = React.useRef<HTMLDivElement>(null);
  const stageRef = React.useRef<Konva.Stage>(null);
  const transformerRef = React.useRef<Konva.Transformer>(null);
  const nodesRef = React.useRef(new Map<string, KonvaGroup>());
  const gestureRef = React.useRef<Gesture | null>(null);
  const pinchRef = React.useRef<{ center: Point; distance: number } | null>(null);
  const spatialIndexRef = React.useRef<DocSpatialIndex>({
    index: new SpatialIndex(),
    lookup: () => null,
  });
  const [draft, setDraft] = React.useState<Draft>(null);
  const [contextMenu, setContextMenu] = React.useState<{
    x: number;
    y: number;
    elementId: string | null;
  } | null>(null);
  const [shiftHeld, setShiftHeld] = React.useState(false);
  const [guides, setGuides] = React.useState<AlignmentGuides | null>(null);
  const [cropSelection, setCropSelectionState] = React.useState<CropSelection>(
    FULL_CROP_SELECTION,
  );
  const cropSelectionRef = React.useRef<CropSelection>(FULL_CROP_SELECTION);

  const tool = useCanvasStore((state) => state.tool);
  const spaceDown = useCanvasStore((state) => state.spaceDown);
  const selection = useCanvasStore((state) => state.selection);
  const editingId = useCanvasStore((state) => state.editingId);
  const croppingId = useCanvasStore((state) => state.croppingId);
  const elementsVersion = useCanvasStore((state) => state.elementsVersion);
  const viewport = useCanvasStore((state) => state.viewport);
  const stageSize = useCanvasStore((state) => state.stageSize);
  const canEdit = useCanvasStore((state) => state.canEdit);
  const sketchRendering = useCanvasStore((state) => state.sketchRendering);

  const setCropSelection = React.useCallback((next: CropSelection) => {
    cropSelectionRef.current = next;
    setCropSelectionState(next);
  }, []);

  React.useEffect(() => {
    setCropSelection(FULL_CROP_SELECTION);
  }, [croppingId, setCropSelection]);

  const croppingElement = React.useMemo(() => {
    void elementsVersion;
    if (!croppingId) return null;
    const element = readElement(runtime.doc, croppingId);
    if (!element || element.type !== "image" || element.locked || element.hidden) return null;
    return element;
  }, [runtime.doc, croppingId, elementsVersion]);

  React.useEffect(() => {
    if (croppingId && !croppingElement) {
      useCanvasStore.getState().setCroppingId(null);
    }
  }, [croppingId, croppingElement]);

  const registerNode = React.useCallback<RegisterNode>((id, node) => {
    if (node) nodesRef.current.set(id, node);
    else nodesRef.current.delete(id);
  }, []);

  const findSpatialElementAt = React.useCallback(
    (world: Point, options: { excludeConnectors?: boolean } = {}) => {
      const spatial = spatialIndexRef.current;
      if (!spatial) return null;
      const hits = hitTestAtPoint(spatial.lookup, spatial.index, world, {
        ...(options.excludeConnectors
          ? { filter: (element: CanvasElement) => element.type !== "connector" }
          : {}),
      });
      return hits[0] ?? null;
    },
    [spatialIndexRef],
  );

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Shift") setShiftHeld(true);
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === "Shift") setShiftHeld(false);
    };
    const onBlur = () => setShiftHeld(false);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  // Track the container size so the stage always fills the workspace.
  React.useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const update = () => {
      const rect = container.getBoundingClientRect();
      useCanvasStore.getState().setStageSize({
        width: Math.max(0, Math.floor(rect.width)),
        height: Math.max(0, Math.floor(rect.height)),
      });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  /* ------------------------------------------------------------------ */
  /* Transformer                                                         */
  /* ------------------------------------------------------------------ */
  React.useEffect(() => {
    const transformer = transformerRef.current;
    if (!transformer) return;
    const state = useCanvasStore.getState();
    const nodes: KonvaGroup[] = [];
    let allRotatable = true;
    let count = 0;
    if (state.canEdit && state.editingId === null && state.croppingId === null) {
      const elements = materializeElements(runtime.doc);
      const byId = new Map(elements.map((element) => [element.id, element]));
      for (const id of selection) {
        const element = byId.get(id);
        if (!element || !isResizable(element) || element.locked || element.hidden) continue;
        const node = nodesRef.current.get(id);
        if (!node) continue;
        nodes.push(node);
        count += 1;
        if (!isRotatable(element)) allRotatable = false;
      }
    }
    transformer.rotateEnabled(count > 0 && allRotatable);
    transformer.nodes(nodes);
    transformer.getLayer()?.batchDraw();
  }, [selection, elementsVersion, editingId, croppingId, canEdit, runtime.doc]);

  const handleTransformEnd = React.useCallback(() => {
    const transformer = transformerRef.current;
    if (!transformer) return;
    const state = useCanvasStore.getState();
    if (!state.canEdit) return;
    const doc = runtime.doc;
    runtime.history.stopCapturing();
    let changed = false;
    const transformedIds = new Set<string>();
    for (const node of transformer.nodes()) {
      const group = node as KonvaGroup;
      const id = group.getAttr("elementId");
      if (typeof id !== "string") continue;
      const element = readElement(doc, id);
      if (!element || element.type === "connector") continue;
      transformedIds.add(id);
      const transformed = readTransformedBox(group, element);
      const patch: ElementPatch = {
        x: transformed.x,
        y: transformed.y,
        width: transformed.width,
        height: transformed.height,
        rotation: transformed.rotation,
      };
      if (element.type === "freehand") {
        patch.points = scaleFreehandPoints(
          element.points,
          element.width,
          element.height,
          transformed.width,
          transformed.height,
        );
      }
      if (element.type === "text") {
        patch.height = Math.max(
          element.style.fontSize * 1.3 + 8,
          estimateTextHeight(element.text || " ", element.style.fontSize, transformed.width),
        );
      }
      patchElement(doc, id, patch);
      group.scaleX(1);
      group.scaleY(1);
      changed = true;
    }
    if (transformedIds.size > 0) {
      const elements = materializeElements(doc);
      for (const element of elements) {
        if (element.type !== "text" || !element.containerId) continue;
        if (!transformedIds.has(element.containerId)) continue;
        const container = elements.find((candidate) => candidate.id === element.containerId);
        if (!container || !isShapeElement(container)) continue;
        const position = getCenteredTextPosition(container, element.width, element.height);
        if (
          Math.abs(element.x - position.x) > 0.01 ||
          Math.abs(element.y - position.y) > 0.01 ||
          Math.abs(element.rotation - container.rotation) > 0.01
        ) {
          patchElement(doc, element.id, {
            x: position.x,
            y: position.y,
            rotation: container.rotation,
          });
          changed = true;
        }
      }
    }
    runtime.history.stopCapturing();
    if (changed) runtime.notifyLocalEdit();
  }, [runtime]);

  /* ------------------------------------------------------------------ */
  /* Element pointer handlers                                            */
  /* ------------------------------------------------------------------ */
  const handleElementPointerDown = React.useCallback<ElementPointerHandler>(
    (event, element) => {
      const stage = stageRef.current;
      if (!stage || gestureRef.current) return;
      const state = useCanvasStore.getState();
      if (!state.synced) return;
      // Let crop-mode clicks bubble to the stage handler.
      if (state.croppingId) return;
      if (element.locked || element.hidden) return;
      const { additive, button } = modifiersFrom(event.evt);
      if (button === 2) return;
      // Pan gestures bubble up to the stage handler.
      if (state.spaceDown || state.tool === "hand" || button === 1) return;
      // Creation tools bubble up so you can draw over existing elements.
      if (state.tool !== "select" && state.tool !== "connector") return;
      event.cancelBubble = true;

      const screen = getScreenPointer(stage);
      if (!screen) return;
      const world = screenToWorld(screen, state.viewport);

      if (state.tool === "connector") {
        if (element.type === "connector") return;
        const anchor = projectOntoElement(element, world);
        runtime.history.stopCapturing();
        gestureRef.current = {
          kind: "connector",
          start: { x: anchor.x, y: anchor.y },
          startElementId: element.id,
          currentWorld: world,
          hoverTargetId: null,
        };
        setDraft({ kind: "connector", start: anchor, end: world });
        return;
      }

      const allElements = materializeElements(runtime.doc);

      if (element.type === "connector") {
        if (additive) state.toggleSelected(element.id);
        else state.setSelection([element.id]);
        return;
      }

      const groupMembers = element.groupId
        ? [...expandGroupSelection(allElements, [element.id])].filter((id) => {
            const member = allElements.find((candidate) => candidate.id === id);
            return member && !member.locked && !member.hidden;
          })
        : [];
      if (groupMembers.length > 1) {
        const currentSelection = state.selection;
        if (additive) {
          const allSelected = groupMembers.every((id) => currentSelection.has(id));
          const next = new Set(currentSelection);
          for (const id of groupMembers) {
            if (allSelected) next.delete(id);
            else next.add(id);
          }
          state.setSelection([...next]);
          if (allSelected) return;
        } else {
          state.setSelection(groupMembers);
        }
      } else if (additive) {
        state.toggleSelected(element.id);
        if (!useCanvasStore.getState().selection.has(element.id)) return;
      } else if (!state.selection.has(element.id)) {
        state.setSelection([element.id]);
      }

      // Viewers (and a stale read-write role that the server has downgraded)
      // can select elements but never start a move gesture.
      if (!useCanvasStore.getState().canEdit) return;

      const selectionNow = useCanvasStore.getState().selection;
      const movementIds = expandSelectionForMovement(allElements, selectionNow);
      const origins = new Map<string, { x: number; y: number; width: number; height: number }>();
      for (const candidate of allElements) {
        if (
          !movementIds.has(candidate.id) ||
          candidate.type === "connector" ||
          candidate.locked ||
          candidate.hidden
        ) {
          continue;
        }
        origins.set(candidate.id, {
          x: candidate.x,
          y: candidate.y,
          width: candidate.width,
          height: candidate.height,
        });
      }
      if (origins.size === 0) return;
      const lookup = lookupFromElements(allElements);
      const targetBounds = allElements
        .filter(
          (candidate) =>
            !movementIds.has(candidate.id) &&
            !candidate.hidden &&
            candidate.type !== "connector",
        )
        .map((candidate) => getElementBounds(candidate, lookup));
      runtime.history.stopCapturing();
      gestureRef.current = {
        kind: "move",
        startWorld: world,
        origins,
        targetBounds,
        lastCommit: performance.now(),
        moved: false,
      };
    },
    [runtime],
  );

  const handleElementDoubleClick = React.useCallback<ElementPointerHandler>(
    (event, element) => {
      const state = useCanvasStore.getState();
      if (!state.canEdit || state.tool !== "select") return;
      if (element.type === "image") {
        event.cancelBubble = true;
        state.setSelection([element.id]);
        state.setCroppingId(element.id);
        return;
      }
      if (element.type === "frame") {
        event.cancelBubble = true;
        const ids = frameContents(materializeElements(runtime.doc), element.id).map(
          (child) => child.id,
        );
        state.setSelection(ids.length > 0 ? ids : [element.id]);
        return;
      }
      if (element.type !== "text" && element.type !== "sticky") return;
      event.cancelBubble = true;
      state.setSelection([element.id]);
      runtime.history.stopCapturing();
      state.setEditingId(element.id);
    },
    [runtime],
  );

  /* ------------------------------------------------------------------ */
  /* Stage pointer handlers                                              */
  /* ------------------------------------------------------------------ */
  const handleStagePointerDown = React.useCallback((event: CanvasPointerEvent) => {
    const stage = stageRef.current;
    if (!stage || gestureRef.current) return;
    const state = useCanvasStore.getState();
    if (!state.synced) return;
    if (event.target && event.target !== stage && isTransformerNode(event.target, stage)) {
      return;
    }
    const { additive, button } = modifiersFrom(event.evt);
    if (button === 2) return;
    const screen = getScreenPointer(stage);
    if (!screen) return;
    const world = screenToWorld(screen, state.viewport);

    if (state.croppingId) {
      const element = readElement(runtime.doc, state.croppingId);
      if (!element || element.type !== "image") {
        state.setCroppingId(null);
        return;
      }
      const local = worldToImageLocal(world, element);
      const current = cropSelectionRef.current;
      const target = hitCropTarget(local, current, element, state.viewport.scale);
      if (!target) {
        state.setCroppingId(null);
        return;
      }
      event.cancelBubble = true;
      gestureRef.current = {
        kind: "crop",
        elementId: element.id,
        handle: target,
        startLocal: local,
        initialSelection: current,
        selection: current,
        moved: false,
      };
      return;
    }

    if (state.spaceDown || state.tool === "hand" || button === 1) {
      if (button === 1) event.evt.preventDefault();
      gestureRef.current = { kind: "pan", lastScreen: screen };
      return;
    }

    if (state.tool === "comment") {
      const hitElement = findSpatialElementAt(world);
      let anchor: CommentAnchor = { elementId: null, x: world.x, y: world.y };
      if (hitElement) {
        const bounds = getElementBounds(hitElement, spatialIndexRef.current.lookup);
        const centerX = bounds.x + bounds.width / 2;
        const centerY = bounds.y + bounds.height / 2;
        anchor = {
          elementId: hitElement.id,
          x: world.x,
          y: world.y,
          offsetX: world.x - centerX,
          offsetY: world.y - centerY,
        };
      }
      state.setCommentDraft(anchor);
      state.setActiveCommentId(null);
      state.setTool("select");
      return;
    }

    switch (state.tool) {
      case "select": {
        const baseSelection = additive ? [...state.selection] : [];
        if (!additive && state.selection.size > 0) state.clearSelection();
        gestureRef.current = {
          kind: "marquee",
          startWorld: world,
          currentWorld: world,
          additive,
          baseSelection,
        };
        setDraft({ kind: "marquee", rect: { x: world.x, y: world.y, width: 0, height: 0 } });
        break;
      }
      case "rectangle":
      case "ellipse":
      case "diamond":
      case "sticky":
      case "text":
      case "frame": {
        gestureRef.current = {
          kind: "create",
          tool: state.tool,
          startWorld: world,
          currentWorld: world,
          constrain: false,
        };
        if (state.tool !== "text") {
          setDraft({
            kind: "shape",
            tool: state.tool,
            rect: { x: world.x, y: world.y, width: 0, height: 0 },
          });
        }
        break;
      }
      case "connector": {
        gestureRef.current = {
          kind: "connector",
          start: { x: world.x, y: world.y },
          startElementId: null,
          currentWorld: world,
          hoverTargetId: null,
        };
        setDraft({ kind: "connector", start: world, end: world });
        break;
      }
      case "pen": {
        gestureRef.current = { kind: "pen", points: [world.x, world.y], lastWorld: world };
        setDraft({ kind: "pen", points: [world.x, world.y] });
        break;
      }
      default:
        break;
    }
  }, [runtime, findSpatialElementAt, spatialIndexRef]);

  const handleStagePointerMove = React.useCallback((event?: CanvasPointerEvent) => {
    const stage = stageRef.current;
    if (!stage) return;
    const screen = getScreenPointer(stage);
    if (!screen) return;
    const state = useCanvasStore.getState();
    const world = screenToWorld(screen, state.viewport);
    runtime.publishCursor(world);
    const shiftKey = Boolean((event?.evt as MouseEvent | undefined)?.shiftKey);

    const gesture = gestureRef.current;
    if (!gesture) return;

    switch (gesture.kind) {
      case "pan": {
        const dx = screen.x - gesture.lastScreen.x;
        const dy = screen.y - gesture.lastScreen.y;
        gesture.lastScreen = screen;
        if (dx !== 0 || dy !== 0) {
          state.setViewport(panBy(useCanvasStore.getState().viewport, dx, dy));
        }
        break;
      }
      case "move": {
        const rawDx = world.x - gesture.startWorld.x;
        const rawDy = world.y - gesture.startWorld.y;
        if (Math.abs(rawDx) > 0.001 || Math.abs(rawDy) > 0.001) gesture.moved = true;
        const { dx, dy, guides: nextGuides } = computeMoveDelta(
          gesture.origins,
          gesture.targetBounds,
          rawDx,
          rawDy,
          state.snapToGrid ? SNAP_GRID_SIZE : 0,
          state.viewport.scale,
        );
        setGuides(nextGuides);
        const moves: Array<{ id: string; x: number; y: number }> = [];
        for (const [id, origin] of gesture.origins) {
          const nx = roundTo(origin.x + dx, 2);
          const ny = roundTo(origin.y + dy, 2);
          moves.push({ id, x: nx, y: ny });
          // Imperative preview keeps dragging smooth even with many objects.
          const node = nodesRef.current.get(id);
          if (node) {
            node.x(nx + origin.width / 2);
            node.y(ny + origin.height / 2);
          }
        }
        const now = performance.now();
        if (gesture.moved && now - gesture.lastCommit >= COMMIT_INTERVAL_MS) {
          gesture.lastCommit = now;
          moveElements(runtime.doc, moves);
        }
        break;
      }
      case "create": {
        gesture.currentWorld = world;
        gesture.constrain = shiftKey;
        if (gesture.tool !== "text") {
          const rawRect = rectFromGesture(gesture.startWorld, world, shiftKey);
          setDraft({
            kind: "shape",
            tool: gesture.tool,
            rect: state.snapToGrid ? snapRectToGrid(rawRect, SNAP_GRID_SIZE) : rawRect,
          });
        }
        break;
      }
      case "marquee": {
        gesture.currentWorld = world;
        setDraft({ kind: "marquee", rect: rectFromPoints(gesture.startWorld, world) });
        break;
      }
      case "connector": {
        gesture.currentWorld = world;
        const hitId = findSpatialElementAt(world, { excludeConnectors: true })?.id ?? null;
        const resolved = resolveConnectorDraft(
          runtime.doc,
          gesture.startElementId,
          gesture.start,
          world,
          hitId,
        );
        gesture.hoverTargetId = resolved.targetId;
        setDraft({ kind: "connector", start: resolved.startPoint, end: resolved.endPoint });
        break;
      }
      case "pen": {
        const minDistance = 1.2 / state.viewport.scale;
        if (
          distance(world, gesture.lastWorld) >= minDistance &&
          gesture.points.length < 6000
        ) {
          gesture.points.push(roundTo(world.x, 2), roundTo(world.y, 2));
          gesture.lastWorld = world;
          setDraft({ kind: "pen", points: gesture.points.slice() });
        }
        break;
      }
      case "crop": {
        const element = readElement(runtime.doc, gesture.elementId);
        if (!element || element.type !== "image") break;
        const local = worldToImageLocal(world, element);
        const next = nextCropSelection(gesture, local);
        gesture.selection = next;
        setCropSelection(next);
        break;
      }
    }
  }, [runtime, setCropSelection, findSpatialElementAt]);

  const finishGesture = React.useCallback(
    (finalScreen: Point | null) => {
      const gesture = gestureRef.current;
      if (!gesture) return;
      gestureRef.current = null;
      const stage = stageRef.current;
      const state = useCanvasStore.getState();
      const doc = runtime.doc;
      const screen = finalScreen ?? getScreenPointer(stage);
      const world = screen ? screenToWorld(screen, state.viewport) : null;
      setDraft(null);
      setGuides(null);

      switch (gesture.kind) {
        case "pan":
          return;

        case "move": {
          if (!world) return;
          const rawDx = world.x - gesture.startWorld.x;
          const rawDy = world.y - gesture.startWorld.y;
          const { dx, dy } = computeMoveDelta(
            gesture.origins,
            gesture.targetBounds,
            rawDx,
            rawDy,
            state.snapToGrid ? SNAP_GRID_SIZE : 0,
            state.viewport.scale,
          );
          if (gesture.moved) {
            const moves = [...gesture.origins].map(([id, origin]) => ({
              id,
              x: roundTo(origin.x + dx, 2),
              y: roundTo(origin.y + dy, 2),
            }));
            moveElements(doc, moves);
            syncFrameMembership(
              doc,
              moves.map((move) => move.id),
            );
            runtime.history.stopCapturing();
            runtime.notifyLocalEdit();
          }
          return;
        }

        case "create": {
          if (!state.canEdit) return;
          const current = world ?? gesture.currentWorld;
          const start = gesture.startWorld;
          const viewportNow = state.viewport;
          const dragged =
            Math.abs(current.x - start.x) * viewportNow.scale >= DRAG_THRESHOLD_PX ||
            Math.abs(current.y - start.y) * viewportNow.scale >= DRAG_THRESHOLD_PX;
          let rect: WorldRect;
          if (!dragged) {
            const x = state.snapToGrid ? snapScalarToGrid(start.x, SNAP_GRID_SIZE) : start.x;
            const y = state.snapToGrid ? snapScalarToGrid(start.y, SNAP_GRID_SIZE) : start.y;
            if (gesture.tool === "text") {
              rect = { x, y, width: DEFAULT_SIZES.text.width, height: 40 };
            } else {
              const size = DEFAULT_SIZES[gesture.tool];
              rect = { x, y, width: size.width, height: size.height };
            }
          } else {
            const raw = rectFromGesture(start, current, gesture.constrain);
            const minimum = 8 / viewportNow.scale;
            rect = {
              x: raw.x,
              y: raw.y,
              width: Math.max(minimum, raw.width),
              height: Math.max(minimum, raw.height),
            };
            if (state.snapToGrid) rect = snapRectToGrid(rect, SNAP_GRID_SIZE);
          }
          if (gesture.tool === "text" && !dragged) {
            const spatial = spatialIndexRef.current;
            const hits = hitTestAtPoint(spatial.lookup, spatial.index, start, {});
            const top = hits[0];
            if (
              top &&
              top.type === "text" &&
              !top.locked &&
              !top.hidden &&
              top.containerId
            ) {
              const container = readElement(doc, top.containerId);
              if (
                container &&
                isShapeElement(container) &&
                !container.locked &&
                !container.hidden &&
                elementContainsPoint(container, start)
              ) {
                runtime.history.stopCapturing();
                state.setSelection([top.id, container.id]);
                state.setEditingId(top.id);
                return;
              }
            }
            const shape = hits.find(
              (element) =>
                !element.locked && !element.hidden && isShapeElement(element),
            );
            if (shape && isShapeElement(shape)) {
              const id = createElementId();
              const z = nextTopZ(doc);
              const groupId = shape.groupId ?? createElementId();
              const createdText = createTextElementInShape(shape, { id, z, groupId });
              runtime.history.stopCapturing();
              createElement(doc, createdText);
              if (!shape.groupId) {
                patchElement(doc, shape.id, { groupId });
              }
              syncFrameMembership(doc, [id]);
              runtime.history.stopCapturing();
              runtime.notifyLocalEdit();
              state.setSelection([id]);
              state.setEditingId(id);
              return;
            }
          }
          const id = createElementId();
          const z = nextTopZ(doc);
          const existing = materializeElements(doc);
          let created: CanvasElement;
          if (gesture.tool === "frame") {
            created = createFrameElement({
              id,
              x: roundTo(rect.x),
              y: roundTo(rect.y),
              z,
              width: Math.max(40, roundTo(rect.width)),
              height: Math.max(40, roundTo(rect.height)),
              name: nextFrameName(existing),
            });
          } else if (gesture.tool === "text") {
            created = createTextElement({
              id,
              x: roundTo(rect.x),
              y: roundTo(rect.y),
              z,
              width: dragged ? Math.max(60, roundTo(rect.width)) : DEFAULT_SIZES.text.width,
            });
          } else if (gesture.tool === "sticky") {
            created = createStickyElement({
              id,
              x: roundTo(rect.x),
              y: roundTo(rect.y),
              z,
              width: roundTo(rect.width),
              height: roundTo(rect.height),
            });
          } else {
            created = createShapeElement(gesture.tool, {
              id,
              x: roundTo(rect.x),
              y: roundTo(rect.y),
              z,
              width: roundTo(rect.width),
              height: roundTo(rect.height),
            });
          }
          runtime.history.stopCapturing();
          createElement(doc, created);
          if (gesture.tool === "frame") {
            syncFrameMembership(
              doc,
              existing
                .filter((element) => element.type !== "frame")
                .map((element) => element.id),
            );
          } else {
            syncFrameMembership(doc, [id]);
          }
          runtime.history.stopCapturing();
          runtime.notifyLocalEdit();
          state.setSelection([id]);
          if (gesture.tool === "text" || gesture.tool === "sticky") {
            state.setEditingId(id);
          }
          return;
        }

        case "marquee": {
          const current = world ?? gesture.currentWorld;
          const rect = rectFromPoints(gesture.startWorld, current);
          const viewportNow = state.viewport;
          const isClick =
            rect.width * viewportNow.scale < DRAG_THRESHOLD_PX &&
            rect.height * viewportNow.scale < DRAG_THRESHOLD_PX;
          if (isClick) {
            if (!gesture.additive) state.clearSelection();
            return;
          }
          const allElements = materializeElements(doc);
          const elements = allElements.filter(
            (element) => !element.locked && !element.hidden,
          );
          const lookup = lookupFromElements(elements);
          const byId = new Map(elements.map((element) => [element.id, element]));
          const rawHits = marqueeHits(
            elements,
            rect,
            lookup,
            spatialIndexRef.current.index,
          ).filter((id) => {
            const element = byId.get(id);
            if (!element || element.type !== "frame") return true;
            const bounds = getElementBounds(element, lookup);
            return (
              bounds.x >= rect.x &&
              bounds.y >= rect.y &&
              bounds.x + bounds.width <= rect.x + rect.width &&
              bounds.y + bounds.height <= rect.y + rect.height
            );
          });
          const hits = [...expandGroupSelection(allElements, rawHits)].filter((id) => {
            const element = byId.get(id);
            return Boolean(element);
          });
          const next = gesture.additive
            ? [...new Set([...gesture.baseSelection, ...hits])]
            : hits;
          state.setSelection(next);
          return;
        }

        case "connector": {
          if (!state.canEdit) return;
          const current = world ?? gesture.currentWorld;
          const hitId =
            findSpatialElementAt(current, { excludeConnectors: true })?.id ?? null;
          const resolved = resolveConnectorDraft(
            doc,
            gesture.startElementId,
            gesture.start,
            current,
            hitId,
          );
          if (
            !resolved.targetId &&
            !gesture.startElementId &&
            Math.hypot(
              resolved.endPoint.x - resolved.startPoint.x,
              resolved.endPoint.y - resolved.startPoint.y,
            ) *
              state.viewport.scale <
              6
          ) {
            return;
          }
          const id = createElementId();
          const z = nextTopZ(doc);
          const connector = createConnectorElement({
            id,
            z,
            start: {
              elementId: gesture.startElementId,
              x: roundTo(resolved.startPoint.x),
              y: roundTo(resolved.startPoint.y),
            },
            end: {
              elementId: resolved.targetId,
              x: roundTo(resolved.endPoint.x),
              y: roundTo(resolved.endPoint.y),
            },
          });
          runtime.history.stopCapturing();
          createElement(doc, connector);
          runtime.history.stopCapturing();
          runtime.notifyLocalEdit();
          state.setSelection([id]);
          return;
        }

        case "pen": {
          if (!state.canEdit) return;
          const tolerance = Math.max(0.75, 1.6 / state.viewport.scale);
          const simplified = simplifyPath(gesture.points, tolerance);
          const id = createElementId();
          const z = nextTopZ(doc);
          const freehand = createFreehandElement({ id, z, points: simplified });
          runtime.history.stopCapturing();
          createElement(doc, freehand);
          syncFrameMembership(doc, [id]);
          runtime.history.stopCapturing();
          runtime.notifyLocalEdit();
          state.setSelection([id]);
          return;
        }

        case "crop": {
          const element = readElement(doc, gesture.elementId);
          if (
            !element ||
            element.type !== "image" ||
            useCanvasStore.getState().croppingId !== gesture.elementId
          ) {
            setCropSelection(FULL_CROP_SELECTION);
            return;
          }
          if (world) {
            const local = worldToImageLocal(world, element);
            gesture.selection = nextCropSelection(gesture, local);
          }
          const next = gesture.selection;
          const initial = gesture.initialSelection;
          const changed =
            Math.abs(next.x - initial.x) > 1e-3 ||
            Math.abs(next.y - initial.y) > 1e-3 ||
            Math.abs(next.width - initial.width) > 1e-3 ||
            Math.abs(next.height - initial.height) > 1e-3;
          if (changed && state.canEdit) {
            const geometry = cropImageElement(element, next);
            runtime.history.stopCapturing();
            patchElement(doc, element.id, geometry);
            runtime.history.stopCapturing();
            useCanvasStore.getState().bumpElementsVersion();
            runtime.notifyLocalEdit();
          }
          setCropSelection(FULL_CROP_SELECTION);
          return;
        }
      }
    },
    [runtime, setCropSelection, findSpatialElementAt, spatialIndexRef],
  );

  // Finish gestures even when the pointer is released outside the canvas.
  React.useEffect(() => {
    const screenFromClient = (clientX: number, clientY: number): Point | null => {
      const rect = containerRef.current?.getBoundingClientRect();
      return rect ? { x: clientX - rect.left, y: clientY - rect.top } : null;
    };
    const onMouseUp = (event: MouseEvent) => {
      if (!gestureRef.current) return;
      finishGesture(screenFromClient(event.clientX, event.clientY));
    };
    const onTouchEnd = (event: TouchEvent) => {
      if (!gestureRef.current) return;
      const touch = event.changedTouches[0];
      finishGesture(
        touch ? screenFromClient(touch.clientX, touch.clientY) : null,
      );
    };
    window.addEventListener("mouseup", onMouseUp);
    window.addEventListener("touchend", onTouchEnd);
    window.addEventListener("touchcancel", onTouchEnd);
    return () => {
      window.removeEventListener("mouseup", onMouseUp);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("touchcancel", onTouchEnd);
    };
  }, [finishGesture]);

  const handleWheel = React.useCallback(
    (event: KonvaEventObject<WheelEvent>) => {
      event.evt.preventDefault();
      const stage = stageRef.current;
      if (!stage) return;
      const pointer = getScreenPointer(stage);
      if (!pointer) return;
      const state = useCanvasStore.getState();
      const evt = event.evt;
      const unit = evt.deltaMode === 1 ? 16 : evt.deltaMode === 2 ? 800 : 1;
      const dx = evt.deltaX * unit;
      const dy = evt.deltaY * unit;
      if (evt.ctrlKey || evt.metaKey) {
        // Pinch gestures on trackpads arrive as ctrl+wheel; zoom around the cursor.
        state.setViewport(zoomByWheel(state.viewport, pointer, dy));
        return;
      }
      // Plain wheel / two-finger trackpad scrolling pans the canvas.
      const panX = evt.shiftKey && dx === 0 ? dy : dx;
      const panY = evt.shiftKey && dx === 0 ? 0 : dy;
      state.setViewport(panBy(state.viewport, -panX, -panY));
    },
    [],
  );

  const touchMetrics = React.useCallback((touches: TouchList) => {
    const container = containerRef.current;
    const a = touches[0];
    const b = touches[1];
    if (!container || !a || !b) return null;
    const rect = container.getBoundingClientRect();
    return {
      center: {
        x: (a.clientX + b.clientX) / 2 - rect.left,
        y: (a.clientY + b.clientY) / 2 - rect.top,
      },
      distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
    };
  }, []);

  const handleTouchStart = React.useCallback(
    (event: CanvasPointerEvent) => {
      const touches = (event.evt as TouchEvent).touches;
      if (touches.length < 2) {
        pinchRef.current = null;
        return false;
      }
      event.evt.preventDefault();
      gestureRef.current = null;
      setDraft(null);
      pinchRef.current = touchMetrics(touches);
      return true;
    },
    [touchMetrics],
  );

  const handleTouchMove = React.useCallback(
    (event: CanvasPointerEvent) => {
      const touches = (event.evt as TouchEvent).touches;
      if (touches.length < 2) return false;
      event.evt.preventDefault();
      const metrics = touchMetrics(touches);
      if (!metrics) return true;
      const previous = pinchRef.current;
      pinchRef.current = metrics;
      if (!previous) return true;
      const state = useCanvasStore.getState();
      let next = panBy(
        state.viewport,
        metrics.center.x - previous.center.x,
        metrics.center.y - previous.center.y,
      );
      if (previous.distance > 0 && metrics.distance > 0) {
        next = zoomAt(next, metrics.center, next.scale * (metrics.distance / previous.distance));
      }
      state.setViewport(next);
      return true;
    },
    [touchMetrics],
  );

  const handleContextMenu = React.useCallback((event: React.MouseEvent<HTMLDivElement>) => {
    event.preventDefault();
    const stage = stageRef.current;
    const container = containerRef.current;
    if (!stage || !container) return;
    const state = useCanvasStore.getState();
    if (!state.synced) return;
    const rect = container.getBoundingClientRect();
    const screen = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    const elementId = findElementIdAt(stage, screen);
    if (elementId) {
      if (!state.selection.has(elementId)) {
        const elements = materializeElements(runtime.doc);
        const selected = expandGroupSelection(elements, [elementId]);
        const visible = [...selected].filter((id) => {
          const element = elements.find((candidate) => candidate.id === id);
          return element && !element.locked && !element.hidden;
        });
        state.setSelection(visible.length > 0 ? visible : [elementId]);
      }
    } else {
      state.clearSelection();
    }
    const x = Math.max(4, Math.min(screen.x, rect.width - 220));
    const y = Math.max(4, Math.min(screen.y, rect.height - 340));
    setContextMenu({ x, y, elementId });
  }, [runtime]);

  const cursorStyle = spaceDown || tool === "hand" ? "grab" : tool === "select" ? "default" : "crosshair";

  return (
    <div
      ref={containerRef}
      data-testid="canvas-container"
      className="absolute inset-0 z-canvas select-none overflow-hidden bg-canvas"
      style={{ touchAction: "none", cursor: cursorStyle }}
      onContextMenu={handleContextMenu}
    >
      {stageSize.width > 0 && stageSize.height > 0 ? (
        <Stage
          ref={stageRef}
          width={stageSize.width}
          height={stageSize.height}
          onMouseDown={handleStagePointerDown}
          onTouchStart={(event) => {
            if (handleTouchStart(event)) return;
            handleStagePointerDown(event);
          }}
          onMouseMove={handleStagePointerMove}
          onTouchMove={(event) => {
            if (handleTouchMove(event)) return;
            if (pinchRef.current) {
              pinchRef.current = null;
              return;
            }
            handleStagePointerMove(event);
          }}
          onTouchEnd={(event) => {
            if ((event.evt as TouchEvent).touches.length < 2) pinchRef.current = null;
          }}
          onTouchCancel={() => {
            pinchRef.current = null;
          }}
          onMouseLeave={() => runtime.publishCursor(null)}
          onWheel={handleWheel}
        >
          <Layer listening={false}>
            <GridBackground
              width={stageSize.width}
              height={stageSize.height}
              viewport={viewport}
              dotColor={palette.gridDot}
            />
          </Layer>
          <Layer>
            <Group x={viewport.x} y={viewport.y} scaleX={viewport.scale} scaleY={viewport.scale}>
              <ElementsLayer
                doc={runtime.doc}
                registerNode={registerNode}
                onPointerDown={handleElementPointerDown}
                onDoubleClick={handleElementDoubleClick}
                theme={theme}
                sketch={sketchRendering}
                spatialIndexRef={spatialIndexRef}
              />
              <Transformer
                ref={transformerRef}
                keepRatio={shiftHeld}
                rotationSnaps={shiftHeld ? ROTATION_SNAPS : undefined}
                rotationSnapTolerance={shiftHeld ? 5 : 0}
                rotateEnabled
                anchorSize={9 / viewport.scale}
                anchorCornerRadius={2.5 / viewport.scale}
                anchorStroke={palette.anchorStroke}
                anchorFill={palette.anchorFill}
                anchorStrokeWidth={1.5 / viewport.scale}
                borderStroke={palette.selection}
                borderStrokeWidth={1.5 / viewport.scale}
                rotateAnchorOffset={26 / viewport.scale}
                padding={4 / viewport.scale}
                boundBoxFunc={(oldBox, newBox) =>
                  newBox.width < 6 || newBox.height < 6 ? oldBox : newBox
                }
                onTransformStart={() => runtime.history.stopCapturing()}
                onTransformEnd={handleTransformEnd}
              />
            </Group>
          </Layer>
          <Layer listening={false}>
            <Group x={viewport.x} y={viewport.y} scaleX={viewport.scale} scaleY={viewport.scale}>
              <RemoteSelections />
              <AlignmentGuidesLayer
                guides={guides}
                visible={visibleWorldRect(viewport, stageSize)}
                scale={viewport.scale}
                guideColor={palette.guide}
                spacingColor={palette.spacingGuide}
              />
              {croppingElement ? (
                <ImageCropOverlay
                  element={croppingElement}
                  selection={cropSelection}
                  scale={viewport.scale}
                  palette={palette}
                />
              ) : null}
              <DraftOverlay draft={draft} scale={viewport.scale} palette={palette} />
            </Group>
          </Layer>
        </Stage>
      ) : null}
      {contextMenu ? (
        <CanvasContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          elementId={contextMenu.elementId}
          onClose={() => setContextMenu(null)}
        />
      ) : null}
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Background grid                                                         */
/* ---------------------------------------------------------------------- */
function GridBackground({
  width,
  height,
  viewport,
  dotColor,
}: {
  width: number;
  height: number;
  viewport: Viewport;
  dotColor: string;
}) {
  const draw = React.useCallback(
    (context: Konva.Context) => {
      const ctx = (context as unknown as { _context: CanvasRenderingContext2D })._context;
      const scale = viewport.scale;
      let step = 24;
      while (step * scale < 16) step *= 2;
      while (step * scale > 56) step /= 2;
      const left = (0 - viewport.x) / scale;
      const top = (0 - viewport.y) / scale;
      const right = (width - viewport.x) / scale;
      const bottom = (height - viewport.y) / scale;
      const startX = Math.floor(left / step) * step;
      const startY = Math.floor(top / step) * step;
      const size = scale >= 1.6 ? 2.2 : 1.9;
      const half = size / 2;
      ctx.save();
      ctx.fillStyle = dotColor;
      for (let wx = startX; wx <= right; wx += step) {
        const sx = Math.round(wx * scale + viewport.x);
        for (let wy = startY; wy <= bottom; wy += step) {
          const sy = Math.round(wy * scale + viewport.y);
          ctx.fillRect(sx - half, sy - half, size, size);
        }
      }
      ctx.restore();
    },
    [viewport, width, height, dotColor],
  );
  return <Shape sceneFunc={draw} listening={false} perfectDrawEnabled={false} />;
}

/* ---------------------------------------------------------------------- */
/* Smart alignment guides                                                 */
/* ---------------------------------------------------------------------- */
function AlignmentGuidesLayer({
  guides,
  visible,
  scale,
  guideColor,
  spacingColor,
}: {
  guides: AlignmentGuides | null;
  visible: WorldRect;
  scale: number;
  guideColor: string;
  spacingColor: string;
}) {
  if (!guides) return null;
  const strokeWidth = 1 / scale;
  const dash = [5 / scale, 4 / scale];
  const tick = 4 / scale;
  return (
    <>
      {guides.vertical.map((x) => (
        <Line
          key={`v-${x}`}
          points={[x, visible.y, x, visible.y + visible.height]}
          stroke={guideColor}
          strokeWidth={strokeWidth}
          dash={dash}
          listening={false}
          perfectDrawEnabled={false}
        />
      ))}
      {guides.horizontal.map((y) => (
        <Line
          key={`h-${y}`}
          points={[visible.x, y, visible.x + visible.width, y]}
          stroke={guideColor}
          strokeWidth={strokeWidth}
          dash={dash}
          listening={false}
          perfectDrawEnabled={false}
        />
      ))}
      {guides.spacing.map((guide) => {
        const key = `s-${guide.orientation}-${guide.start}-${guide.end}-${guide.cross}`;
        if (guide.orientation === "horizontal") {
          const mid = (guide.start + guide.end) / 2;
          return (
            <React.Fragment key={key}>
              <Line
                points={[guide.start, guide.cross, guide.end, guide.cross]}
                stroke={spacingColor}
                strokeWidth={strokeWidth}
                listening={false}
                perfectDrawEnabled={false}
              />
              <Line
                points={[
                  guide.start,
                  guide.cross - tick,
                  guide.start,
                  guide.cross + tick,
                ]}
                stroke={spacingColor}
                strokeWidth={strokeWidth}
                listening={false}
                perfectDrawEnabled={false}
              />
              <Line
                points={[guide.end, guide.cross - tick, guide.end, guide.cross + tick]}
                stroke={spacingColor}
                strokeWidth={strokeWidth}
                listening={false}
                perfectDrawEnabled={false}
              />
              <Text
                x={mid - 12 / scale}
                y={guide.cross - 15 / scale}
                width={24 / scale}
                align="center"
                text={String(Math.round(guide.gap))}
                fontSize={10 / scale}
                fontFamily="sans-serif"
                fill={spacingColor}
                listening={false}
                perfectDrawEnabled={false}
              />
            </React.Fragment>
          );
        }
        const mid = (guide.start + guide.end) / 2;
        return (
          <React.Fragment key={key}>
            <Line
              points={[guide.cross, guide.start, guide.cross, guide.end]}
              stroke={spacingColor}
              strokeWidth={strokeWidth}
              listening={false}
              perfectDrawEnabled={false}
            />
            <Line
              points={[guide.cross - tick, guide.start, guide.cross + tick, guide.start]}
              stroke={spacingColor}
              strokeWidth={strokeWidth}
              listening={false}
              perfectDrawEnabled={false}
            />
            <Line
              points={[guide.cross - tick, guide.end, guide.cross + tick, guide.end]}
              stroke={spacingColor}
              strokeWidth={strokeWidth}
              listening={false}
              perfectDrawEnabled={false}
            />
            <Text
              x={guide.cross + 6 / scale}
              y={mid - 5 / scale}
              text={String(Math.round(guide.gap))}
              fontSize={10 / scale}
              fontFamily="sans-serif"
              fill={spacingColor}
              listening={false}
              perfectDrawEnabled={false}
            />
          </React.Fragment>
        );
      })}
    </>
  );
}

/* ---------------------------------------------------------------------- */
/* Image crop overlay                                                      */
/* ---------------------------------------------------------------------- */
function ImageCropOverlay({
  element,
  selection,
  scale,
  palette,
}: {
  element: ImageElement;
  selection: CropSelection;
  scale: number;
  palette: CanvasPalette;
}) {
  const geometry = boxNodeGeometry(element);
  const x = selection.x * element.width;
  const y = selection.y * element.height;
  const width = selection.width * element.width;
  const height = selection.height * element.height;
  const borderWidth = 1.5 / scale;
  const handleSize = 9 / scale;
  const maskColor = palette.cropMask;
  const cropColor = palette.cropAccent;
  const handles = cropHandlePoints(selection).map((point) => ({
    handle: point.handle,
    x: point.x * element.width,
    y: point.y * element.height,
  }));
  return (
    <Group
      x={geometry.x}
      y={geometry.y}
      offsetX={geometry.offsetX}
      offsetY={geometry.offsetY}
      rotation={geometry.rotation}
      listening={false}
    >
      <Rect x={0} y={0} width={element.width} height={y} fill={maskColor} opacity={0.45} listening={false} />
      <Rect
        x={0}
        y={y + height}
        width={element.width}
        height={Math.max(0, element.height - y - height)}
        fill={maskColor}
        opacity={0.45}
        listening={false}
      />
      <Rect x={0} y={y} width={x} height={height} fill={maskColor} opacity={0.45} listening={false} />
      <Rect
        x={x + width}
        y={y}
        width={Math.max(0, element.width - x - width)}
        height={height}
        fill={maskColor}
        opacity={0.45}
        listening={false}
      />
      <Rect
        x={x}
        y={y}
        width={width}
        height={height}
        stroke={cropColor}
        strokeWidth={borderWidth}
        fillEnabled={false}
        listening={false}
        perfectDrawEnabled={false}
      />
      <Line
        points={[x + width / 3, y, x + width / 3, y + height]}
        stroke={palette.cropGrid}
        strokeWidth={borderWidth}
        opacity={0.55}
        listening={false}
      />
      <Line
        points={[x + (width * 2) / 3, y, x + (width * 2) / 3, y + height]}
        stroke={palette.cropGrid}
        strokeWidth={borderWidth}
        opacity={0.55}
        listening={false}
      />
      <Line
        points={[x, y + height / 3, x + width, y + height / 3]}
        stroke={palette.cropGrid}
        strokeWidth={borderWidth}
        opacity={0.55}
        listening={false}
      />
      <Line
        points={[x, y + (height * 2) / 3, x + width, y + (height * 2) / 3]}
        stroke={palette.cropGrid}
        strokeWidth={borderWidth}
        opacity={0.55}
        listening={false}
      />
      {handles.map((handle) => (
        <Rect
          key={handle.handle}
          x={handle.x - handleSize / 2}
          y={handle.y - handleSize / 2}
          width={handleSize}
          height={handleSize}
          fill={palette.handleFill}
          stroke={cropColor}
          strokeWidth={borderWidth}
          cornerRadius={2 / scale}
          listening={false}
          perfectDrawEnabled={false}
        />
      ))}
    </Group>
  );
}

/* ---------------------------------------------------------------------- */
/* In-progress gesture previews                                            */
/* ---------------------------------------------------------------------- */
function DraftOverlay({
  draft,
  scale,
  palette,
}: {
  draft: Draft;
  scale: number;
  palette: CanvasPalette;
}) {
  if (!draft) return null;
  const strokeWidth = 1.5 / scale;
  switch (draft.kind) {
    case "marquee":
      return (
        <Rect
          x={draft.rect.x}
          y={draft.rect.y}
          width={draft.rect.width}
          height={draft.rect.height}
          fill={palette.draftSelection}
          opacity={0.08}
          stroke={palette.draftSelection}
          strokeWidth={strokeWidth}
          listening={false}
          perfectDrawEnabled={false}
        />
      );
    case "shape": {
      const { rect, tool } = draft;
      const common = {
        fill: palette.draftFill,
        opacity: 0.9,
        stroke: palette.draftStroke,
        strokeWidth,
        dash: [6 / scale, 4 / scale],
        listening: false,
        perfectDrawEnabled: false,
      };
      if (tool === "ellipse") {
        return (
          <Ellipse
            x={rect.x + rect.width / 2}
            y={rect.y + rect.height / 2}
            radiusX={Math.max(0.5, rect.width / 2)}
            radiusY={Math.max(0.5, rect.height / 2)}
            {...common}
          />
        );
      }
      if (tool === "diamond") {
        return (
          <Line
            points={[
              rect.x + rect.width / 2,
              rect.y,
              rect.x + rect.width,
              rect.y + rect.height / 2,
              rect.x + rect.width / 2,
              rect.y + rect.height,
              rect.x,
              rect.y + rect.height / 2,
            ]}
            closed
            {...common}
          />
        );
      }
      return <Rect x={rect.x} y={rect.y} width={rect.width} height={rect.height} cornerRadius={tool === "sticky" ? 8 : 6} {...common} />;
    }
    case "connector":
      return (
        <>
          <Line
            points={[draft.start.x, draft.start.y, draft.end.x, draft.end.y]}
            stroke={palette.draftStroke}
            strokeWidth={2 / scale}
            dash={[8 / scale, 5 / scale]}
            lineCap="round"
            listening={false}
            perfectDrawEnabled={false}
          />
          <Circle
            x={draft.start.x}
            y={draft.start.y}
            radius={4 / scale}
            fill={palette.draftStroke}
            listening={false}
          />
          <Circle
            x={draft.end.x}
            y={draft.end.y}
            radius={4 / scale}
            fill={palette.anchorFill}
            stroke={palette.draftStroke}
            strokeWidth={2 / scale}
            listening={false}
          />
        </>
      );
    case "pen":
      return (
        <Line
          points={draft.points}
          stroke={palette.draftStroke}
          strokeWidth={3 / scale}
          lineCap="round"
          lineJoin="round"
          tension={0.35}
          listening={false}
          perfectDrawEnabled={false}
        />
      );
  }
}
