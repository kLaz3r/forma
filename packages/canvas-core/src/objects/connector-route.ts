import type { Point } from "../geometry/math";
import type { ConnectorElement, ConnectorMarker, ConnectorRouting } from "./types";

function dedupe(points: Point[]): Point[] {
  const result: Point[] = [];
  for (const point of points) {
    const last = result[result.length - 1];
    if (!last || Math.abs(last.x - point.x) > 0.01 || Math.abs(last.y - point.y) > 0.01) {
      result.push(point);
    }
  }
  return result.length >= 2 ? result : [points[0] as Point, points[points.length - 1] as Point];
}

function cubicPoint(p0: Point, c1: Point, c2: Point, p1: Point, t: number): Point {
  const mt = 1 - t;
  const a = mt * mt * mt;
  const b = 3 * mt * mt * t;
  const c = 3 * mt * t * t;
  const d = t * t * t;
  return {
    x: a * p0.x + b * c1.x + c * c2.x + d * p1.x,
    y: a * p0.y + b * c1.y + c * c2.y + d * p1.y,
  };
}

/**
 * Converts resolved connector endpoints into a polyline in world space.
 * Curved connectors are sampled into line segments so Konva, PNG and SVG
 * rendering all follow the identical path.
 */
export function sampleConnectorRoute(
  start: Point,
  end: Point,
  routing: ConnectorRouting = "straight",
): Point[] {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (routing === "elbow") {
    if (Math.abs(dx) >= Math.abs(dy)) {
      const midX = (start.x + end.x) / 2;
      return dedupe([start, { x: midX, y: start.y }, { x: midX, y: end.y }, end]);
    }
    const midY = (start.y + end.y) / 2;
    return dedupe([start, { x: start.x, y: midY }, { x: end.x, y: midY }, end]);
  }
  if (routing === "curved") {
    let c1: Point;
    let c2: Point;
    if (Math.abs(dx) >= Math.abs(dy)) {
      c1 = { x: start.x + dx * 0.5, y: start.y };
      c2 = { x: start.x + dx * 0.5, y: end.y };
    } else {
      c1 = { x: start.x, y: start.y + dy * 0.5 };
      c2 = { x: end.x, y: start.y + dy * 0.5 };
    }
    const points: Point[] = [];
    const segments = 24;
    for (let index = 0; index <= segments; index += 1) {
      points.push(cubicPoint(start, c1, c2, end, index / segments));
    }
    return dedupe(points);
  }
  return [start, end];
}

