import { describe, expect, it } from "vitest";
import {
  DEFAULT_VIEWPORT,
  MAX_ZOOM,
  MIN_ZOOM,
  expandRect,
  fitBounds,
  panBy,
  rectsIntersect,
  rectFromPoints,
  resetViewport,
  rotatedRectBounds,
  screenToWorld,
  unionRects,
  visibleWorldRect,
  wheelZoomFactor,
  worldToScreen,
  zoomAt,
  zoomByWheel,
} from "../src";

describe("coordinate transformations", () => {
  it("round-trips between world and screen coordinates", () => {
    const viewport = { x: 120, y: -40, scale: 1.75 };
    const world = { x: 250.5, y: -80.25 };
    const screen = worldToScreen(world, viewport);
    expect(screen).toEqual({ x: 250.5 * 1.75 + 120, y: -80.25 * 1.75 - 40 });
    const back = screenToWorld(screen, viewport);
    expect(back.x).toBeCloseTo(world.x, 10);
    expect(back.y).toBeCloseTo(world.y, 10);
  });

  it("zooms around the cursor, keeping the world point fixed on screen", () => {
    const viewport = { x: 80, y: 30, scale: 1 };
    const cursor = { x: 400, y: 300 };
    const before = screenToWorld(cursor, viewport);

    const zoomedIn = zoomAt(viewport, cursor, 2);
    expect(zoomedIn.scale).toBe(2);
    const afterIn = screenToWorld(cursor, zoomedIn);
    expect(afterIn.x).toBeCloseTo(before.x, 10);
    expect(afterIn.y).toBeCloseTo(before.y, 10);
    // screen position of the same world point is unchanged
    const screenAfter = worldToScreen(before, zoomedIn);
    expect(screenAfter.x).toBeCloseTo(cursor.x, 10);
    expect(screenAfter.y).toBeCloseTo(cursor.y, 10);

    const zoomedOut = zoomAt(zoomedIn, { x: 10, y: 900 }, 0.25);
    const anchor = screenToWorld({ x: 10, y: 900 }, zoomedIn);
    const anchorAfter = screenToWorld({ x: 10, y: 900 }, zoomedOut);
    expect(anchorAfter.x).toBeCloseTo(anchor.x, 10);
    expect(anchorAfter.y).toBeCloseTo(anchor.y, 10);
  });

  it("clamps zoom between MIN_ZOOM and MAX_ZOOM", () => {
    const viewport = { x: 0, y: 0, scale: 1 };
    expect(zoomAt(viewport, { x: 100, y: 100 }, 500).scale).toBe(MAX_ZOOM);
    expect(zoomAt(viewport, { x: 100, y: 100 }, 0.0001).scale).toBe(MIN_ZOOM);
    // no-op when the scale does not change
    expect(zoomAt(viewport, { x: 5, y: 5 }, 1)).toBe(viewport);
  });

  it("produces exponential wheel zoom factors", () => {
    expect(wheelZoomFactor(0)).toBe(1);
    expect(wheelZoomFactor(-100)).toBeGreaterThan(1);
    expect(wheelZoomFactor(100)).toBeLessThan(1);
    expect(wheelZoomFactor(-100) * wheelZoomFactor(100)).toBeCloseTo(1, 10);
    const viewport = { x: 0, y: 0, scale: 1 };
    expect(zoomByWheel(viewport, { x: 50, y: 50 }, -100).scale).toBeGreaterThan(1);
  });

  it("pans by screen-space deltas without touching scale", () => {
    const panned = panBy({ x: 10, y: 20, scale: 2 }, 15, -5);
    expect(panned).toEqual({ x: 25, y: 15, scale: 2 });
  });

  it("resets the viewport", () => {
    expect(resetViewport()).toEqual(DEFAULT_VIEWPORT);
  });

  it("fits content bounds to the centre of the screen", () => {
    const bounds = { x: 100, y: 50, width: 200, height: 100 };
    const screen = { width: 1000, height: 800 };
    const viewport = fitBounds(bounds, screen, { padding: 50, maxScale: 2 });

    // content centre lands on screen centre
    const centerScreen = worldToScreen(
      { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 },
      viewport,
    );
    expect(centerScreen.x).toBeCloseTo(500, 6);
    expect(centerScreen.y).toBeCloseTo(400, 6);
    // content fits inside the padded area
    expect(bounds.width * viewport.scale).toBeLessThanOrEqual(900 + 1e-6);
    expect(bounds.height * viewport.scale).toBeLessThanOrEqual(700 + 1e-6);
    // does not zoom beyond maxScale
    expect(viewport.scale).toBe(2);
  });

  it("returns the default viewport when there is nothing to fit", () => {
    expect(fitBounds(null, { width: 800, height: 600 })).toEqual(DEFAULT_VIEWPORT);
  });

  it("computes the visible world rectangle", () => {
    const viewport = { x: 100, y: 50, scale: 2 };
    const visible = visibleWorldRect(viewport, { width: 400, height: 300 });
    expect(visible).toEqual({ x: -50, y: -25, width: 200, height: 150 });
  });
});

describe("rect helpers", () => {
  it("builds normalised rects from points", () => {
    expect(rectFromPoints({ x: 10, y: 20 }, { x: -5, y: 60 })).toEqual({
      x: -5,
      y: 20,
      width: 15,
      height: 40,
    });
  });

  it("unions, expands and intersects rects", () => {
    const union = unionRects([
      { x: 0, y: 0, width: 10, height: 10 },
      { x: 20, y: 5, width: 10, height: 10 },
    ]);
    expect(union).toEqual({ x: 0, y: 0, width: 30, height: 15 });
    expect(unionRects([])).toBeNull();
    expect(expandRect({ x: 5, y: 5, width: 10, height: 10 }, 2)).toEqual({
      x: 3,
      y: 3,
      width: 14,
      height: 14,
    });
    const a = { x: 0, y: 0, width: 10, height: 10 };
    expect(rectsIntersect(a, { x: 9, y: 9, width: 5, height: 5 })).toBe(true);
    expect(rectsIntersect(a, { x: 10, y: 0, width: 5, height: 5 })).toBe(false);
  });

  it("computes axis-aligned bounds of rotated rects", () => {
    const bounds = rotatedRectBounds({ x: 0, y: 0, width: 100, height: 50 }, 90);
    expect(bounds.width).toBeCloseTo(50, 6);
    expect(bounds.height).toBeCloseTo(100, 6);
    expect(bounds.x).toBeCloseTo(25, 6);
    expect(bounds.y).toBeCloseTo(-25, 6);
    expect(rotatedRectBounds({ x: 1, y: 2, width: 3, height: 4 }, 0)).toEqual({
      x: 1,
      y: 2,
      width: 3,
      height: 4,
    });
  });
});
