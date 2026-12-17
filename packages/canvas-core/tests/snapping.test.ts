import { describe, expect, it } from "vitest";
import { computeSnapMove, snapRectToGrid, type Rect } from "../src";

function rect(x: number, y: number, width: number, height: number): Rect {
  return { x, y, width, height };
}

describe("grid snapping", () => {
  it("snaps a moving selection's origin to the grid", () => {
    const result = computeSnapMove(rect(10, 10, 50, 50), [], 13.2, -2, {
      gridSize: 24,
      threshold: 6,
    });
    expect(result).toEqual({ dx: 14, dy: -10, guides: null });
  });

  it("snaps both corners of a rectangle when drawing", () => {
    expect(snapRectToGrid(rect(10, 20, 58, 30), 24)).toEqual({
      x: 0,
      y: 24,
      width: 72,
      height: 24,
    });
  });
});

describe("smart alignment guides", () => {
  it("snaps edges to nearby object edges and reports the guide", () => {
    const target = rect(100, 100, 200, 100);
    const result = computeSnapMove(rect(0, 0, 50, 50), [target], 98, 0, {
      threshold: 6,
    });
    expect(result.dx).toBe(100);
    expect(result.dy).toBe(0);
    expect(result.guides).toEqual({ vertical: [100], horizontal: [], spacing: [] });
  });

  it("snaps centres to other object centres", () => {
    const target = rect(100, 100, 100, 100);
    const result = computeSnapMove(rect(120, 0, 40, 50), [target], 9, 0, {
      threshold: 6,
    });
    expect(result.dx).toBe(10);
    expect(result.guides?.vertical).toEqual([150]);
  });

  it("shows every target line aligned with the snapped selection", () => {
    const targets = [rect(100, 0, 100, 100), rect(200, 200, 100, 100)];
    const result = computeSnapMove(rect(0, 0, 100, 50), targets, 101, 0, {
      threshold: 6,
    });
    expect(result.dx).toBe(100);
    expect(result.guides?.vertical).toEqual([100, 150, 200]);
  });

  it("does not snap when objects are outside the threshold", () => {
    const target = rect(100, 100, 100, 100);
    const result = computeSnapMove(rect(0, 0, 50, 50), [target], -50, 0, {
      threshold: 6,
    });
    expect(result).toEqual({ dx: -50, dy: 0, guides: null });
  });
});

describe("equal spacing guides", () => {
  it("centres a moving object between two objects with equal gaps", () => {
    const targets = [rect(0, 0, 50, 50), rect(200, 0, 50, 50)];
    const result = computeSnapMove(rect(0, 0, 60, 50), targets, 94, 0, {
      threshold: 6,
    });
    expect(result.dx).toBe(95);
    expect(result.guides?.vertical).toEqual([]);
    expect(result.guides?.spacing).toHaveLength(2);
    expect(result.guides?.spacing.map((guide) => [guide.start, guide.end, guide.gap])).toEqual([
      [50, 95, 45],
      [155, 200, 45],
    ]);
  });

  it("replicates an existing gap next to another object", () => {
    const targets = [rect(0, 0, 40, 40), rect(60, 0, 40, 40)];
    const result = computeSnapMove(rect(130, 0, 40, 40), targets, -6, 0, {
      threshold: 6,
    });
    expect(result.dx).toBe(-10);
    const spacing = result.guides?.spacing ?? [];
    expect(spacing).toHaveLength(2);
    expect(spacing.every((guide) => guide.gap === 20)).toBe(true);
    expect(spacing.map((guide) => [guide.start, guide.end])).toEqual([
      [40, 60],
      [100, 120],
    ]);
  });

  it("supports vertical equal spacing", () => {
    const targets = [rect(0, 0, 50, 50), rect(0, 200, 50, 50)];
    const result = computeSnapMove(rect(0, 0, 50, 60), targets, 0, 94, {
      threshold: 6,
    });
    expect(result.dy).toBe(95);
    const spacing = result.guides?.spacing ?? [];
    expect(spacing).toHaveLength(2);
    expect(spacing.map((guide) => [guide.orientation, guide.start, guide.end])).toEqual([
      ["vertical", 50, 95],
      ["vertical", 155, 200],
    ]);
  });
});
