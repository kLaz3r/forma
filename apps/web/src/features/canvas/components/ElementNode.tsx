"use client";

import * as React from "react";
import { Group } from "react-konva";
import type { Group as KonvaGroup } from "konva/lib/Group";
import type { KonvaEventObject } from "konva/lib/Node";
import type * as Y from "yjs";
import type { CanvasElement, CanvasThemeName, ElementLookup } from "@forma/canvas-core";
import { useElement } from "../hooks/use-elements";
import { boxNodeGeometry } from "../lib/node-transform";
import { useCanvasStore } from "../store";
import { ElementContent } from "./ElementContent";

export type CanvasPointerEvent = KonvaEventObject<MouseEvent | TouchEvent>;
export type RegisterNode = (id: string, node: KonvaGroup | null) => void;
export type ElementPointerHandler = (event: CanvasPointerEvent, element: CanvasElement) => void;

export interface ElementNodeProps {
  id: string;
  ymap: Y.Map<unknown>;
  lookup: ElementLookup;
  registerNode: RegisterNode;
  onPointerDown: ElementPointerHandler;
  onDoubleClick: ElementPointerHandler;
  theme: CanvasThemeName;
  sketch: boolean;
}

/**
 * One box element (rectangle, ellipse, diamond, text, sticky, freehand).
 * Subscribes to its own Y.Map, so moving or restyling an element re-renders
 * only that element's Konva group.
 */
export const ElementNode = React.memo(function ElementNode({
  id,
  ymap,
  lookup,
  registerNode,
  onPointerDown,
  onDoubleClick,
  theme,
  sketch,
}: ElementNodeProps) {
  const element = useElement(id, ymap);
  const tool = useCanvasStore((state) => state.tool);
  const selected = useCanvasStore((state) => state.selection.has(id));
  const editing = useCanvasStore((state) => state.editingId === id);
  const groupRef = React.useRef<KonvaGroup>(null);

  React.useEffect(() => {
    const node = groupRef.current;
    if (!node) return;
    node.setAttr("elementId", id);
    registerNode(id, node);
    return () => registerNode(id, null);
  }, [id, registerNode]);

  if (!element || element.type === "connector" || element.hidden) return null;

  const listening = !editing && tool !== "hand" && !element.locked;
  const geometry = boxNodeGeometry(element);

  const handlePointerDown = (event: CanvasPointerEvent) => {
    onPointerDown(event, element);
  };
  const handleDoubleClick = (event: CanvasPointerEvent) => {
    onDoubleClick(event, element);
  };

  return (
    <Group
      ref={groupRef}
      id={`el-${id}`}
      name="element"
      x={geometry.x}
      y={geometry.y}
      offsetX={geometry.offsetX}
      offsetY={geometry.offsetY}
      rotation={geometry.rotation}
      scaleX={1}
      scaleY={1}
      opacity={element.style.opacity}
      listening={listening}
      onMouseDown={handlePointerDown}
      onTouchStart={handlePointerDown}
      onDblClick={handleDoubleClick}
      onDblTap={handleDoubleClick}
    >
      <ElementContent
        element={element}
        lookup={lookup}
        selected={selected}
        editing={editing}
        theme={theme}
        sketch={sketch}
      />
    </Group>
  );
});

export interface ConnectorNodeProps extends ElementNodeProps {
  /** Changes whenever any element changes so attached endpoints re-resolve. */
  revision: number;
}

/**
 * Connector elements resolve their endpoints against the current elements on
 * every revision, so they follow attached shapes as they move or resize.
 */
export const ConnectorNode = React.memo(function ConnectorNode({
  id,
  ymap,
  lookup,
  revision,
  registerNode,
  onPointerDown,
  onDoubleClick,
  theme,
  sketch,
}: ConnectorNodeProps) {
  const element = useElement(id, ymap);
  const tool = useCanvasStore((state) => state.tool);
  const selected = useCanvasStore((state) => state.selection.has(id));
  const groupRef = React.useRef<KonvaGroup>(null);

  React.useEffect(() => {
    const node = groupRef.current;
    if (!node) return;
    node.setAttr("elementId", id);
    registerNode(id, node);
    return () => registerNode(id, null);
  }, [id, registerNode]);

  if (!element || element.type !== "connector" || element.hidden) return null;

  return (
    <Group
      ref={groupRef}
      name="element"
      opacity={element.style.opacity}
      listening={tool !== "hand" && !element.locked}
      onMouseDown={(event) => onPointerDown(event, element)}
      onTouchStart={(event) => onPointerDown(event, element)}
      onDblClick={(event) => onDoubleClick(event, element)}
      onDblTap={(event) => onDoubleClick(event, element)}
    >
      <ElementContent
        element={element}
        lookup={lookup}
        selected={selected}
        theme={theme}
        sketch={sketch}
      />
      <RevisionMarker revision={revision} />
    </Group>
  );
});

/** Invisible zero-size text-free marker: keeps `revision` referenced. */
function RevisionMarker({ revision }: { revision: number }) {
  void revision;
  return null;
}
