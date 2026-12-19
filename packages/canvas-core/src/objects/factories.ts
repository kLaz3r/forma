import { rectCenter, rotatedRectBounds, type Rect } from "../geometry/rect";
import {
  estimateTextHeight,
  TEXT_CONTAINER_PADDING,
  TEXT_PADDING,
} from "./text-metrics";
import { roundTo } from "../geometry/math";
import type {
  CanvasElement,
  ConnectorElement,
  ConnectorEndpoint,
  ConnectorMarker,
  ConnectorRouting,
  ElementStyle,
  FrameElement,
  FreehandElement,
  ImageCrop,
  ImageElement,
  ShapeElement,
  StickyElement,
  TextElement,
} from "./types";
import { elementIdSchema, isShapeType } from "./types";

export type ShapeType = ShapeElement["type"];

export const DEFAULT_STYLE: ElementStyle = {
  fill: "#FFFFFF",
  stroke: "#1F2937",
  strokeWidth: 2,
  strokeStyle: "solid",
  opacity: 1,
  textColor: "#111827",
  fontSize: 20,
  fontWeight: "normal",
  fontStyle: "normal",
  textDecoration: "none",
  textAlign: "left",
};

export const DEFAULT_STYLES: Record<
  "shape" | "text" | "sticky" | "connector" | "freehand" | "image" | "frame",
  ElementStyle
> = {
  shape: { ...DEFAULT_STYLE },
  text: {
    ...DEFAULT_STYLE,
    fill: "transparent",
    stroke: "transparent",
    strokeWidth: 0,
    fontSize: 24,
  },
  sticky: {
    ...DEFAULT_STYLE,
    fill: "#FEF3C7",
    stroke: "#F59E0B",
    strokeWidth: 1.5,
    textColor: "#422006",
    fontSize: 18,
  },
  connector: {
    ...DEFAULT_STYLE,
    fill: "transparent",
    strokeWidth: 2,
  },
  freehand: {
    ...DEFAULT_STYLE,
    fill: "transparent",
    strokeWidth: 3,
  },
  image: {
    ...DEFAULT_STYLE,
    fill: "transparent",
    stroke: "transparent",
    strokeWidth: 0,
  },
  frame: {
    ...DEFAULT_STYLE,
    fill: "#FFFFFF",
    stroke: "#94A3B8",
    strokeWidth: 1.5,
  },
};

export function makeStyle(base: ElementStyle, overrides?: Partial<ElementStyle>): ElementStyle {
  return overrides ? { ...base, ...overrides } : { ...base };
}

export const DEFAULT_SIZES = {
  rectangle: { width: 180, height: 110 },
  ellipse: { width: 160, height: 110 },
  diamond: { width: 160, height: 120 },
  sticky: { width: 180, height: 180 },
  text: { width: 240 },
  freehand: { width: 1, height: 1 },
  frame: { width: 640, height: 400 },
} as const;

export interface CreateShapeOptions {
  id: string;
  x: number;
  y: number;
  z: string;
  width?: number;
  height?: number;
  rotation?: number;
  style?: Partial<ElementStyle>;
}

export function createShapeElement(type: ShapeType, options: CreateShapeOptions): ShapeElement {
  if (!isShapeType(type)) throw new Error(`Unsupported shape type: ${String(type)}`);
  const size = DEFAULT_SIZES[type];
  const base = {
    id: elementIdSchema.parse(options.id),
    x: options.x,
    y: options.y,
    width: Math.max(1, options.width ?? size.width),
    height: Math.max(1, options.height ?? size.height),
    rotation: options.rotation ?? 0,
    z: options.z,
    style: makeStyle(DEFAULT_STYLES.shape, options.style),
  };
  return { ...base, type } as ShapeElement;
}

export interface CreateTextOptions {
  id: string;
  x: number;
  y: number;
  z: string;
  text?: string;
  width?: number;
  height?: number;
  rotation?: number;
  style?: Partial<ElementStyle>;
  groupId?: string;
  frameId?: string;
  containerId?: string;
}

export function createTextElement(options: CreateTextOptions): TextElement {
  const style = makeStyle(DEFAULT_STYLES.text, options.style);
  const text = (options.text ?? "").slice(0, 10_000);
  const width = Math.max(24, options.width ?? DEFAULT_SIZES.text.width);
  const height = Math.max(
    style.fontSize * 1.3 + TEXT_PADDING * 2,
    options.height ?? estimateTextHeight(text || " ", style.fontSize, width),
  );
  return {
    id: elementIdSchema.parse(options.id),
    type: "text",
    x: options.x,
    y: options.y,
    width,
    height,
    rotation: options.rotation ?? 0,
    z: options.z,
    style,
    text,
    ...(options.groupId ? { groupId: options.groupId } : {}),
    ...(options.frameId ? { frameId: options.frameId } : {}),
    ...(options.containerId ? { containerId: options.containerId } : {}),
  };
}

