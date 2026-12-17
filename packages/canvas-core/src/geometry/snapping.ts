import type { Rect } from "./rect";

/** A single equal-spacing measurement rendered between two adjacent objects. */
export interface SpacingGuide {
  /** `horizontal` measures a horizontal gap (left/right), `vertical` a vertical gap. */
  orientation: "horizontal" | "vertical";
  /** Distance between the two objects along the orientation axis. */
  gap: number;
  /** Segment start along the orientation axis. */
  start: number;
  /** Segment end along the orientation axis. */
  end: number;
  /** Fixed position on the perpendicular axis. */
  cross: number;
}

export interface AlignmentGuides {
  /** World-space x positions of vertical alignment lines. */
  vertical: number[];
  /** World-space y positions of horizontal alignment lines. */
  horizontal: number[];
  /** Equal-spacing indicators between adjacent objects. */
  spacing: SpacingGuide[];
}

export interface SnapMoveOptions {
  /** When greater than zero, positions snap to this world-space grid instead. */
  gridSize?: number;
  /** Maximum distance (world units) at which alignment/spacing snapping engages. */
  threshold: number;
}

export interface SnapMoveResult {
  dx: number;
  dy: number;
  guides: AlignmentGuides | null;
}

const EPSILON = 1e-6;

export function snapScalarToGrid(value: number, grid: number): number {
  if (!(grid > 0)) return value;
  return Math.round(value / grid) * grid;
}

/** Snaps both corners of a rectangle so its position and size sit on the grid. */
export function snapRectToGrid(rect: Rect, grid: number): Rect {
  if (!(grid > 0)) return { ...rect };
  const x = snapScalarToGrid(rect.x, grid);
  const y = snapScalarToGrid(rect.y, grid);
  const right = snapScalarToGrid(rect.x + rect.width, grid);
  const bottom = snapScalarToGrid(rect.y + rect.height, grid);
  return {
    x,
    y,
    width: Math.max(grid, right - x),
    height: Math.max(grid, bottom - y),
  };
}

function pushUniqueLine(lines: number[], value: number): void {
  if (!lines.some((line) => Math.abs(line - value) <= 1e-3)) lines.push(value);
}

function alignmentAxis(
  movingStart: number,
  movingSize: number,
  targetLines: readonly number[],
  threshold: number,
): { delta: number; lines: number[] } | null {
  const movingLines = [movingStart, movingStart + movingSize / 2, movingStart + movingSize];
  let bestDelta: number | null = null;
  for (const line of targetLines) {
    for (const moving of movingLines) {
      const diff = line - moving;
      if (Math.abs(diff) > threshold + EPSILON) continue;
      if (bestDelta === null || Math.abs(diff) < Math.abs(bestDelta) - EPSILON) {
        bestDelta = diff;
      }
    }
  }
  if (bestDelta === null) return null;

  const finalLines = [
    movingStart + bestDelta,
    movingStart + movingSize / 2 + bestDelta,
    movingStart + movingSize + bestDelta,
  ];
  const lines: number[] = [];
  for (const line of targetLines) {
    if (finalLines.some((moving) => Math.abs(line - moving) <= 1e-3)) {
      pushUniqueLine(lines, line);
    }
  }
  lines.sort((a, b) => a - b);
  return { delta: bestDelta, lines };
}

interface AxisRect {
  start: number;
  end: number;
  crossStart: number;
  crossEnd: number;
}

function toAxisRect(rect: Rect, orientation: "horizontal" | "vertical"): AxisRect {
  return orientation === "horizontal"
    ? {
        start: rect.x,
        end: rect.x + rect.width,
        crossStart: rect.y,
        crossEnd: rect.y + rect.height,
      }
    : {
        start: rect.y,
        end: rect.y + rect.height,
        crossStart: rect.x,
        crossEnd: rect.x + rect.width,
      };
}

function overlapSize(aStart: number, aEnd: number, bStart: number, bEnd: number): number {
  return Math.min(aEnd, bEnd) - Math.max(aStart, bStart);
}

