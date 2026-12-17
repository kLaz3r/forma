"use client";

import * as React from "react";
import { Circle, Ellipse, Group, Layer, Line, Rect, Shape, Stage, Transformer } from "react-konva";
import type Konva from "konva";
import type { KonvaEventObject } from "konva/lib/Node";
import type { Group as KonvaGroup } from "konva/lib/Group";
import {
  createConnectorElement,
  createElement,
  createElementId,
  createFreehandElement,
  createShapeElement,
  createStickyElement,
  createTextElement,
  DEFAULT_SIZES,
  distance,
  estimateTextHeight,
  getElementCenter,
  lookupFromElements,
  marqueeHits,
  materializeElements,
  moveElements,
  nextTopZ,
  panBy,
  patchElement,
  projectOntoElement,
  readElement,
  rectFromPoints,
  roundTo,
  screenToWorld,
  zoomByWheel,
  type CanvasElement,
  type ElementPatch,
  type Point,
  type Rect as WorldRect,
  type Viewport,
} from "@forma/canvas-core";
import { useBoardRuntime } from "../runtime";
import { useCanvasStore } from "../store";
import {
  isResizable,
  isRotatable,
  readTransformedBox,
  scaleFreehandPoints,
} from "../lib/node-transform";
import { simplifyPath } from "../lib/simplify";
import { ElementsLayer } from "./ElementsLayer";
import type { CanvasPointerEvent, ElementPointerHandler, RegisterNode } from "./ElementNode";

type CreateTool = "rectangle" | "ellipse" | "diamond" | "sticky" | "text";

type Draft =
  | { kind: "shape"; tool: "rectangle" | "ellipse" | "diamond" | "sticky"; rect: WorldRect }
  | { kind: "marquee"; rect: WorldRect }
  | { kind: "connector"; start: Point; end: Point }
  | { kind: "pen"; points: number[] }
  | null;

type Gesture =
  | { kind: "pan"; lastScreen: Point }
  | {
      kind: "move";
      startWorld: Point;
      origins: Map<string, { x: number; y: number; width: number; height: number }>;
      lastCommit: number;
      moved: boolean;
    }
  | { kind: "create"; tool: CreateTool; startWorld: Point; currentWorld: Point }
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
  | { kind: "pen"; points: number[]; lastWorld: Point };