/** Position that centres a text box of the given size inside a shape. */
export function getCenteredTextPosition(
  shape: ShapeElement,
  width: number,
  height: number,
): { x: number; y: number } {
  return {
    x: roundTo(shape.x + shape.width / 2 - width / 2, 2),
    y: roundTo(shape.y + shape.height / 2 - height / 2, 2),
  };
}

/**
 * Creates a centered text element sized to fit inside a shape. Ellipses and
 * diamonds get a narrower text box so text stays within the visible interior.
 */
export function createTextElementInShape(
  shape: ShapeElement,
  options: {
    id: string;
    z: string;
    text?: string;
    style?: Partial<ElementStyle>;
    groupId?: string;
  },
): TextElement {
  const fontSize = options.style?.fontSize ?? DEFAULT_STYLES.text.fontSize;
  const widthFactor =
    shape.type === "ellipse" ? 0.76 : shape.type === "diamond" ? 0.62 : 1;
  const width = Math.max(
    24,
    roundTo(shape.width * widthFactor - TEXT_CONTAINER_PADDING * 2, 2),
  );
  const text = (options.text ?? "").slice(0, 10_000);
  const height = Math.max(
    fontSize * 1.3 + TEXT_PADDING * 2,
    estimateTextHeight(text || " ", fontSize, width),
  );
  const position = getCenteredTextPosition(shape, width, height);
  return createTextElement({
    id: options.id,
    x: position.x,
    y: position.y,
    width,
    height,
    rotation: shape.rotation,
    z: options.z,
    text,
    style: { ...options.style, textAlign: "center" },
    ...(options.groupId ? { groupId: options.groupId } : {}),
    containerId: shape.id,
  });
}

export interface CreateStickyOptions {
  id: string;
  x: number;
  y: number;
  z: string;
  text?: string;
  width?: number;
  height?: number;
  rotation?: number;
  style?: Partial<ElementStyle>;
}

export function createStickyElement(options: CreateStickyOptions): StickyElement {
  const style = makeStyle(DEFAULT_STYLES.sticky, options.style);
  return {
    id: elementIdSchema.parse(options.id),
    type: "sticky",
    x: options.x,
    y: options.y,
    width: Math.max(40, options.width ?? DEFAULT_SIZES.sticky.width),
    height: Math.max(40, options.height ?? DEFAULT_SIZES.sticky.height),
    rotation: options.rotation ?? 0,
    z: options.z,
    style,
    text: (options.text ?? "").slice(0, 5_000),
  };
}

export interface CreateConnectorOptions {
  id: string;
  z: string;
  start: ConnectorEndpoint;
  end: ConnectorEndpoint;
  startArrow?: boolean;
  endArrow?: boolean;
  startMarker?: ConnectorMarker;
  endMarker?: ConnectorMarker;
  routing?: ConnectorRouting;
  label?: string;
  style?: Partial<ElementStyle>;
}

export function createConnectorElement(options: CreateConnectorOptions): ConnectorElement {
  return {
    id: elementIdSchema.parse(options.id),
    type: "connector",
    z: options.z,
    start: {
      elementId: options.start.elementId,
      x: options.start.x,
      y: options.start.y,
      ...(options.start.anchor !== undefined ? { anchor: options.start.anchor } : {}),
    },
    end: {
      elementId: options.end.elementId,
      x: options.end.x,
      y: options.end.y,
      ...(options.end.anchor !== undefined ? { anchor: options.end.anchor } : {}),
    },
    startArrow:
      options.startArrow ??
      (options.startMarker !== undefined ? options.startMarker !== "none" : false),
    endArrow:
      options.endArrow ??
      (options.endMarker !== undefined ? options.endMarker !== "none" : true),
    ...(options.startMarker !== undefined ? { startMarker: options.startMarker } : {}),
    ...(options.endMarker !== undefined ? { endMarker: options.endMarker } : {}),
    routing: options.routing ?? "straight",
    ...(options.label !== undefined ? { label: options.label } : {}),
    style: makeStyle(DEFAULT_STYLES.connector, options.style),
  };
}

export interface CreateFreehandOptions {
  id: string;
  z: string;
  /** World-space points as a flat [x0, y0, x1, y1, ...] array. */
  points: readonly number[];
  style?: Partial<ElementStyle>;
}

