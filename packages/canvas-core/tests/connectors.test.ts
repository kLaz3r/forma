import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import {
  buildConnectorMarkerShapes,
  createConnectorElement,
  createElement,
  createElements,
  createShapeElement,
  getConnectorMarker,
  lookupFromElements,
  patchElement,
  polylineMidpoint,
  readElement,
  resolveConnectorPoints,
  sampleConnectorRoute,
  serializeSvg,
  trimConnectorRoute,
} from "../src";

describe("connector routing and labels", () => {
  it("samples straight, elbow and curved routes", () => {
    const start = { x: 0, y: 0 };
    const end = { x: 100, y: 80 };
    expect(sampleConnectorRoute(start, end, "straight")).toEqual([start, end]);
    const elbow = sampleConnectorRoute(start, end, "elbow");
    expect(elbow).toHaveLength(4);
    expect(elbow[1]).toEqual({ x: 50, y: 0 });
    expect(elbow[2]).toEqual({ x: 50, y: 80 });
    const curved = sampleConnectorRoute(start, end, "curved");
    expect(curved.length).toBeGreaterThan(10);
    expect(curved[0]).toEqual(start);
    expect(curved[curved.length - 1]).toEqual(end);
  });

  it("finds the midpoint of multi-segment routes", () => {
    const mid = polylineMidpoint([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
    ]);
    expect(mid.x).toBeCloseTo(10);
    expect(mid.y).toBeCloseTo(0);
  });

  it("patches routing and label onto an existing connector", () => {
    const doc = new Y.Doc();
    createElement(
      doc,
      createConnectorElement({
        id: "c1",
        z: "a1",
        start: { elementId: null, x: 0, y: 0 },
        end: { elementId: null, x: 100, y: 0 },
      }),
    );
    expect(readElement(doc, "c1")).toMatchObject({ routing: "straight" });
    patchElement(doc, "c1", { routing: "elbow", label: "flows to" });
    expect(readElement(doc, "c1")).toMatchObject({
      routing: "elbow",
      label: "flows to",
    });
    const svg = serializeSvg([readElement(doc, "c1")!]);
    expect(svg).toContain("<polyline ");
    expect(svg).toContain("flows to");
  });

  it("keeps default straight connectors as SVG lines", () => {
    const connector = createConnectorElement({
      id: "c2",
      z: "a1",
      start: { elementId: null, x: 0, y: 0 },
      end: { elementId: null, x: 100, y: 0 },
    });
    expect(serializeSvg([connector])).toContain("<line ");
  });

  it("resolves legacy arrow booleans and explicit start/end markers", () => {
    const connector = createConnectorElement({
      id: "c3",
      z: "a1",
      start: { elementId: null, x: 0, y: 0 },
      end: { elementId: null, x: 100, y: 0 },
      startMarker: "circle",
      endMarker: "diamond",
    });
    expect(getConnectorMarker(connector, "start")).toBe("circle");
    expect(getConnectorMarker(connector, "end")).toBe("diamond");
    expect(connector.startArrow).toBe(true);
    expect(connector.endArrow).toBe(true);

    const legacy = createConnectorElement({
      id: "c4",
      z: "a1",
      start: { elementId: null, x: 0, y: 0 },
      end: { elementId: null, x: 100, y: 0 },
      endArrow: false,
    });
    expect(getConnectorMarker(legacy, "start")).toBe("none");
    expect(getConnectorMarker(legacy, "end")).toBe("none");
  });

  it("builds marker shapes for every marker kind and trims the route", () => {
    const route = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ];
    const shapes = buildConnectorMarkerShapes(
      route,
      "bar",
      "circle",
      2,
    );
    expect(shapes.map((shape) => [shape.marker, shape.kind])).toEqual([
      ["bar", "line"],
      ["circle", "circle"],
    ]);
    const arrows = buildConnectorMarkerShapes(route, "arrow", "triangle", 2);
    expect(arrows.map((shape) => shape.kind)).toEqual(["polygon", "polygon"]);
    expect(arrows[0]?.filled).toBe(true);
    expect(arrows[1]?.filled).toBe(false);
    const trimmed = trimConnectorRoute(route, "arrow", "diamond", 2);
    expect(trimmed[0]?.x).toBeGreaterThan(0);
    expect(trimmed[trimmed.length - 1]?.x).toBeLessThan(100);

    const connector = createConnectorElement({
      id: "c5",
      z: "a1",
      start: { elementId: null, x: 0, y: 0 },
      end: { elementId: null, x: 100, y: 0 },
      startMarker: "circle",
      endMarker: "triangle",
      routing: "elbow",
    });
    const svg = serializeSvg([connector]);
    expect(svg).toContain("<circle ");
    expect(svg).toContain("<polygon ");
    expect(svg).toContain('fill="none"');
  });

  it("uses facing side anchors automatically for elbow connectors", () => {
    const a = createShapeElement("rectangle", { id: "a", x: 0, y: 0, z: "a1", width: 100, height: 100 });
    const b = createShapeElement("rectangle", { id: "b", x: 300, y: 200, z: "a2", width: 100, height: 100 });
    const connector = createConnectorElement({
      id: "c6",
      z: "a3",
      start: { elementId: "a", x: 0, y: 0 },
      end: { elementId: "b", x: 0, y: 0 },
      routing: "elbow",
    });
    const lookup = lookupFromElements([a, b, connector]);
    expect(resolveConnectorPoints(connector, lookup)).toEqual({
      start: { x: 100, y: 50 },
      end: { x: 300, y: 250 },
    });
  });

  it("respects explicit endpoint anchors", () => {
    const doc = new Y.Doc();
    const a = createShapeElement("rectangle", { id: "a", x: 0, y: 0, z: "a1", width: 100, height: 100 });
    const b = createShapeElement("rectangle", { id: "b", x: 300, y: 0, z: "a2", width: 100, height: 100 });
    createElements(doc, [a, b]);
    const connector = createConnectorElement({
      id: "c7",
      z: "a3",
      start: { elementId: "a", x: 0, y: 0, anchor: "top" },
      end: { elementId: "b", x: 0, y: 0, anchor: "bottom" },
      routing: "elbow",
    });
    createElement(doc, connector);
    const lookup = lookupFromElements([a, b, connector]);
    expect(resolveConnectorPoints(connector, lookup)).toEqual({
      start: { x: 50, y: 0 },
      end: { x: 350, y: 100 },
    });
  });
});