/** Point halfway along a polyline by arc length. */
export function polylineMidpoint(points: readonly Point[]): Point {
  if (points.length === 0) return { x: 0, y: 0 };
  if (points.length === 1) return points[0] as Point;
  let total = 0;
  const lengths: number[] = [];
  for (let index = 1; index < points.length; index += 1) {
    const a = points[index - 1] as Point;
    const b = points[index] as Point;
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    lengths.push(length);
    total += length;
  }
  if (total <= 0) return points[0] as Point;
  const target = total / 2;
  let walked = 0;
  for (let index = 1; index < points.length; index += 1) {
    const length = lengths[index - 1] ?? 0;
    if (walked + length >= target) {
      const t = length > 0 ? (target - walked) / length : 0;
      const a = points[index - 1] as Point;
      const b = points[index] as Point;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    walked += length;
  }
  return points[points.length - 1] as Point;
}

/** Effective marker for one end, falling back to the legacy arrow booleans. */
export function getConnectorMarker(
  connector: ConnectorElement,
  side: "start" | "end",
): ConnectorMarker {
  const explicit = side === "start" ? connector.startMarker : connector.endMarker;
  if (explicit) return explicit;
  const legacyArrow = side === "start" ? connector.startArrow : connector.endArrow;
  return legacyArrow ? "arrow" : "none";
}

export function resolveConnectorMarkers(connector: ConnectorElement): {
  start: ConnectorMarker;
  end: ConnectorMarker;
} {
  return {
    start: getConnectorMarker(connector, "start"),
    end: getConnectorMarker(connector, "end"),
  };
}

export function connectorMarkerSize(strokeWidth: number): number {
  return 10 + Math.max(1, strokeWidth) * 2;
}

function normalizeVector(dx: number, dy: number): Point {
  const length = Math.hypot(dx, dy);
  if (length <= 1e-9) return { x: 1, y: 0 };
  return { x: dx / length, y: dy / length };
}

/** Outward unit direction at one end of a route. */
export function connectorEndpointDirection(
  route: readonly Point[],
  side: "start" | "end",
): Point {
  const points = dedupe([...route]);
  if (points.length < 2) return { x: 1, y: 0 };
  if (side === "start") {
    const first = points[0] as Point;
    const next = points[1] as Point;
    return normalizeVector(first.x - next.x, first.y - next.y);
  }
  const last = points[points.length - 1] as Point;
  const previous = points[points.length - 2] as Point;
  return normalizeVector(last.x - previous.x, last.y - previous.y);
}

function trimDistance(marker: ConnectorMarker, size: number): number {
  switch (marker) {
    case "arrow":
    case "triangle":
      return size * 0.8;
    case "diamond":
      return size * 0.75;
    case "circle":
      return size * 0.2;
    default:
      return 0;
  }
}

function trimPolylineStart(points: Point[], distance: number): Point[] {
  if (distance <= 0 || points.length < 2) return points;
  let remaining = distance;
  for (let index = 1; index < points.length; index += 1) {
    const from = points[index - 1] as Point;
    const to = points[index] as Point;
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    if (length <= 1e-9) continue;
    if (remaining < length - 1e-9) {
      const t = remaining / length;
      const start = {
        x: from.x + (to.x - from.x) * t,
        y: from.y + (to.y - from.y) * t,
      };
      return [start, ...points.slice(index)];
    }
    remaining -= length;
  }
  return points;
}

/** Shortens a route so strokes end underneath or behind endpoint markers. */
export function trimConnectorRoute(
  route: readonly Point[],
  startMarker: ConnectorMarker,
  endMarker: ConnectorMarker,
  strokeWidth: number,
): Point[] {
  const original = dedupe([...route]);
  if (original.length < 2) return original;
  const size = connectorMarkerSize(strokeWidth);
  const startDistance = trimDistance(startMarker, size);
  const endDistance = trimDistance(endMarker, size);
  let points = trimPolylineStart(original, startDistance);
  if (endDistance > 0) {
    points = trimPolylineStart([...points].reverse(), endDistance).reverse();
  }
  if (points.length < 2) return original;
  return dedupe(points);
}

export interface ConnectorMarkerShape {
  marker: ConnectorMarker;
  kind: "polygon" | "line" | "circle";
  points?: Point[];
  center?: Point;
  radius?: number;
  filled: boolean;
}

/** Builds renderer-agnostic geometry for both endpoint markers. */
export function buildConnectorMarkerShapes(
  route: readonly Point[],
  startMarker: ConnectorMarker,
  endMarker: ConnectorMarker,
  strokeWidth: number,
): ConnectorMarkerShape[] {
  const size = connectorMarkerSize(strokeWidth);
  const shapes: ConnectorMarkerShape[] = [];
  const addMarker = (
    marker: ConnectorMarker,
    point: Point,
    direction: Point,
  ) => {
    if (marker === "none") return;
    const perp = { x: -direction.y, y: direction.x };
    if (marker === "bar") {
      const half = size * 0.45;
      shapes.push({
        marker,
        kind: "line",
        points: [
          { x: point.x + perp.x * half, y: point.y + perp.y * half },
          { x: point.x - perp.x * half, y: point.y - perp.y * half },
        ],
        filled: false,
      });
      return;
    }
    if (marker === "circle") {
      const radius = size * 0.32;
      shapes.push({
        marker,
        kind: "circle",
        center: {
          x: point.x - direction.x * radius,
          y: point.y - direction.y * radius,
        },
        radius,
        filled: true,
      });
      return;
    }
    if (marker === "diamond") {
      const halfWidth = size * 0.42;
      const mid = {
        x: point.x - direction.x * size * 0.5,
        y: point.y - direction.y * size * 0.5,
      };
      const back = {
        x: point.x - direction.x * size,
        y: point.y - direction.y * size,
      };
      shapes.push({
        marker,
        kind: "polygon",
        points: [
          point,
          { x: mid.x + perp.x * halfWidth, y: mid.y + perp.y * halfWidth },
          back,
          { x: mid.x - perp.x * halfWidth, y: mid.y - perp.y * halfWidth },
        ],
        filled: true,
      });
      return;
    }
    const length = marker === "triangle" ? size * 0.9 : size;
    const halfWidth = size * (marker === "triangle" ? 0.42 : 0.45);
    const base = {
      x: point.x - direction.x * length,
      y: point.y - direction.y * length,
    };
    shapes.push({
      marker,
      kind: "polygon",
      points: [
        point,
        { x: base.x + perp.x * halfWidth, y: base.y + perp.y * halfWidth },
        { x: base.x - perp.x * halfWidth, y: base.y - perp.y * halfWidth },
      ],
      filled: marker === "arrow",
    });
  };

  if (route.length >= 2) {
    if (startMarker !== "none") {
      addMarker(
        startMarker,
        route[0] as Point,
        connectorEndpointDirection(route, "start"),
      );
    }
    if (endMarker !== "none") {
      addMarker(
        endMarker,
        route[route.length - 1] as Point,
        connectorEndpointDirection(route, "end"),
      );
    }
  }
  return shapes;
}