/** Builds a freehand element whose points are stored relative to its origin. */
export function createFreehandElement(options: CreateFreehandOptions): FreehandElement {
  const raw = options.points;
  if (raw.length < 2 || raw.length % 2 !== 0) {
    throw new Error("Freehand elements require at least one [x, y] point.");
  }
  const trimmed = raw.length > 20_000 ? raw.slice(0, 20_000) : raw;
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < trimmed.length; i += 2) {
    const px = trimmed[i] ?? 0;
    const py = trimmed[i + 1] ?? 0;
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
  }
  const width = Math.max(1, Math.round((maxX - minX) * 100) / 100);
  const height = Math.max(1, Math.round((maxY - minY) * 100) / 100);
  const relative: number[] = [];
  for (let i = 0; i < trimmed.length; i += 2) {
    relative.push(
      Math.round(Math.min(width, Math.max(0, (trimmed[i] ?? 0) - minX)) * 100) / 100,
      Math.round(Math.min(height, Math.max(0, (trimmed[i + 1] ?? 0) - minY)) * 100) / 100,
    );
  }
  // A single tap still produces a valid (and visible) dot segment.
  if (relative.length === 2) {
    relative.push(Math.min(width, (relative[0] ?? 0) + 0.5), relative[1] ?? 0);
  }
  return {
    id: elementIdSchema.parse(options.id),
    type: "freehand",
    x: Math.round(minX * 100) / 100,
    y: Math.round(minY * 100) / 100,
    width,
    height,
    rotation: 0,
    z: options.z,
    style: makeStyle(DEFAULT_STYLES.freehand, options.style),
    points: relative,
  };
}

export interface CreateImageOptions {
  id: string;
  x: number;
  y: number;
  z: string;
  assetId: string;
  naturalWidth: number;
  naturalHeight: number;
  width?: number;
  height?: number;
  rotation?: number;
  alt?: string;
  crop?: ImageCrop;
  style?: Partial<ElementStyle>;
}

export function createImageElement(options: CreateImageOptions): ImageElement {
  const naturalWidth = Math.max(1, Math.round(options.naturalWidth));
  const naturalHeight = Math.max(1, Math.round(options.naturalHeight));
  const maxDim = 480;
  const scale = Math.min(1, maxDim / Math.max(naturalWidth, naturalHeight));
  const defaultWidth = Math.max(1, Math.round(naturalWidth * scale));
  const defaultHeight = Math.max(1, Math.round(naturalHeight * scale));
  return {
    id: elementIdSchema.parse(options.id),
    type: "image",
    x: options.x,
    y: options.y,
    width: Math.max(1, options.width ?? defaultWidth),
    height: Math.max(1, options.height ?? defaultHeight),
    rotation: options.rotation ?? 0,
    z: options.z,
    style: makeStyle(DEFAULT_STYLES.image, options.style),
    assetId: options.assetId,
    naturalWidth,
    naturalHeight,
    ...(options.alt !== undefined ? { alt: options.alt.slice(0, 200) } : {}),
    ...(options.crop !== undefined ? { crop: options.crop } : {}),
  };
}

export interface CreateFrameOptions {
  id: string;
  x: number;
  y: number;
  z: string;
  width?: number;
  height?: number;
  name?: string;
  rotation?: number;
  style?: Partial<ElementStyle>;
}

export function createFrameElement(options: CreateFrameOptions): FrameElement {
  return {
    id: elementIdSchema.parse(options.id),
    type: "frame",
    x: options.x,
    y: options.y,
    width: Math.max(40, options.width ?? DEFAULT_SIZES.frame.width),
    height: Math.max(40, options.height ?? DEFAULT_SIZES.frame.height),
    rotation: options.rotation ?? 0,
    z: options.z,
    style: makeStyle(DEFAULT_STYLES.frame, options.style),
    name: (options.name ?? "Frame").slice(0, 120),
  };
}

/** Maps a stored style's footprint inside an element for hit-testing/serialisation. */
export function getBoxRect(element: Exclude<CanvasElement, ConnectorElement>): Rect {
  return { x: element.x, y: element.y, width: element.width, height: element.height };
}

export function getRotatedElementRect(element: Exclude<CanvasElement, ConnectorElement>): Rect {
  return rotatedRectBounds(getBoxRect(element), element.rotation);
}

export function getBoxCenter(element: Exclude<CanvasElement, ConnectorElement>): { x: number; y: number } {
  return rectCenter(getBoxRect(element));
}
