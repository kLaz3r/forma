import { roundTo } from "@forma/canvas-core";

/**
 * Ramer-Douglas-Peucker simplification for a flat [x0, y0, x1, y1, ...] path.
 * Keeps freehand strokes compact without changing their visible shape.
 */
export function simplifyPath(points: readonly number[], tolerance: number): number[] {
  const count = Math.floor(points.length / 2);
  if (count <= 2) return points.map((value) => roundTo(value, 2));

  const xs = new Float64Array(count);
  const ys = new Float64Array(count);
  for (let i = 0; i < count; i += 1) {
    xs[i] = points[i * 2] ?? 0;
    ys[i] = points[i * 2 + 1] ?? 0;
  }
  const keep = new Uint8Array(count);
  keep[0] = 1;
  keep[count - 1] = 1;

  const stack: Array<[number, number]> = [[0, count - 1]];
  const toleranceSq = tolerance * tolerance;
  while (stack.length > 0) {
    const range = stack.pop();
    if (!range) break;
    const [first, last] = range;
    if (last - first < 2) continue;
    const ax = xs[first] ?? 0;
    const ay = ys[first] ?? 0;
    const bx = xs[last] ?? 0;
    const by = ys[last] ?? 0;
    const dx = bx - ax;
    const dy = by - ay;
    const lengthSq = dx * dx + dy * dy;
    let maxDistanceSq = -1;
    let index = -1;
    for (let i = first + 1; i < last; i += 1) {
      const px = xs[i] ?? 0;
      const py = ys[i] ?? 0;
      let distanceSq: number;
      if (lengthSq === 0) {
        distanceSq = (px - ax) ** 2 + (py - ay) ** 2;
      } else {
        const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lengthSq));
        const projX = ax + t * dx;
        const projY = ay + t * dy;
        distanceSq = (px - projX) ** 2 + (py - projY) ** 2;
      }
      if (distanceSq > maxDistanceSq) {
        maxDistanceSq = distanceSq;
        index = i;
      }
    }
    if (index !== -1 && maxDistanceSq > toleranceSq) {
      keep[index] = 1;
      stack.push([first, index], [index, last]);
    }
  }

  const result: number[] = [];
  for (let i = 0; i < count; i += 1) {
    if (keep[i]) result.push(roundTo(xs[i] ?? 0, 2), roundTo(ys[i] ?? 0, 2));
  }
  return result;
}
