import * as Y from "yjs";
import { describe, expect, it } from "vitest";
import {
  changeZOrder,
  createConnectorElement,
  createElements,
  createLocalHistory,
  createShapeElement,
  createStickyElement,
  deleteElements,
  getElementsBounds,
  lookupFromElements,
  marqueeHits,
  materializeElements,
  moveElements,
  readElement,
  resolveConnectorPoints,
  serializeSvg,
  type CanvasElement,
} from "../src";

function buildLargeDocument(): Y.Doc {
  const elements: CanvasElement[] = [];
  const shapeCount = 360;
  const stickyCount = 60;
  const connectorCount = 80;
  for (let i = 0; i < shapeCount; i += 1) {
    elements.push(
      createShapeElement(i % 3 === 0 ? "rectangle" : i % 3 === 1 ? "ellipse" : "diamond", {
        id: `s${i}`,
        x: (i % 24) * 200,
        y: Math.floor(i / 24) * 160,
        z: `a${String(i).padStart(4, "0")}`,
        width: 140,
        height: 90,
      }),
    );
  }
  for (let i = 0; i < stickyCount; i += 1) {
    elements.push(
      createStickyElement({
        id: `n${i}`,
        x: 5200 + (i % 10) * 200,
        y: Math.floor(i / 10) * 200,
        z: `a${String(shapeCount + i).padStart(4, "0")}`,
        text: `Note ${i}`,
      }),
    );
  }
  for (let i = 0; i < connectorCount; i += 1) {
    elements.push(
      createConnectorElement({
        id: `c${i}`,
        z: `a${String(shapeCount + stickyCount + i).padStart(4, "0")}`,
        start: { elementId: `s${i}`, x: 0, y: 0 },
        end: { elementId: `s${(i * 5 + 1) % shapeCount}`, x: 0, y: 0 },
      }),
    );
  }
  const doc = new Y.Doc();
  createElements(doc, elements);
  return doc;
}

describe("document with several hundred objects", () => {
  it("materialises, bounds, hit-tests and edits 500 elements correctly", () => {
    const doc = buildLargeDocument();
    const elements = materializeElements(doc);
    expect(elements).toHaveLength(500);
    // sorted front-to-back by z key
    expect(elements[0]?.id).toBe("s0");
    expect(elements[elements.length - 1]?.id).toBe("c79");

    const lookup = lookupFromElements(elements);
    const bounds = getElementsBounds(elements, lookup);
    expect(bounds).not.toBeNull();
    expect(bounds?.x).toBeLessThanOrEqual(0);
    expect(bounds?.width).toBeGreaterThan(6000);

    const hits = marqueeHits(elements, { x: -20, y: -20, width: 480, height: 190 }, lookup);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits).toContain("s0");
    // far-away sticky notes are never selected by a marquee in the shape area
    expect(hits.every((id) => !id.startsWith("n"))).toBe(true);

    // connector endpoints resolve against live elements
    const connector = elements.find((element) => element.id === "c0");
    expect(connector?.type).toBe("connector");
    if (connector?.type === "connector") {
      const points = resolveConnectorPoints(connector, lookup);
      expect(Number.isFinite(points.start.x)).toBe(true);
      expect(Number.isFinite(points.end.y)).toBe(true);
    }

    // moving, restyling and z-ordering stay consistent at scale
    moveElements(doc, [{ id: "s5", x: 1234, y: 5678 }]);
    expect(readElement(doc, "s5")).toMatchObject({ x: 1234, y: 5678 });
    expect(changeZOrder(doc, ["s10"], "front")).toBe(true);
    const afterOrder = materializeElements(doc);
    expect(afterOrder[afterOrder.length - 1]?.id).toBe("s10");
    expect(afterOrder).toHaveLength(500);

    // deleting shapes cascades to their attached connectors
    const deleted = deleteElements(doc, ["s0", "s1", "s2", "s3", "s4"]);
    expect(deleted).toEqual(expect.arrayContaining(["s0", "c0", "c72"]));
    const remaining = materializeElements(doc);
    expect(remaining.length).toBe(500 - deleted.length);

    // SVG export handles the full document
    const svg = serializeSvg(remaining);
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg.length).toBeGreaterThan(10_000);
  });

  it("syncs 500 elements to a second replica and undoes only local changes", () => {
    const docA = buildLargeDocument();
    const docB = new Y.Doc();
    Y.applyUpdate(docB, Y.encodeStateAsUpdate(docA));
    expect(materializeElements(docB)).toHaveLength(500);

    const historyB = createLocalHistory(docB);
    const origin = "remote";
    moveElements(docB, [{ id: "s10", x: 777, y: 888 }]);
    historyB.stopCapturing();
    historyB.undo();
    Y.applyUpdate(docA, Y.encodeStateAsUpdate(docB, Y.encodeStateVector(docA)), origin);
    Y.applyUpdate(docB, Y.encodeStateAsUpdate(docA, Y.encodeStateVector(docB)), origin);
    expect(readElement(docA, "s10")).toMatchObject({ x: 200 * (10 % 24), y: 0 });
    expect(materializeElements(docA)).toHaveLength(500);
    historyB.destroy();
  });
});
