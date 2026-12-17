import { z } from "zod";

export const ELEMENT_TYPES = [
  "rectangle",
  "ellipse",
  "diamond",
  "text",
  "sticky",
  "connector",
  "freehand",
] as const;
export type ElementType = (typeof ELEMENT_TYPES)[number];

export const MAX_TEXT_LENGTH = 10_000;
export const MAX_STICKY_LENGTH = 5_000;
export const MAX_FREEHAND_POINTS = 40_000;

export const elementIdSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9_-]+$/, "Invalid element id.");

export const hexColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, "Expected a #rrggbb colour.");
export const paintColorSchema = z.union([hexColorSchema, z.literal("transparent")]);
export const strokeStyleSchema = z.enum(["solid", "dashed", "dotted"]);
export type StrokeStyle = z.infer<typeof strokeStyleSchema>;

export const elementStyleSchema = z.object({
  fill: paintColorSchema,
  stroke: paintColorSchema,
  strokeWidth: z.number().finite().min(0).max(40),
  strokeStyle: strokeStyleSchema,
  opacity: z.number().finite().min(0.1).max(1),
  textColor: hexColorSchema,
  fontSize: z.number().finite().min(8).max(160),
});
export type ElementStyle = z.infer<typeof elementStyleSchema>;

const coord = z.number().finite().min(-1_000_000).max(1_000_000);
const dimension = z.number().finite().min(1).max(100_000);
const rotation = z.number().finite().min(-360).max(360);
const zIndex = z
  .string()
  .min(1)
  .max(256)
  .regex(/^[0-9A-Za-z]+$/, "Invalid z-order key.");

const shapeBaseFields = {
  id: elementIdSchema,
  x: coord,
  y: coord,
  width: dimension,
  height: dimension,
  rotation,
  z: zIndex,
  style: elementStyleSchema,
};

export const rectangleElementSchema = z.object({
  ...shapeBaseFields,
  type: z.literal("rectangle"),
});
export const ellipseElementSchema = z.object({
  ...shapeBaseFields,
  type: z.literal("ellipse"),
});
export const diamondElementSchema = z.object({
  ...shapeBaseFields,
  type: z.literal("diamond"),
});

export const textElementSchema = z.object({
  ...shapeBaseFields,
  type: z.literal("text"),
  text: z.string().max(MAX_TEXT_LENGTH),
});

export const stickyElementSchema = z.object({
  ...shapeBaseFields,
  type: z.literal("sticky"),
  text: z.string().max(MAX_STICKY_LENGTH),
});

export const connectorEndpointSchema = z.object({
  /** When set, the endpoint follows this element; x/y are the last known anchor. */
  elementId: elementIdSchema.nullable(),
  x: coord,
  y: coord,
});
export type ConnectorEndpoint = z.infer<typeof connectorEndpointSchema>;

export const connectorElementSchema = z.object({
  id: elementIdSchema,
  type: z.literal("connector"),
  z: zIndex,
  start: connectorEndpointSchema,
  end: connectorEndpointSchema,
  startArrow: z.boolean(),
  endArrow: z.boolean(),
  style: elementStyleSchema,
});

export const freehandElementSchema = z.object({
  ...shapeBaseFields,
  type: z.literal("freehand"),
  /** Flat [x0, y0, x1, y1, ...] relative to the element's x/y origin. */
  points: z
    .array(z.number().finite().min(-1_000).max(100_000))
    .min(2)
    .max(MAX_FREEHAND_POINTS)
    .refine((points) => points.length % 2 === 0, "Points must be [x, y] pairs."),
});

export const canvasElementSchema = z.discriminatedUnion("type", [
  rectangleElementSchema,
  ellipseElementSchema,
  diamondElementSchema,
  textElementSchema,
  stickyElementSchema,
  connectorElementSchema,
  freehandElementSchema,
]);

export type CanvasElement = z.infer<typeof canvasElementSchema>;
export type ShapeElement = Extract<CanvasElement, { type: "rectangle" | "ellipse" | "diamond" }>;
export type RectangleElement = z.infer<typeof rectangleElementSchema>;
export type EllipseElement = z.infer<typeof ellipseElementSchema>;
export type DiamondElement = z.infer<typeof diamondElementSchema>;
export type TextElement = z.infer<typeof textElementSchema>;
export type StickyElement = z.infer<typeof stickyElementSchema>;
export type ConnectorElement = z.infer<typeof connectorElementSchema>;
export type FreehandElement = z.infer<typeof freehandElementSchema>;

/** Elements that have an x/y/width/height box (everything except connectors). */
export type BoxElement = Exclude<CanvasElement, ConnectorElement>;

export function isShapeType(type: ElementType): type is ShapeElement["type"] {
  return type === "rectangle" || type === "ellipse" || type === "diamond";
}

export function isTextualElement(
  element: CanvasElement,
): element is TextElement | StickyElement {
  return element.type === "text" || element.type === "sticky";
}

export function isConnectorElement(element: CanvasElement): element is ConnectorElement {
  return element.type === "connector";
}

export function isBoxElement(element: CanvasElement): element is BoxElement {
  return element.type !== "connector";
}

/** Parses an unknown value as a valid canvas element. */
export function parseElement(value: unknown): CanvasElement {
  return canvasElementSchema.parse(value);
}

export function safeParseElement(
  value: unknown,
): { success: true; data: CanvasElement } | { success: false } {
  const result = canvasElementSchema.safeParse(value);
  return result.success ? { success: true, data: result.data } : { success: false };
}
