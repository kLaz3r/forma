import type { Point } from "../geometry/math";
import { rotatedRectBounds, unionRects, type Rect } from "../geometry/rect";
import type {
  CanvasElement,
  ConnectorAnchor,
  ConnectorElement,
  ConnectorRouting,
  ElementStyle,
} from "./types";
import { isConnectorElement } from "./types";

export type FixedConnectorAnchor = Exclude<ConnectorAnchor, "auto">;
export const CONNECTOR_ANCHOR_SIDES: readonly FixedConnectorAnchor[] = [
  "top",
  "right",
  "bottom",
  "left",
];

/** Cardinal anchor points on the outline of a shape. */
export function getElementAnchorPoints(
  element: Exclude<CanvasElement, ConnectorElement>,
  lookup?: ElementLookup,
): Record<FixedConnectorAnchor, Point> {
  const bounds = getElementBounds(element, lookup);
  const cx = bounds.x + bounds.width / 2;
  const cy = bounds.y + bounds.height / 2;
  return {
    top: { x: cx, y: bounds.y },
    right: { x: bounds.x + bounds.width, y: cy },
    bottom: { x: cx, y: bounds.y + bounds.height },
    left: { x: bounds.x, y: cy },
  };
}

export function connectorAnchorPoint(
  element: Exclude<CanvasElement, ConnectorElement>,
  side: FixedConnectorAnchor,
  lookup?: ElementLookup,
): Point {
  return getElementAnchorPoints(element, lookup)[side];
}

/** Picks the side of a shape that faces the opposite endpoint. */
export function chooseConnectorAnchor(
  element: Exclude<CanvasElement, ConnectorElement>,
  toward: Point,
  lookup?: ElementLookup,
): FixedConnectorAnchor {
  const bounds = getElementBounds(element, lookup);
  const cx = bounds.x + bounds.width / 2;
  const cy = bounds.y + bounds.height / 2;
  const dx = toward.x - cx;
  const dy = toward.y - cy;
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? "right" : "left";
  return dy >= 0 ? "bottom" : "top";
}

export type ElementLookup = (id: string) => CanvasElement | null | undefined;

export function createLookup(elements: Iterable<CanvasElement>): ElementLookup {
  const map = new Map<string, CanvasElement>();
  for (const element of elements) map.set(element.id, element);
  return (id) => map.get(id) ?? null;
}

export interface ResolvedEndpoint {
  attached: boolean;
  point: Point;
}

/**
 * Resolves the two world-space endpoints of a connector. Attached endpoints
 * track their target element (its bounds centre is used as a seed and is then
 * projected onto the shape outline toward the opposite endpoint).
 */
export function resolveConnectorPoints(
  connector: ConnectorElement,
  lookup: ElementLookup,
): { start: Point; end: Point } {
  const rawStart = rawEndpoint(connector.start, lookup);
  const rawEnd = rawEndpoint(connector.end, lookup);
  const routing: ConnectorRouting = connector.routing ?? "straight";
  const resolveAttached = (
    endpoint: ConnectorElement["start"],
    element: Exclude<CanvasElement, ConnectorElement>,
    toward: Point,
  ): Point => {
    if (endpoint.anchor && endpoint.anchor !== "auto") {
      return connectorAnchorPoint(element, endpoint.anchor, lookup);
    }
    if (routing === "elbow") {
      return connectorAnchorPoint(
        element,
        chooseConnectorAnchor(element, toward, lookup),
        lookup,
      );
    }
    return projectOntoElement(element, toward);
  };
  const start = rawStart.attached
    ? resolveAttached(connector.start, rawStart.element, rawEnd.point)
    : rawStart.point;
  const end = rawEnd.attached
    ? resolveAttached(connector.end, rawEnd.element, rawStart.point)
    : rawEnd.point;
  return { start, end };
}

type RawEndpoint =
  | { attached: true; element: Exclude<CanvasElement, ConnectorElement>; point: Point }
  | { attached: false; point: Point };

function rawEndpoint(
  endpoint: ConnectorElement["start"],
  lookup: ElementLookup,
): RawEndpoint {
  if (endpoint.elementId) {
    const target = lookup(endpoint.elementId);
    if (target && !isConnectorElement(target)) {
      const bounds = getElementBounds(target, lookup);
      return {
        attached: true,
        element: target,
        point: { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 },
      };
    }
  }
  return { attached: false, point: { x: endpoint.x, y: endpoint.y } };
}

/** Projects the centre of `element` onto its outline toward `toward`. */
export function projectOntoElement(element: Exclude<CanvasElement, ConnectorElement>, toward: Point): Point {
  const bounds = getElementBounds(element);
  const cx = bounds.x + bounds.width / 2;
  const cy = bounds.y + bounds.height / 2;
  const hw = bounds.width / 2;
  const hh = bounds.height / 2;
  const dx = toward.x - cx;
  const dy = toward.y - cy;
  if (Math.abs(dx) < 1e-9 && Math.abs(dy) < 1e-9) return { x: cx, y: cy };
  if (hw <= 0 || hh <= 0) return { x: cx, y: cy };

  let t: number;
  if (element.type === "ellipse") {
    t = 1 / Math.sqrt((dx / hw) ** 2 + (dy / hh) ** 2);
  } else if (element.type === "diamond") {
    t = 1 / (Math.abs(dx) / hw + Math.abs(dy) / hh);
  } else {
    const tx = Math.abs(dx) < 1e-9 ? Number.POSITIVE_INFINITY : hw / Math.abs(dx);
    const ty = Math.abs(dy) < 1e-9 ? Number.POSITIVE_INFINITY : hh / Math.abs(dy);
    t = Math.min(tx, ty);
  }
  return { x: cx + dx * t, y: cy + dy * t };
}

/** World-space axis-aligned bounds of a single element. */
export function getElementBounds(element: CanvasElement, lookup?: ElementLookup): Rect {
  if (isConnectorElement(element)) {
    const resolve = lookup ?? (() => null);
    const { start, end } = resolveConnectorPoints(element, resolve);
    const pad = Math.max(2, element.style.strokeWidth);
    return {
      x: Math.min(start.x, end.x) - pad,
      y: Math.min(start.y, end.y) - pad,
      width: Math.abs(end.x - start.x) + pad * 2,
      height: Math.abs(end.y - start.y) + pad * 2,
    };
  }
  return rotatedRectBounds(
    { x: element.x, y: element.y, width: element.width, height: element.height },
    element.rotation,
  );
}

/** Union of the bounds of several elements, or null when empty. */
export function getElementsBounds(
  elements: readonly CanvasElement[],
  lookup?: ElementLookup,
): Rect | null {
  if (elements.length === 0) return null;
  const resolve = lookup ?? createLookup(elements);
  return unionRects(elements.map((element) => getElementBounds(element, resolve)));
}

export function getElementCenter(element: CanvasElement, lookup?: ElementLookup): Point {
  const bounds = getElementBounds(element, lookup);
  return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
}

export function styleEquals(a: ElementStyle, b: ElementStyle): boolean {
  return (
    a.fill === b.fill &&
    a.stroke === b.stroke &&
    a.strokeWidth === b.strokeWidth &&
    a.strokeStyle === b.strokeStyle &&
    a.opacity === b.opacity &&
    a.textColor === b.textColor &&
    a.fontSize === b.fontSize &&
    a.fontWeight === b.fontWeight &&
    a.fontStyle === b.fontStyle &&
    a.textDecoration === b.textDecoration &&
    a.textAlign === b.textAlign
  );
}
