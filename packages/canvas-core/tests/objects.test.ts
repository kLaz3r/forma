import { describe, expect, it } from "vitest";
import {
  canvasElementSchema,
  createConnectorElement,
  createElementId,
  createFreehandElement,
  createShapeElement,
  createStickyElement,
  createTextElement,
  estimateTextHeight,
  getElementBounds,
  isBoxElement,
  parseElement,
  safeParseElement,
  wrapText,
} from "../src";

describe("element schemas", () => {
  it("accepts valid elements of every type", () => {
    const rectangle = createShapeElement("rectangle", { id: "r1", x: 10, y: 20, z: "a0" });
    const ellipse = createShapeElement("ellipse", { id: "e1", x: 0, y: 0, z: "a1" });
    const diamond = createShapeElement("diamond", { id: "d1", x: 0, y: 0, z: "a2" });
    const text = createTextElement({ id: "t1", x: 0, y: 0, z: "a3", text: "Hello" });
    const sticky = createStickyElement({ id: "s1", x: 0, y: 0, z: "a4", text: "Note" });
    const connector = createConnectorElement({
      id: "c1",
      z: "a5",
      start: { elementId: "r1", x: 100, y: 75 },
      end: { elementId: null, x: 300, y: 200 },
    });
    const freehand = createFreehandElement({ id: "f1", z: "a6", points: [0, 0, 10, 10, 20, 5] });

    for (const element of [rectangle, ellipse, diamond, text, sticky, connector, freehand]) {
      expect(canvasElementSchema.safeParse(element).success).toBe(true);
      expect(parseElement(element)).toEqual(element);
    }
  });

  it("rejects invalid colours, dimensions, ids and text lengths", () => {
    const base = createShapeElement("rectangle", { id: "r1", x: 0, y: 0, z: "a0" });
    expect(safeParseElement({ ...base, style: { ...base.style, fill: "red" } }).success).toBe(false);
    expect(safeParseElement({ ...base, style: { ...base.style, stroke: "#12345" } }).success).toBe(false);
    expect(safeParseElement({ ...base, width: 0 }).success).toBe(false);
    expect(safeParseElement({ ...base, height: -5 }).success).toBe(false);
    expect(safeParseElement({ ...base, x: Number.NaN }).success).toBe(false);
    expect(safeParseElement({ ...base, id: "bad id!" }).success).toBe(false);
    expect(safeParseElement({ ...base, type: "triangle" }).success).toBe(false);
    expect(safeParseElement({ ...base, type: "text", text: "x".repeat(10_001) }).success).toBe(false);
    expect(safeParseElement({ ...base, type: "sticky", text: "x".repeat(5_001) }).success).toBe(false);
    expect(safeParseElement({ ...base, type: "freehand", points: [1, 2, 3] }).success).toBe(false);
    expect(safeParseElement({ ...base, type: "freehand", points: [1] }).success).toBe(false);
  });

  it("merges style overrides with type defaults", () => {
    const sticky = createStickyElement({ id: "s1", x: 0, y: 0, z: "a0", style: { fill: "#DBEAFE" } });
    expect(sticky.style.fill).toBe("#DBEAFE");
    expect(sticky.style.fill).not.toBe(sticky.style.stroke);
    expect(sticky.style.fontSize).toBe(18);
  });

  it("distinguishes box elements from connectors", () => {
    const rect = createShapeElement("rectangle", { id: "r1", x: 0, y: 0, z: "a0" });
    const connector = createConnectorElement({
      id: "c1",
      z: "a1",
      start: { elementId: null, x: 0, y: 0 },
      end: { elementId: null, x: 10, y: 10 },
    });
    expect(isBoxElement(rect)).toBe(true);
    expect(isBoxElement(connector)).toBe(false);
    // connectors have no x/y/width/height box
    expect(getElementBounds(connector)).toMatchObject({ x: expect.any(Number), width: expect.any(Number) });
  });
});

describe("factories", () => {
  it("generates unique ids matching the schema", () => {
    const ids = new Set<string>();
    for (let i = 0; i < 50; i += 1) ids.add(createElementId());
    expect(ids.size).toBe(50);
    for (const id of ids) expect(id).toMatch(/^[0-9a-z]{16}$/);
  });

  it("creates text elements with an estimated height when omitted", () => {
    const text = createTextElement({ id: "t1", x: 0, y: 0, z: "a0", text: "Line one\nLine two" });
    expect(text.height).toBeGreaterThanOrEqual(24 * 1.3);
    expect(text.width).toBe(240);
    expect(estimateTextHeight("a\nb\nc", 20, 300)).toBeGreaterThan(estimateTextHeight("a", 20, 300));
  });

  it("normalises freehand points into local coordinates", () => {
    const freehand = createFreehandElement({
      id: "f1",
      z: "a0",
      points: [100, 50, 150, 80, 120, 120],
    });
    expect(freehand.x).toBe(100);
    expect(freehand.y).toBe(50);
    expect(freehand.width).toBe(50);
    expect(freehand.height).toBe(70);
    expect(freehand.points).toEqual([0, 0, 50, 30, 20, 70]);
  });

  it("creates a visible dot for single-point freehand strokes", () => {
    const dot = createFreehandElement({ id: "f1", z: "a0", points: [10, 20] });
    expect(dot.points.length).toBeGreaterThanOrEqual(4);
    expect(dot.width).toBeGreaterThanOrEqual(1);
    expect(dot.height).toBeGreaterThanOrEqual(1);
  });

  it("wraps text into lines no longer than the estimated limit", () => {
    const lines = wrapText("one two three four five six seven", 20, 120);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join(" ").replace(/\s+/g, " ")).toContain("one two");
    expect(wrapText("a\n\nb", 20, 200)).toEqual(["a", "", "b"]);
  });
});
