import { describe, expect, it } from "vitest";
import {
  buildSpatialIndex,
  createConnectorElement,
  createShapeElement,
  hitTestAtPoint,
  lookupFromElements,
  marqueeHits,
  SpatialIndex,
} from "../src";

function rect(x: number, y: number, width = 100, height = 80) {
  return { x, y, width, height };
}

describe("SpatialIndex R-tree", () => {
  it("inserts, queries, updates and removes rectangles", () => {
    const index = new SpatialIndex();
    index.insert("a", rect(0, 0));
    index.insert("b", rect(200, 0));
    index.insert("c", rect(400, 0));
    expect(index.size).toBe(3);
    expect(index.search(rect(-10, -10, 150, 150))).toEqual(["a"]);
    expect(index.search(rect(150, -10, 300, 150)).sort()).toEqual(["b", "c"]);
    expect(index.queryPoint({ x: 50, y: 40 })).toEqual(["a"]);
    expect(index.queryPoint({ x: 150, y: 40 })).toEqual([]);

    index.update("b", rect(200, 300));
    expect(index.search(rect(150, -10, 300, 150))).toEqual(["c"]);
    expect(index.search(rect(150, 250, 300, 150))).toEqual(["b"]);

    expect(index.remove("a")).toBe(true);
    expect(index.remove("a")).toBe(false);
    expect(index.size).toBe(2);
    expect(index.search(rect(-10, -10, 150, 150))).toEqual([]);
    index.clear();
    expect(index.size).toBe(0);
    expect(index.search(rect(-1000, -1000, 5000, 5000))).toEqual([]);
  });

  it("handles many entries, splits and deletions without losing items", () => {
    const index = new SpatialIndex();
    const count = 500;
    for (let i = 0; i < count; i += 1) {
      index.insert(`e${i}`, rect((i % 25) * 120, Math.floor(i / 25) * 100, 80, 60));
    }
    expect(index.size).toBe(count);
    const row = index.search({ x: 0, y: -10, width: 3000, height: 80 });
    expect(row).toHaveLength(25);

    for (let i = 0; i < count; i += 2) index.remove(`e${i}`);
    expect(index.size).toBe(count / 2);
    expect(index.search({ x: 0, y: -10, width: 3000, height: 80 }).sort()).toEqual(
      Array.from({ length: 12 }, (_, i) => `e${i * 2 + 1}`).sort(),
    );
  });

  it("bulk-builds from bounds", () => {
    const index = buildSpatialIndex([
      { id: "x", rect: rect(0, 0) },
      { id: "y", rect: rect(500, 500) },
    ]);
    expect(index.search(rect(450, 450, 200, 200))).toEqual(["y"]);
  });
});

describe("spatial selection and hit testing", () => {
  it("uses an optional spatial index for marquee selection", () => {
    const elements = [
      createShapeElement("rectangle", { id: "a", x: 0, y: 0, z: "a1" }),
      createShapeElement("rectangle", { id: "b", x: 400, y: 0, z: "a2" }),
      createShapeElement("rectangle", { id: "c", x: 900, y: 0, z: "a3" }),
    ];
    const lookup = lookupFromElements(elements);
    const index = buildSpatialIndex(
      elements.map((element) => ({
        id: element.id,
        rect: {
          x: element.x,
          y: element.y,
          width: element.width ?? 100,
          height: element.height ?? 100,
        },
      })),
    );
    const marquee = rect(-10, -10, 300, 400);
    expect(marqueeHits(elements, marquee, lookup).sort()).toEqual(["a"]);
    expect(marqueeHits(elements, marquee, lookup, index).sort()).toEqual(["a"]);
  });

  it("hit-tests points through the index with shape precision and z-order", () => {
    const bottom = createShapeElement("rectangle", {
      id: "bottom",
      x: 0,
      y: 0,
      z: "a1",
      width: 200,
      height: 200,
    });
    const topEllipse = createShapeElement("ellipse", {
      id: "top",
      x: 100,
      y: 100,
      z: "a2",
      width: 200,
      height: 200,
    });
    const diamond = createShapeElement("diamond", {
      id: "diamond",
      x: 500,
      y: 0,
      z: "a3",
      width: 100,
      height: 100,
    });
    const connector = createConnectorElement({
      id: "conn",
      z: "a4",
      start: { elementId: null, x: 300, y: 300 },
      end: { elementId: null, x: 500, y: 300 },
    });
    const elements = [bottom, topEllipse, diamond, connector];
    const lookup = lookupFromElements(elements);
    const index = buildSpatialIndex(
      elements.map((element) => ({
        id: element.id,
        rect:
          element.type === "connector"
            ? { x: 298, y: 298, width: 204, height: 4 }
            : { x: element.x, y: element.y, width: element.width, height: element.height },
      })),
    );

    // Overlapping shapes return the topmost first.
    expect(hitTestAtPoint(lookup, index, { x: 150, y: 150 }).map((e) => e.id)).toEqual([
      "top",
      "bottom",
    ]);
    // A corner inside the ellipse's bounding box is outside the ellipse itself.
    expect(hitTestAtPoint(lookup, index, { x: 105, y: 105 }).map((e) => e.id)).toEqual([
      "bottom",
    ]);
    // Diamond corners are not hit; its centre is.
    expect(hitTestAtPoint(lookup, index, { x: 505, y: 5 })).toEqual([]);
    expect(hitTestAtPoint(lookup, index, { x: 550, y: 50 }).map((e) => e.id)).toEqual([
      "diamond",
    ]);
    expect(
      hitTestAtPoint(lookup, index, { x: 400, y: 300 }, {
        filter: (element) => element.type !== "connector",
      }),
    ).toEqual([]);
  });

  it("skips locked and hidden elements during point hit testing", () => {
    const locked = {
      ...createShapeElement("rectangle", { id: "locked", x: 0, y: 0, z: "a1" }),
      locked: true,
    };
    const hidden = {
      ...createShapeElement("rectangle", { id: "hidden", x: 0, y: 0, z: "a2" }),
      hidden: true,
    };
    const visible = createShapeElement("rectangle", { id: "visible", x: 0, y: 0, z: "a3" });
    const elements = [locked, hidden, visible];
    const lookup = lookupFromElements(elements);
    const index = new SpatialIndex();
    for (const element of elements) {
      index.insert(element.id, { x: 0, y: 0, width: 180, height: 110 });
    }
    expect(hitTestAtPoint(lookup, index, { x: 50, y: 50 }).map((e) => e.id)).toEqual([
      "visible",
    ]);
    expect(
      hitTestAtPoint(lookup, index, { x: 50, y: 50 }, { includeLocked: true }).map((e) => e.id),
    ).toEqual(["visible", "locked"]);
  });
});
