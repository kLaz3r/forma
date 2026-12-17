import { describe, expect, it } from "vitest";
import {
  createConnectorElement,
  createFreehandElement,
  createShapeElement,
  createStickyElement,
  createTextElement,
  getElementBounds,
  getElementsBounds,
  marqueeHits,
  pruneSelection,
  selectionBounds,
  serializeSvg,
  toggleSelection,
  createLookup,
} from "../src";

const rectA = createShapeElement("rectangle", { id: "a", x: 0, y: 0, z: "a0", width: 100, height: 50 });
const rectB = createShapeElement("rectangle", { id: "b", x: 200, y: 100, z: "a1", width: 100, height: 50 });

describe("selection helpers", () => {
  it("computes bounds around the selection", () => {
    expect(selectionBounds([rectA, rectB], new Set(["a", "b"]))).toEqual({
      x: 0,
      y: 0,
      width: 300,
      height: 150,
    });
    expect(selectionBounds([rectA, rectB], new Set(["a"]))).toEqual({ x: 0, y: 0, width: 100, height: 50 });
    expect(selectionBounds([rectA, rectB], new Set())).toBeNull();
  });

  it("finds elements intersecting a marquee", () => {
    expect(marqueeHits([rectA, rectB], { x: -10, y: -10, width: 60, height: 60 })).toEqual(["a"]);
    expect(marqueeHits([rectA, rectB], { x: 50, y: 25, width: 300, height: 200 })).toEqual(["a", "b"]);
    expect(marqueeHits([rectA, rectB], { x: 120, y: 0, width: 50, height: 50 })).toEqual([]);
  });

  it("toggles, prunes and accounts for rotated bounds", () => {
    expect([...toggleSelection(new Set(["a"]), "b", true)]).toEqual(["a", "b"]);
    expect([...toggleSelection(new Set(["a", "b"]), "a", true)]).toEqual(["b"]);
    expect([...toggleSelection(new Set(["a", "b"]), "b", false)]).toEqual(["b"]);
    expect([...pruneSelection(new Set(["a", "ghost"]), [rectA])]).toEqual(["a"]);

    const rotated = createShapeElement("rectangle", {
      id: "r",
      x: 0,
      y: 0,
      z: "a0",
      width: 100,
      height: 50,
      rotation: 90,
    });
    const bounds = getElementBounds(rotated);
    expect(bounds.x).toBeCloseTo(25, 6);
    expect(bounds.y).toBeCloseTo(-25, 6);
    expect(bounds.width).toBeCloseTo(50, 6);
    expect(bounds.height).toBeCloseTo(100, 6);
  });

  it("includes connector bounds resolved against attached elements", () => {
    const connector = createConnectorElement({
      id: "c",
      z: "a2",
      start: { elementId: "a", x: 0, y: 0 },
      end: { elementId: "b", x: 0, y: 0 },
    });
    const lookup = createLookup([rectA, rectB, connector]);
    const bounds = getElementBounds(connector, lookup);
    // line runs from A's outline at (100,50) to B's outline at (200,100), padded by stroke width (2)
    expect(bounds.x).toBeCloseTo(98, 5);
    expect(bounds.y).toBeCloseTo(48, 5);
    expect(bounds.x + bounds.width).toBeCloseTo(202, 5);
    expect(bounds.y + bounds.height).toBeCloseTo(102, 5);
    expect(getElementsBounds([rectA, rectB, connector], lookup)).toMatchObject({ x: 0, y: 0 });
  });
});

describe("SVG export", () => {
  it("serialises all element types into vector markup", () => {
    const sticky = createStickyElement({ id: "s", x: 400, y: 40, z: "a1", text: "Ship <v1> & learn" });
    const text = createTextElement({ id: "t", x: 0, y: 200, z: "a2", text: "Hello world" });
    const ellipse = createShapeElement("ellipse", { id: "e", x: 250, y: 250, z: "a3", width: 120, height: 80 });
    const diamond = createShapeElement("diamond", { id: "d", x: 450, y: 250, z: "a4", width: 100, height: 100 });
    const connector = createConnectorElement({
      id: "c",
      z: "a5",
      start: { elementId: "a", x: 100, y: 25 },
      end: { elementId: "b", x: 200, y: 125 },
    });
    const freehand = createFreehandElement({ id: "f", z: "a6", points: [0, 400, 30, 420, 60, 390] });

    const svg = serializeSvg([rectA, rectB, sticky, text, ellipse, diamond, connector, freehand], { padding: 20 });
    expect(svg.startsWith("<svg ")).toBe(true);
    expect(svg).toContain("</svg>");
    expect(svg).toContain("<rect ");
    expect(svg).toContain("<ellipse ");
    expect(svg).toContain("<polygon ");
    expect(svg).toContain("<line ");
    expect(svg).toContain("<path ");
    expect(svg).toContain("Ship &lt;v1&gt; &amp;");
    expect(svg).toContain("learn");
    expect(svg).not.toContain("<v1>");
    expect(svg).toContain("Hello");
    // bounds-based viewport: content starts at (0,0) with 20px padding
    expect(svg).toContain('viewBox="-20 -20 ');
    // arrows are rendered as polygons in addition to the diamond
    expect((svg.match(/<polygon /g) ?? []).length).toBeGreaterThanOrEqual(2);
  });

  it("handles empty boards gracefully", () => {
    const svg = serializeSvg([]);
    expect(svg).toContain('width="800" height="600"');
    expect(svg).toContain("Empty board");
  });

  it("applies element opacity consistently to shapes, text, stickies and freehand", () => {
    const rect = createShapeElement("rectangle", {
      id: "r",
      x: 0,
      y: 0,
      z: "a1",
      style: { opacity: 0.5 },
    });
    const text = createTextElement({ id: "t", x: 200, y: 0, z: "a2", text: "Faded", style: { opacity: 0.25 } });
    const sticky = createStickyElement({ id: "s", x: 400, y: 0, z: "a3", text: "Half", style: { opacity: 0.75 } });
    const freehand = createFreehandElement({
      id: "f",
      z: "a4",
      points: [0, 300, 40, 320],
      style: { opacity: 0.5 },
    });
    const svg = serializeSvg([rect, text, sticky, freehand]);
    expect(svg).toContain('<g opacity="0.5"><rect ');
    expect(svg).toContain('<g opacity="0.5"><path ');
    expect(svg).toContain('<g opacity="0.25"><g><text ');
    expect(svg).toContain('<g opacity="0.75"><g><rect ');
    expect(svg.match(/opacity="/g)?.length).toBe(4);
  });

  it("sorts elements back-to-front and applies rotation transforms", () => {
    const rotated = createShapeElement("rectangle", {
      id: "r",
      x: 0,
      y: 0,
      z: "a9",
      width: 100,
      height: 50,
      rotation: 45,
      style: { fill: "#FEE2E2", strokeStyle: "dashed" },
    });
    const svg = serializeSvg([rotated, rectA]);
    expect(svg.indexOf('id="') === -1).toBe(true); // no raw ids required
    expect(svg).toContain('transform="rotate(45 50 25)"');
    expect(svg).toContain('stroke-dasharray=');
    expect(svg.indexOf("#FEE2E2")).toBeGreaterThan(svg.indexOf("#FFFFFF"));
  });
});