const COMMIT_INTERVAL_MS = 70;
const DRAG_THRESHOLD_PX = 4;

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
  const containerRef = React.useRef<HTMLDivElement>(null);
  const stageRef = React.useRef<Konva.Stage>(null);
  const transformerRef = React.useRef<Konva.Transformer>(null);
  const nodesRef = React.useRef(new Map<string, KonvaGroup>());
  const gestureRef = React.useRef<Gesture | null>(null);
  const [draft, setDraft] = React.useState<Draft>(null);

  const tool = useCanvasStore((state) => state.tool);
  const spaceDown = useCanvasStore((state) => state.spaceDown);
  const selection = useCanvasStore((state) => state.selection);
  const editingId = useCanvasStore((state) => state.editingId);
  const elementsVersion = useCanvasStore((state) => state.elementsVersion);
  const viewport = useCanvasStore((state) => state.viewport);
  const stageSize = useCanvasStore((state) => state.stageSize);
  const canEdit = useCanvasStore((state) => state.canEdit);

  const registerNode = React.useCallback<RegisterNode>((id, node) => {
    if (node) nodesRef.current.set(id, node);
    else nodesRef.current.delete(id);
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
    if (state.canEdit && state.editingId === null) {
      const elements = materializeElements(runtime.doc);
      const byId = new Map(elements.map((element) => [element.id, element]));
      for (const id of selection) {
        const element = byId.get(id);
        if (!element || !isResizable(element)) continue;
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
  }, [selection, elementsVersion, editingId, canEdit, runtime.doc]);

  const handleTransformEnd = React.useCallback(() => {
    const transformer = transformerRef.current;
    if (!transformer) return;
    const state = useCanvasStore.getState();
    if (!state.canEdit) return;
    const doc = runtime.doc;
    runtime.history.stopCapturing();
    let changed = false;
    for (const node of transformer.nodes()) {
      const group = node as KonvaGroup;
      const id = group.getAttr("elementId");
      if (typeof id !== "string") continue;
      const element = readElement(doc, id);
      if (!element || element.type === "connector") continue;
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

      if (element.type === "connector") {
        if (additive) state.toggleSelected(element.id);
        else state.setSelection([element.id]);
        return;
      }

      if (additive) {
        state.toggleSelected(element.id);
        if (!useCanvasStore.getState().selection.has(element.id)) return;
      } else if (!state.selection.has(element.id)) {
        state.setSelection([element.id]);
      }

      // Viewers (and a stale read-write role that the server has downgraded)
      // can select elements but never start a move gesture.
      if (!useCanvasStore.getState().canEdit) return;

      const selectionNow = useCanvasStore.getState().selection;
      const origins = new Map<string, { x: number; y: number; width: number; height: number }>();
      for (const candidate of materializeElements(runtime.doc)) {
        if (!selectionNow.has(candidate.id) || candidate.type === "connector") continue;
        origins.set(candidate.id, {
          x: candidate.x,
          y: candidate.y,
          width: candidate.width,
          height: candidate.height,
        });
      }
      if (origins.size === 0) return;
      runtime.history.stopCapturing();
      gestureRef.current = {
        kind: "move",
        startWorld: world,
        origins,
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

    if (state.spaceDown || state.tool === "hand" || button === 1) {
      if (button === 1) event.evt.preventDefault();
      gestureRef.current = { kind: "pan", lastScreen: screen };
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
      case "text": {
        gestureRef.current = {
          kind: "create",
          tool: state.tool,
          startWorld: world,
          currentWorld: world,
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
  }, []);

  const handleStagePointerMove = React.useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const screen = getScreenPointer(stage);
    if (!screen) return;
    const state = useCanvasStore.getState();
    const world = screenToWorld(screen, state.viewport);
    runtime.publishCursor(world);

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
        const dx = world.x - gesture.startWorld.x;
        const dy = world.y - gesture.startWorld.y;
        if (Math.abs(dx) > 0.001 || Math.abs(dy) > 0.001) gesture.moved = true;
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
        if (gesture.tool !== "text") {
          setDraft({
            kind: "shape",
            tool: gesture.tool,
            rect: rectFromPoints(gesture.startWorld, world),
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
        const hitId = findElementIdAt(stage, screen);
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
    }
  }, [runtime]);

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

      switch (gesture.kind) {
        case "pan":
          return;

        case "move": {
          if (!world) return;
          const dx = world.x - gesture.startWorld.x;
          const dy = world.y - gesture.startWorld.y;
          if (gesture.moved) {
            const moves = [...gesture.origins].map(([id, origin]) => ({
              id,
              x: roundTo(origin.x + dx, 2),
              y: roundTo(origin.y + dy, 2),
            }));
            moveElements(doc, moves);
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
            if (gesture.tool === "text") {
              rect = { x: start.x, y: start.y, width: DEFAULT_SIZES.text.width, height: 40 };
            } else {
              const size = DEFAULT_SIZES[gesture.tool];
              rect = { x: start.x, y: start.y, width: size.width, height: size.height };
            }
          } else {
            const raw = rectFromPoints(start, current);
            const minimum = 8 / viewportNow.scale;
            rect = {
              x: raw.x,
              y: raw.y,
              width: Math.max(minimum, raw.width),
              height: Math.max(minimum, raw.height),
            };
          }
          const id = createElementId();
          const z = nextTopZ(doc);
          let created: CanvasElement;
          if (gesture.tool === "text") {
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
          runtime.history.stopCapturing();
          runtime.notifyLocalEdit();
          state.setSelection([id]);
          state.setTool("select");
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
          const elements = materializeElements(doc);
          const hits = marqueeHits(elements, rect, lookupFromElements(elements));
          const next = gesture.additive
            ? [...new Set([...gesture.baseSelection, ...hits])]
            : hits;
          state.setSelection(next);
          return;
        }

        case "connector": {
          if (!state.canEdit) return;
          const current = world ?? gesture.currentWorld;
          const hitId = stage && screen ? findElementIdAt(stage, screen) : null;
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
          state.setTool("select");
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
          runtime.history.stopCapturing();
          runtime.notifyLocalEdit();
          state.setSelection([id]);
          state.setTool("select");
          return;
        }
      }
    },
    [runtime],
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
      const deltaY = event.evt.deltaMode === 1 ? event.evt.deltaY * 16 : event.evt.deltaY;
      state.setViewport(zoomByWheel(state.viewport, pointer, deltaY));
    },
    [],
  );

  const cursorStyle = spaceDown || tool === "hand" ? "grab" : tool === "select" ? "default" : "crosshair";

  return (
    <div
      ref={containerRef}
      data-testid="canvas-container"
      className="absolute inset-0 z-canvas select-none overflow-hidden bg-canvas"
      style={{ touchAction: "none", cursor: cursorStyle }}
      onContextMenu={(event) => event.preventDefault()}
    >
      {stageSize.width > 0 && stageSize.height > 0 ? (
        <Stage
          ref={stageRef}
          width={stageSize.width}
          height={stageSize.height}
          onMouseDown={handleStagePointerDown}
          onTouchStart={handleStagePointerDown}
          onMouseMove={handleStagePointerMove}
          onTouchMove={handleStagePointerMove}
          onMouseLeave={() => runtime.publishCursor(null)}
          onWheel={handleWheel}
        >
          <Layer listening={false}>
            <GridBackground width={stageSize.width} height={stageSize.height} viewport={viewport} />
          </Layer>
          <Layer>
            <Group x={viewport.x} y={viewport.y} scaleX={viewport.scale} scaleY={viewport.scale}>
              <ElementsLayer
                doc={runtime.doc}
                registerNode={registerNode}
                onPointerDown={handleElementPointerDown}
                onDoubleClick={handleElementDoubleClick}
              />
              <Transformer
                ref={transformerRef}
                keepRatio={false}
                rotateEnabled
                anchorSize={9 / viewport.scale}
                anchorCornerRadius={2.5 / viewport.scale}
                anchorStroke="#4F46E5"
                anchorFill="#FFFFFF"
                anchorStrokeWidth={1.5 / viewport.scale}
                borderStroke="#4F46E5"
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
              <DraftOverlay draft={draft} scale={viewport.scale} />
            </Group>
          </Layer>
        </Stage>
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
}: {
  width: number;
  height: number;
  viewport: Viewport;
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
      ctx.fillStyle = "#D4D4D8";
      for (let wx = startX; wx <= right; wx += step) {
        const sx = Math.round(wx * scale + viewport.x);
        for (let wy = startY; wy <= bottom; wy += step) {
          const sy = Math.round(wy * scale + viewport.y);
          ctx.fillRect(sx - half, sy - half, size, size);
        }
      }
      ctx.restore();
    },
    [viewport, width, height],
  );
  return <Shape sceneFunc={draw} listening={false} perfectDrawEnabled={false} />;
}

/* ---------------------------------------------------------------------- */
/* In-progress gesture previews                                            */
/* ---------------------------------------------------------------------- */
function DraftOverlay({ draft, scale }: { draft: Draft; scale: number }) {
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
          fill="#6366F1"
          opacity={0.08}
          stroke="#6366F1"
          strokeWidth={strokeWidth}
          listening={false}
          perfectDrawEnabled={false}
        />
      );
    case "shape": {
      const { rect, tool } = draft;
      const common = {
        fill: "#EEF2FF",
        opacity: 0.9,
        stroke: "#4F46E5",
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
            stroke="#4F46E5"
            strokeWidth={2 / scale}
            dash={[8 / scale, 5 / scale]}
            lineCap="round"
            listening={false}
            perfectDrawEnabled={false}
          />
          <Circle x={draft.start.x} y={draft.start.y} radius={4 / scale} fill="#4F46E5" listening={false} />
          <Circle
            x={draft.end.x}
            y={draft.end.y}
            radius={4 / scale}
            fill="#FFFFFF"
            stroke="#4F46E5"
            strokeWidth={2 / scale}
            listening={false}
          />
        </>
      );
    case "pen":
      return (
        <Line
          points={draft.points}
          stroke="#4F46E5"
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
