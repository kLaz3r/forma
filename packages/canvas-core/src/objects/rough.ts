import type { Point } from "../geometry/math";

export type RoughStroke = Point[];

function hashSeed(seed: string): number {
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function mulberry32(initial: number): () => number {
  let state = initial;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function roundPoint(point: Point): Point {
  return { x: Math.round(point.x * 100) / 100, y: Math.round(point.y * 100) / 100 };
}

function jitterPolyline(
  corners: readonly Point[],
  closed: boolean,
  rng: () => number,
  amplitude: number,
  step: number,
): RoughStroke {
  if (corners.length < 2) return corners.map((point) => ({ ...point }));
  const result: Point[] = [];
  const segmentCount = closed ? corners.length : corners.length - 1;
  for (let index = 0; index < segmentCount; index += 1) {
    const from = corners[index] as Point;
    const to = corners[(index + 1) % corners.length] as Point;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const length = Math.hypot(dx, dy);
    if (length <= 0.0001) continue;
    const ux = dx / length;
    const uy = dy / length;
    const perpendicularX = -uy;
    const perpendicularY = ux;
    const subdivisions = Math.max(2, Math.ceil(length / step));
    for (let part = 0; part < subdivisions; part += 1) {
      const t = part / subdivisions;
      const exactStart = !closed && index === 0 && part === 0;
      if (exactStart) {
        result.push(roundPoint(from));
        continue;
      }
      const offset = (rng() * 2 - 1) * amplitude;
      const along = (rng() * 2 - 1) * amplitude * 0.35;
      result.push(
        roundPoint({
          x: from.x + dx * t + ux * along + perpendicularX * offset,
          y: from.y + dy * t + uy * along + perpendicularY * offset,
        }),
      );
    }
  }
  if (!closed) {
    result.push(roundPoint(corners[corners.length - 1] as Point));
  } else if (result.length === 0) {
    result.push(roundPoint(corners[0] as Point));
  }
  return result;
}

function clampedAmplitude(width: number, height: number, amplitude: number): number {
  const smaller = Math.min(Math.abs(width), Math.abs(height));
  const cap = Math.max(0.45, smaller * 0.07 + 0.35);
  return Math.max(0.45, Math.min(amplitude, cap));
}

function roundedRectCorners(
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): Point[] {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  if (r <= 0.01) {
    return [
      { x, y },
      { x: x + width, y },
      { x: x + width, y: y + height },
      { x, y: y + height },
    ];
  }
  const points: Point[] = [];
  const arcs = [
    { cx: x + width - r, cy: y + r, start: -Math.PI / 2, end: 0 },
    { cx: x + width - r, cy: y + height - r, start: 0, end: Math.PI / 2 },
    { cx: x + r, cy: y + height - r, start: Math.PI / 2, end: Math.PI },
    { cx: x + r, cy: y + r, start: Math.PI, end: Math.PI * 1.5 },
  ];
  for (const arc of arcs) {
    for (let part = 0; part < 4; part += 1) {
      const angle = arc.start + ((arc.end - arc.start) * part) / 3;
      const point = roundPoint({
        x: arc.cx + Math.cos(angle) * r,
        y: arc.cy + Math.sin(angle) * r,
      });
      const last = points[points.length - 1];
      if (!last || Math.abs(last.x - point.x) > 0.01 || Math.abs(last.y - point.y) > 0.01) {
        points.push(point);
      }
    }
  }
  return points;
}

/** Two sketchy passes around a closed polygon. */
export function roughClosedPolyline(
  corners: readonly Point[],
  seed: string,
  amplitude = 1.6,
): RoughStroke[] {
  if (corners.length < 2) return [corners.map((point) => ({ ...point }))];
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const point of corners) {
    minX = Math.min(minX, point.x);
    minY = Math.min(minY, point.y);
    maxX = Math.max(maxX, point.x);
    maxY = Math.max(maxY, point.y);
  }
  const amp = clampedAmplitude(maxX - minX, maxY - minY, amplitude);
  const randomA = mulberry32(hashSeed(`${seed}:a`));
  const randomB = mulberry32(hashSeed(`${seed}:b`));
  return [
    jitterPolyline(corners, true, randomA, amp, 18),
    jitterPolyline(corners, true, randomB, amp * 0.8, 14),
  ];
}

/** Two sketchy passes along an open polyline, keeping both endpoints exact. */
export function roughOpenPolyline(
  points: readonly Point[],
  seed: string,
  amplitude = 1.2,
): RoughStroke[] {
  if (points.length < 2) return [points.map((point) => ({ ...point }))];
  const amp = Math.max(0.35, amplitude);
  const randomA = mulberry32(hashSeed(`${seed}:a`));
  const randomB = mulberry32(hashSeed(`${seed}:b`));
  return [
    jitterPolyline(points, false, randomA, amp, 20),
    jitterPolyline(points, false, randomB, amp * 0.75, 16),
  ];
}

export function roughRectangle(
  x: number,
  y: number,
  width: number,
  height: number,
  seed: string,
  amplitude = 1.6,
): RoughStroke[] {
  return roughRoundedRectangle(x, y, width, height, 0, seed, amplitude);
}

export function roughRoundedRectangle(
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
  seed: string,
  amplitude = 1.6,
): RoughStroke[] {
  return roughClosedPolyline(roundedRectCorners(x, y, width, height, radius), seed, amplitude);
}

export function roughEllipse(
  centerX: number,
  centerY: number,
  radiusX: number,
  radiusY: number,
  seed: string,
  amplitude = 1.6,
): RoughStroke[] {
  const amp = clampedAmplitude(radiusX * 2, radiusY * 2, amplitude);
  const build = (random: () => number): RoughStroke => {
    const start = random() * Math.PI * 2;
    const segments = Math.max(16, Math.min(34, Math.round((radiusX + radiusY) * 0.5)));
    const points: Point[] = [];
    for (let index = 0; index < segments; index += 1) {
      const angle = start + (Math.PI * 2 * 1.03 * index) / segments;
      const wobbleX = (random() * 2 - 1) * amp;
      const wobbleY = (random() * 2 - 1) * amp;
      points.push(
        roundPoint({
          x: centerX + Math.cos(angle) * (radiusX + wobbleX),
          y: centerY + Math.sin(angle) * (radiusY + wobbleY),
        }),
      );
    }
    return points;
  };
  const randomA = mulberry32(hashSeed(`${seed}:a`));
  const randomB = mulberry32(hashSeed(`${seed}:b`));
  return [build(randomA), build(randomB)];
}

export function roughDiamond(
  x: number,
  y: number,
  width: number,
  height: number,
  seed: string,
  amplitude = 1.6,
): RoughStroke[] {
  const centerX = x + width / 2;
  const centerY = y + height / 2;
  return roughClosedPolyline(
    [
      { x: centerX, y },
      { x: x + width, y: centerY },
      { x: centerX, y: y + height },
      { x, y: centerY },
    ],
    seed,
    amplitude,
  );
}