function gapCross(a: AxisRect, b: AxisRect): number {
  const overlap = overlapSize(a.crossStart, a.crossEnd, b.crossStart, b.crossEnd);
  if (overlap > EPSILON) {
    return (
      (Math.max(a.crossStart, b.crossStart) + Math.min(a.crossEnd, b.crossEnd)) / 2
    );
  }
  return (a.crossStart + a.crossEnd + b.crossStart + b.crossEnd) / 4;
}

function makeSpacingGuide(
  orientation: "horizontal" | "vertical",
  start: number,
  end: number,
  cross: number,
): SpacingGuide {
  return { orientation, gap: end - start, start, end, cross };
}

interface SpacingCandidate {
  delta: number;
  guides: SpacingGuide[];
}

interface GapPattern {
  gap: number;
  guides: SpacingGuide[];
}

function spacingAxis(
  orientation: "horizontal" | "vertical",
  moving: AxisRect,
  targetRects: readonly Rect[],
  threshold: number,
): SpacingCandidate | null {
  const targets = targetRects
    .map((rect) => toAxisRect(rect, orientation))
    .filter(
      (target) =>
        overlapSize(moving.crossStart, moving.crossEnd, target.crossStart, target.crossEnd) >
        EPSILON,
    );
  if (targets.length === 0) return null;

  // Gather gaps already present between stationary objects that share the
  // moving object's cross-axis band. These patterns can be replicated on
  // either side of the moving selection.
  const patterns: GapPattern[] = [];
  for (let i = 0; i < targets.length; i += 1) {
    for (let j = i + 1; j < targets.length; j += 1) {
      const first = targets[i];
      const second = targets[j];
      const left = first.start <= second.start ? first : second;
      const right = left === first ? second : first;
      if (right.start - left.end <= EPSILON) continue;
      if (overlapSize(left.crossStart, left.crossEnd, right.crossStart, right.crossEnd) <= EPSILON) {
        continue;
      }
      const gap = right.start - left.end;
      const guide = makeSpacingGuide(orientation, left.end, right.start, gapCross(left, right));
      const existing = patterns.find((pattern) => Math.abs(pattern.gap - gap) <= 1e-3);
      if (existing) existing.guides.push(guide);
      else patterns.push({ gap, guides: [guide] });
    }
  }

  let best: SpacingCandidate | null = null;
  const consider = (candidate: SpacingCandidate) => {
    if (Math.abs(candidate.delta) > threshold + EPSILON) return;
    if (best === null || Math.abs(candidate.delta) < Math.abs(best.delta) - EPSILON) {
      best = candidate;
    }
  };

  const movingSize = moving.end - moving.start;
  for (const target of targets) {
    // Place the moving object to the right of this target.
    if (target.end <= moving.start + threshold + EPSILON) {
      for (const pattern of patterns) {
        const delta = target.end + pattern.gap - moving.start;
        if (Math.abs(delta) > threshold + EPSILON) continue;
        const newStart = moving.start + delta;
        consider({
          delta,
          guides: [
            ...pattern.guides,
            makeSpacingGuide(orientation, target.end, newStart, gapCross(target, moving)),
          ],
        });
      }
    }
    // Place the moving object to the left of this target.
    if (target.start >= moving.end - threshold - EPSILON) {
      for (const pattern of patterns) {
        const delta = target.start - pattern.gap - moving.end;
        if (Math.abs(delta) > threshold + EPSILON) continue;
        const newEnd = moving.end + delta;
        consider({
          delta,
          guides: [
            ...pattern.guides,
            makeSpacingGuide(orientation, newEnd, target.start, gapCross(moving, target)),
          ],
        });
      }
    }
  }

  // Centre the moving object between two targets so both gaps are equal.
  for (const left of targets) {
    for (const right of targets) {
      if (left === right) continue;
      if (right.start - left.end <= EPSILON) continue;
      const blocked = targets.some(
        (other) =>
          other !== left &&
          other !== right &&
          other.start < right.start - EPSILON &&
          other.end > left.end + EPSILON,
      );
      if (blocked) continue;
      const available = right.start - left.end;
      if (available < movingSize - EPSILON) continue;
      const gap = (available - movingSize) / 2;
      if (gap < -EPSILON) continue;
      const delta = left.end + gap - moving.start;
      if (Math.abs(delta) > threshold + EPSILON) continue;
      const newStart = moving.start + delta;
      const newEnd = moving.end + delta;
      consider({
        delta,
        guides: [
          makeSpacingGuide(orientation, left.end, newStart, gapCross(left, moving)),
          makeSpacingGuide(orientation, newEnd, right.start, gapCross(moving, right)),
        ],
      });
    }
  }

  return best;
}

