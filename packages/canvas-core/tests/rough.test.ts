import { describe, expect, it } from "vitest";
import {
  createConnectorElement,
  createShapeElement,
  roughClosedPolyline,
  roughEllipse,
  roughOpenPolyline,
  roughRectangle,
  roughRoundedRectangle,
  serializeSvg,
} from "../src";

describe("rough sketch geometry", () => {
  it("generates deterministic two-pass strokes", () => {
    const first = roughRectangle(0, 0, 160, 80, "shape-a");
    const second = roughRectangle(0, 0, 160, 80, "shape-a");
    expect(first).toHaveLength(2);
    expect(first).toEqual(second);
    expect(first[0]!.length).toBeGreaterThan(4);
    expect(roughRectangle(0, 0, 160, 80, "shape-b")).not.toEqual(first);
    expect(roughRoundedRectangle(0, 0, 160, 80, 12, "shape-a")[0]!.length).toBeGreaterThan(
      first[0]!.length,
    );
  });

  it("keeps connector endpoints exact while jittering intermediate points", () => {
    const route = [
      { x: 0, y: 0 },
      { x: 120, y: 0 },
      { x: 120, y: 80 },
    ];
    const strokes = roughOpenPolyline(route, "conn-1");
    expect(strokes).toHaveLength(2);
    for (const stroke of strokes) {
      expect(stroke[0]).toEqual({ x: 0, y: 0 });
      expect(stroke[stroke.length - 1]).toEqual({ x: 120, y: 80 });
      expect(stroke.length).toBeGreaterThan(route.length);
    }
    expect(strokes[0]).not.toEqual(route);
  });

  it("creates wobbly closed ellipses and diamonds", () => {
    const ellipse = roughEllipse(100, 60, 80, 40, "e1");
    expect(ellipse).toHaveLength(2);
    expect(ellipse[0]!.length).toBeGreaterThanOrEqual(16);
    for (const point of ellipse[0]!) {
      expect(Math.abs(point.x - 100)).toBeLessThan(85);
      expect(Math.abs(point.y - 60)).toBeLessThan(45);
    }
    const diamond = roughClosedPolyline(
      [
        { x: 50, y: 0 },
        { x: 100, y: 40 },
        { x: 50, y: 80 },
        { x: 0, y: 40 },
      ],
      "d1",
    );
    expect(diamond).toHaveLength(2);
  });

  it("supports sketch rendering in SVG exports", () => {
    const rect = createShapeElement("rectangle", {
      id: "r1",
      x: 0,
      y: 0,
      z: "a1",
      width: 160,
      height: 80,
    });
    const ellipse = createShapeElement("ellipse", {
      id: "e1",
      x: 200,
      y: 0,
      z: "a2",
      width: 120,
      height: 80,
    });
    const connector = createConnectorElement({
      id: "c1",
      z: "a3",
      start: { elementId: "r1", x: 160, y: 40 },
      end: { elementId: "e1", x: 200, y: 40 },
    });
    const clean = serializeSvg([rect, ellipse, connector]);
    const sketch = serializeSvg([rect, ellipse, connector], { sketch: true });
    expect(clean).not.toContain('stroke-opacity="0.72"');
    expect(sketch).toContain('stroke-opacity="0.72"');
    expect(sketch.split("<polyline ").length).toBeGreaterThan(clean.split("<polyline ").length);
    expect(sketch).toContain('rx="6" ry="6" fill="#FFFFFF" stroke="none"');
  });
});
