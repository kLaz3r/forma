import { describe, expect, it } from "vitest";
import {
  createConnectorElement,
  createShapeElement,
  createStickyElement,
  cullElementsToViewport,
  elementIntersectsCullRect,
  lookupFromElements,
  viewportCullRect,
  VIEWPORT_CULL_MARGIN_PX,
} from "../src";

const screen = { width: 800, height: 600 };

describe("viewport culling", () => {
  it("expands the visible viewport by the configured screen-pixel margin", () => {
    const viewport = { x: 0, y: 0, scale: 1 };
    const rect = viewportCullRect(viewport, screen);
    expect(rect).toEqual({
      x: -VIEWPORT_CULL_MARGIN_PX,
      y: -VIEWPORT_CULL_MARGIN_PX,
      width: 800 + VIEWPORT_CULL_MARGIN_PX * 2,
      height: 600 + VIEWPORT_CULL_MARGIN_PX * 2,
    });
    const zoomed = viewportCullRect({ x: 100, y: 50, scale: 2 }, screen, { marginPx: 100 });
    // Visible world rect at scale 2: x -50..350, y -25..275. Margin is 50 world units.
    expect(zoomed.x).toBeCloseTo(-100);
    expect(zoomed.y).toBeCloseTo(-75);
    expect(zoomed.width).toBeCloseTo(500);
    expect(zoomed.height).toBeCloseTo(400);
  });

  it("keeps elements inside the viewport or margin and culls distant ones", () => {
    const viewport = { x: 0, y: 0, scale: 1 };
    const inside = createShapeElement("rectangle", {
      id: "inside",
      x: 100,
      y: 100,
      z: "a1",
      width: 100,
      height: 80,
    });
    // At x=-200..-100, this sits within the 256px left margin.
    const margin = createShapeElement("rectangle", {
      id: "margin",
      x: -200,
      y: 100,
      z: "a2",
      width: 100,
      height: 80,
    });
    const far = createShapeElement("rectangle", {
      id: "far",
      x: -1000,
      y: 100,
      z: "a3",
      width: 100,
      height: 80,
    });
    const hidden = { ...inside, id: "hidden", hidden: true };
    const visible = cullElementsToViewport([inside, margin, far, hidden], viewport, screen);
    expect(visible.map((element) => element.id)).toEqual(["inside", "margin"]);
  });

  it("keeps selected/editing elements mounted even when offscreen", () => {
    const viewport = { x: 0, y: 0, scale: 1 };
    const far = createStickyElement({
      id: "selected-far",
      x: -2000,
      y: 100,
      z: "a1",
    });
    const visible = cullElementsToViewport([far], viewport, screen, {
      alwaysRender: new Set(["selected-far"]),
    });
    expect(visible.map((element) => element.id)).toEqual(["selected-far"]);
  });

  it("keeps connectors crossing the viewport even when endpoints are offscreen", () => {
    const viewport = { x: 0, y: 0, scale: 1 };
    const left = createShapeElement("rectangle", {
      id: "left",
      x: -600,
      y: 280,
      z: "a1",
      width: 100,
      height: 40,
    });
    const right = createShapeElement("rectangle", {
      id: "right",
      x: 1400,
      y: 280,
      z: "a2",
      width: 100,
      height: 40,
    });
    const connector = createConnectorElement({
      id: "conn",
      z: "a3",
      start: { elementId: "left", x: -500, y: 300 },
      end: { elementId: "right", x: 1400, y: 300 },
    });
    const elements = [left, right, connector];
    const lookup = lookupFromElements(elements);
    const visible = cullElementsToViewport(elements, viewport, screen, { lookup });
    expect(visible.map((element) => element.id)).toContain("conn");
    expect(elementIntersectsCullRect(connector, viewportCullRect(viewport, screen), lookup)).toBe(
      true,
    );
  });
});