function dedupeSpacing(guides: readonly SpacingGuide[]): SpacingGuide[] {
  const result: SpacingGuide[] = [];
  for (const guide of guides) {
    if (
      result.some(
        (existing) =>
          existing.orientation === guide.orientation &&
          Math.abs(existing.start - guide.start) <= 1e-3 &&
          Math.abs(existing.end - guide.end) <= 1e-3 &&
          Math.abs(existing.cross - guide.cross) <= 1e-3,
      )
    ) {
      continue;
    }
    result.push(guide);
  }
  return result;
}

/**
 * Applies grid snapping or smart alignment/spacing snapping to a proposed move
 * delta. `moving` is the union bounds of the moving selection at its original
 * position; `targets` are the bounds of stationary objects to align against.
 */
export function computeSnapMove(
  moving: Rect,
  targets: readonly Rect[],
  rawDx: number,
  rawDy: number,
  options: SnapMoveOptions,
): SnapMoveResult {
  const gridSize = options.gridSize ?? 0;
  if (gridSize > 0) {
    return {
      dx: snapScalarToGrid(moving.x + rawDx, gridSize) - moving.x,
      dy: snapScalarToGrid(moving.y + rawDy, gridSize) - moving.y,
      guides: null,
    };
  }
  const threshold = options.threshold;
  if (targets.length === 0 || !(threshold > 0)) {
    return { dx: rawDx, dy: rawDy, guides: null };
  }

  const rawMoving: Rect = {
    x: moving.x + rawDx,
    y: moving.y + rawDy,
    width: moving.width,
    height: moving.height,
  };

  const xLines: number[] = [];
  const yLines: number[] = [];
  for (const target of targets) {
    pushUniqueLine(xLines, target.x);
    pushUniqueLine(xLines, target.x + target.width / 2);
    pushUniqueLine(xLines, target.x + target.width);
    pushUniqueLine(yLines, target.y);
    pushUniqueLine(yLines, target.y + target.height / 2);
    pushUniqueLine(yLines, target.y + target.height);
  }

  const alignmentX = alignmentAxis(rawMoving.x, rawMoving.width, xLines, threshold);
  const alignmentY = alignmentAxis(rawMoving.y, rawMoving.height, yLines, threshold);
  const spacingX = spacingAxis(
    "horizontal",
    toAxisRect(rawMoving, "horizontal"),
    targets,
    threshold,
  );
  const spacingY = spacingAxis(
    "vertical",
    toAxisRect(rawMoving, "vertical"),
    targets,
    threshold,
  );

  let correctionX = alignmentX?.delta ?? 0;
  let correctionY = alignmentY?.delta ?? 0;
  let spacingGuides: SpacingGuide[] = [];
  let verticalLines: number[] = alignmentX?.lines ?? [];
  let horizontalLines: number[] = alignmentY?.lines ?? [];

  if (
    spacingX &&
    (alignmentX === null || Math.abs(spacingX.delta) < Math.abs(alignmentX.delta) - EPSILON)
  ) {
    correctionX = spacingX.delta;
    spacingGuides = spacingGuides.concat(spacingX.guides);
    verticalLines = [];
  }
  if (
    spacingY &&
    (alignmentY === null || Math.abs(spacingY.delta) < Math.abs(alignmentY.delta) - EPSILON)
  ) {
    correctionY = spacingY.delta;
    spacingGuides = spacingGuides.concat(spacingY.guides);
    horizontalLines = [];
  }

  spacingGuides = dedupeSpacing(spacingGuides);
  const hasGuides =
    verticalLines.length > 0 || horizontalLines.length > 0 || spacingGuides.length > 0;
  return {
    dx: rawDx + correctionX,
    dy: rawDy + correctionY,
    guides: hasGuides
      ? { vertical: verticalLines, horizontal: horizontalLines, spacing: spacingGuides }
      : null,
  };
}
