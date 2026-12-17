import {
  normalizeRotation,
  roundTo,
  type BoxElement,
  type CanvasElement,
  type ConnectorElement,
} from "@forma/canvas-core";

export interface BoxNodeGeometry {
  /** Centre of the unrotated box (Konva node position). */
  x: number;
  y: number;
  offsetX: number;
  offsetY: number;
  rotation: number;
  width: number;
  height: number;
}

/**
 * Box elements are rendered as a Konva Group positioned at the box centre
 * with an offset of half the size, so rotation always happens around the
 * centre, matching the world-coordinate model in canvas-core.
 */
export function boxNodeGeometry(element: BoxElement): BoxNodeGeometry {
  const width = element.width;
  const height = element.height;
  return {
    x: element.x + width / 2,
    y: element.y + height / 2,
    offsetX: width / 2,
    offsetY: height / 2,
    rotation: element.rotation,
    width,
    height,
  };
}

export const MIN_BOX_SIZE = 8;
export const MIN_TEXT_WIDTH = 24;
export const MIN_STICKY_SIZE = 40;

export interface NodeTransformInput {
  x(): number;
  y(): number;
  rotation(): number;
  scaleX(): number;
  scaleY(): number;
}

export interface TransformedBox {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
}

/** Reads a transformer-modified Konva node back into world geometry. */
export function readTransformedBox(
  node: NodeTransformInput,
  element: BoxElement,
): TransformedBox {
  const scaleX = node.scaleX();
  const scaleY = node.scaleY();
  const minWidth = element.type === "sticky" ? MIN_STICKY_SIZE : element.type === "text" ? MIN_TEXT_WIDTH : MIN_BOX_SIZE;
  const minHeight = element.type === "sticky" ? MIN_STICKY_SIZE : element.type === "text" ? 16 : MIN_BOX_SIZE;
  const width = roundTo(Math.max(minWidth, element.width * scaleX), 2);
  const height = roundTo(Math.max(minHeight, element.height * scaleY), 2);
  const centerX = node.x();
  const centerY = node.y();
  return {
    x: roundTo(centerX - width / 2, 2),
    y: roundTo(centerY - height / 2, 2),
    width,
    height,
    rotation: roundTo(normalizeRotation(node.rotation()), 2),
    scaleX,
    scaleY,
  };
}

/** Rescales freehand points proportionally when its bounding box is resized. */
export function scaleFreehandPoints(
  points: readonly number[],
  oldWidth: number,
  oldHeight: number,
  newWidth: number,
  newHeight: number,
): number[] {
  const sx = oldWidth > 0 ? newWidth / oldWidth : 1;
  const sy = oldHeight > 0 ? newHeight / oldHeight : 1;
  return points.map((value, index) => roundTo(value * (index % 2 === 0 ? sx : sy), 2));
}

/** Which selection kinds may be rotated with the transformer. */
export function isRotatable(element: CanvasElement): boolean {
  return (
    element.type === "rectangle" ||
    element.type === "ellipse" ||
    element.type === "diamond" ||
    element.type === "sticky" ||
    element.type === "image"
  );
}

export function isResizable(element: CanvasElement): element is BoxElement {
  return element.type !== "connector";
}

export function isConnector(element: CanvasElement): element is ConnectorElement {
  return element.type === "connector";
}
