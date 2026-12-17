import { rectCenter, rotatedRectBounds, type Rect } from "../geometry/rect";
import { estimateTextHeight, TEXT_PADDING } from "./text-metrics";
import type {
  CanvasElement,
  ConnectorElement,
  ConnectorEndpoint,
  ElementStyle,
  FreehandElement,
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
};

export const DEFAULT_STYLES: Record<
  "shape" | "text" | "sticky" | "connector" | "freehand",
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
  };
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
    },
    end: {
      elementId: options.end.elementId,
      x: options.end.x,
      y: options.end.y,
    },
    startArrow: options.startArrow ?? false,
    endArrow: options.endArrow ?? true,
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
