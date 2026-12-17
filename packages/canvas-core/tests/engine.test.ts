import * as Y from "yjs";
import { beforeEach, describe, expect, it } from "vitest";
import {
  changeZOrder,
  copyElements,
  createConnectorElement,
  createElement,
  createElements,
  createLocalHistory,
  createShapeElement,
  createStickyElement,
  deleteElements,
  getElementsMap,
  initDocument,
  LOCAL_ORIGIN,
  lookupFromElements,
  materializeElements,
  moveElements,
  nextTopZ,
  patchElement,
  preparePaste,
  readElement,
  replaceElements,
  resolveConnectorPoints,
  setElementStyle,
  zKeysForAppend,
} from "../src";

function boxX(element: ReturnType<typeof readElement>): number | undefined {
  return element && element.type !== "connector" ? element.x : undefined;
}

function rect(id: string, z: string, x = 0, y = 0) {
  return createShapeElement("rectangle", { id, x, y, z, width: 100, height: 60 });
}

describe("document commands", () => {
  let doc: Y.Doc;

  beforeEach(() => {
    doc = new Y.Doc();
    initDocument(doc);
  });

  it("initialises metadata once", () => {
    expect(doc.getMap("meta").get("schemaVersion")).toBe(1);
    initDocument(doc);
    expect(doc.getMap("meta").get("schemaVersion")).toBe(1);
  });

  it("creates, reads and materialises elements sorted by z", () => {
    createElement(doc, rect("b", "a2", 20, 0));
    createElement(doc, rect("a", "a1", 10, 0));
    createElement(doc, rect("c", "a3", 30, 0));
    expect(boxX(readElement(doc, "a"))).toBe(10);
    expect(materializeElements(doc).map((e) => e.id)).toEqual(["a", "b", "c"]);
    expect(nextTopZ(doc) > "a3").toBe(true);
  });

  it("validates elements on creation", () => {
    const invalid = { ...rect("x", "a0"), width: -10 };
    expect(() => createElement(doc, invalid)).toThrow();
    expect(getElementsMap(doc).size).toBe(0);
  });

  it("patches fields and merges style without clobbering other properties", () => {
    createElement(doc, createStickyElement({ id: "s", z: "a0", x: 5, y: 6, text: "hi" }));
    const updated = patchElement(doc, "s", {
      x: 50,
      style: { fill: "#DBEAFE" },
      text: "hello",
      rotation: 190,
    });
    expect(updated).toMatchObject({ x: 50, y: 6, rotation: -170, text: "hello" });
    expect(updated?.type === "sticky" && updated.style.fill).toBe("#DBEAFE");
    expect(readElement(doc, "s")?.type === "sticky" && readElement(doc, "s")?.style.stroke === "#F59E0B").toBe(true);
    expect(patchElement(doc, "missing", { x: 1 })).toBeNull();
  });

  it("rejects invalid patches and leaves the document untouched", () => {
    createElement(doc, rect("a", "a0"));
    expect(() => patchElement(doc, "a", { style: { fill: "nope" } })).toThrow();
    expect(() => patchElement(doc, "a", { width: 0 })).toThrow();
    expect(readElement(doc, "a")).toMatchObject({ width: 100 });
    expect(() => patchElement(doc, "a", { text: "not applicable" })).not.toThrow();
  });

  it("moves box elements but never connectors", () => {
    createElement(doc, rect("a", "a0"));
    createElement(
      doc,
      createConnectorElement({
        id: "c",
        z: "a1",
        start: { elementId: null, x: 0, y: 0 },
        end: { elementId: null, x: 50, y: 50 },
      }),
    );
    moveElements(doc, [
      { id: "a", x: 40, y: 80 },
      { id: "c", x: 1, y: 1 },
      { id: "missing", x: 1, y: 1 },
      { id: "a", x: Number.NaN, y: 0 },
    ]);
    expect(readElement(doc, "a")).toMatchObject({ x: 40, y: 80 });
    expect(getElementsMap(doc).get("c")?.get("x")).toBeUndefined();
  });

  it("skips corrupted records instead of throwing", () => {
    createElement(doc, rect("good", "a0"));
    const broken = new Y.Map<unknown>();
    broken.set("type", "rectangle");
    broken.set("x", "not-a-number");
    getElementsMap(doc).set("broken", broken);
    expect(materializeElements(doc).map((e) => e.id)).toEqual(["good"]);
    expect(readElement(doc, "broken")).toBeNull();
  });
});

describe("connectors and deletion", () => {
  it("tracks attached endpoints when the target moves", () => {
    const doc = new Y.Doc();
    createElement(doc, createShapeElement("rectangle", { id: "a", x: 0, y: 0, z: "a0", width: 100, height: 100 }));
    createElement(doc, createShapeElement("rectangle", { id: "b", x: 300, y: 0, z: "a1", width: 100, height: 100 }));
    const connector = createConnectorElement({
      id: "c",
      z: "a2",
      start: { elementId: "a", x: 100, y: 50 },
      end: { elementId: "b", x: 300, y: 50 },
    });
    createElement(doc, connector);

    const lookup = () => lookupFromElements(materializeElements(doc));
    let points = resolveConnectorPoints(connector, lookup());
    expect(points.start).toEqual({ x: 100, y: 50 });
    expect(points.end).toEqual({ x: 300, y: 50 });

    moveElements(doc, [{ id: "b", x: 300, y: 200 }]);
    points = resolveConnectorPoints(connector, lookup());
    expect(points.start.x).toBeGreaterThan(50);
    expect(points.start.y).toBeGreaterThan(50);
    // projection onto B's outline toward A's centre (350,250) -> (50,50)
    expect(points.end.x).toBeCloseTo(300, 5);
    expect(points.end.y).toBeCloseTo(216.6667, 3);
  });

  it("projects endpoints onto ellipse and diamond outlines", () => {
    const doc = new Y.Doc();
    createElement(doc, createShapeElement("ellipse", { id: "e", x: 0, y: 0, z: "a0", width: 200, height: 100 }));
    createElement(doc, createShapeElement("diamond", { id: "d", x: 400, y: 0, z: "a1", width: 100, height: 100 }));
    const connector = createConnectorElement({
      id: "c",
      z: "a2",
      start: { elementId: "e", x: 0, y: 0 },
      end: { elementId: "d", x: 0, y: 0 },
    });
    const lookup = lookupFromElements([
      ...materializeElements(doc),
      connector,
    ]);
    const { start, end } = resolveConnectorPoints(connector, lookup);
    // ellipse: right-most point toward the diamond (same y)
    expect(start.x).toBeCloseTo(200, 5);
    expect(start.y).toBeCloseTo(50, 5);
    // diamond: left vertex
    expect(end.x).toBeCloseTo(400, 5);
    expect(end.y).toBeCloseTo(50, 5);
  });

  it("falls back to stored coordinates when the attached element disappears", () => {
    const connector = createConnectorElement({
      id: "c",
      z: "a0",
      start: { elementId: "ghost", x: 10, y: 20 },
      end: { elementId: null, x: 100, y: 200 },
    });
    expect(resolveConnectorPoints(connector, () => null)).toEqual({
      start: { x: 10, y: 20 },
      end: { x: 100, y: 200 },
    });
  });

  it("cascade-deletes attached connectors and restores them via undo", () => {
    const doc = new Y.Doc();
    createElement(doc, rect("a", "a0"));
    createElement(doc, rect("b", "a1", 300, 0));
    createElement(doc, rect("other", "a2", 600, 0));
    createElement(doc, createConnectorElement({ id: "c1", z: "a3", start: { elementId: "a", x: 0, y: 0 }, end: { elementId: "b", x: 0, y: 0 } }));
    createElement(doc, createConnectorElement({ id: "c2", z: "a4", start: { elementId: "other", x: 0, y: 0 }, end: { elementId: null, x: 10, y: 10 } }));

    const history = createLocalHistory(doc);
    const deleted = deleteElements(doc, ["a"]);
    expect(deleted.sort()).toEqual(["a", "c1"]);
    expect(materializeElements(doc).map((e) => e.id)).toEqual(["b", "other", "c2"]);

    history.undo();
    expect(materializeElements(doc).map((e) => e.id).sort()).toEqual(["a", "b", "c1", "c2", "other"]);
    history.destroy();
  });

  it("can delete without cascading", () => {
    const doc = new Y.Doc();
    createElement(doc, rect("a", "a0"));
    createElement(doc, createConnectorElement({ id: "c", z: "a1", start: { elementId: "a", x: 0, y: 0 }, end: { elementId: null, x: 10, y: 10 } }));
    expect(deleteElements(doc, ["a"], { cascadeConnectors: false })).toEqual(["a"]);
    expect(readElement(doc, "c")).not.toBeNull();
  });
});

describe("z-order", () => {
  function setup() {
    const doc = new Y.Doc();
    createElements(doc, [rect("a", "a0"), rect("b", "a1"), rect("c", "a2"), rect("d", "a3")]);
    return doc;
  }
  const order = (doc: Y.Doc) => materializeElements(doc).map((e) => e.id);

  it("brings selection to front and back", () => {
    const doc = setup();
    expect(changeZOrder(doc, ["a"], "front")).toBe(true);
    expect(order(doc)).toEqual(["b", "c", "d", "a"]);
    expect(changeZOrder(doc, ["a"], "back")).toBe(true);
    expect(order(doc)).toEqual(["a", "b", "c", "d"]);
    expect(changeZOrder(doc, ["missing"], "front")).toBe(false);
  });

  it("moves multiple selected elements to front preserving their relative order", () => {
    const doc = setup();
    changeZOrder(doc, ["a", "c"], "front");
    expect(order(doc)).toEqual(["b", "d", "a", "c"]);
    changeZOrder(doc, ["a", "c"], "back");
    expect(order(doc)).toEqual(["a", "c", "b", "d"]);
  });

  it("moves selection forward and backward one step at a time", () => {
    const doc = setup();
    expect(changeZOrder(doc, ["a"], "forward")).toBe(true);
    expect(order(doc)).toEqual(["b", "a", "c", "d"]);
    expect(changeZOrder(doc, ["a"], "forward")).toBe(true);
    expect(order(doc)).toEqual(["b", "c", "a", "d"]);
    expect(changeZOrder(doc, ["a"], "forward")).toBe(true);
    expect(order(doc)).toEqual(["b", "c", "d", "a"]);
    expect(changeZOrder(doc, ["a"], "forward")).toBe(false);
    expect(changeZOrder(doc, ["a"], "backward")).toBe(true);
    expect(order(doc)).toEqual(["b", "c", "a", "d"]);
  });

  it("sliding a multi-selection backward skips over selected neighbours", () => {
    const doc = setup();
    changeZOrder(doc, ["b", "c"], "forward");
    expect(order(doc)).toEqual(["a", "d", "b", "c"]);
    changeZOrder(doc, ["b", "c"], "backward");
    expect(order(doc)).toEqual(["a", "b", "c", "d"]);
  });

  it("appends new elements after the current top", () => {
    const doc = setup();
    const keys = zKeysForAppend(doc, 2);
    expect(keys).toHaveLength(2);
    expect(keys[0]! > "a3").toBe(true);
    expect(keys[1]! > keys[0]!).toBe(true);
  });
});

describe("clipboard", () => {
  it("copies and pastes elements with fresh ids, offsets and rewired connectors", () => {
    const doc = new Y.Doc();
    createElement(doc, rect("a", "a0", 0, 0));
    createElement(doc, rect("b", "a1", 200, 0));
    createElement(doc, rect("ext", "a2", 500, 0));
    createElement(doc, createConnectorElement({ id: "c", z: "a3", start: { elementId: "a", x: 100, y: 30 }, end: { elementId: "ext", x: 500, y: 30 } }));
    createElement(doc, createStickyElement({ id: "s", z: "a4", x: 20, y: 20, text: "copy me" }));

    const clipboard = copyElements(materializeElements(doc), ["a", "s", "c"]);
    expect(clipboard.map((e) => e.id)).toEqual(["a", "c", "s"]);

    let counter = 0;
    const pasted = preparePaste(clipboard, {
      offset: 24,
      newId: () => `new${(counter += 1)}`,
      zKeys: zKeysForAppend(doc, clipboard.length),
    });
    createElements(doc, pasted);

    const byId = new Map(pasted.map((e) => [e.id, e]));
    expect(byId.get("new1")).toMatchObject({ type: "rectangle", x: 24, y: 24 });
    expect(byId.get("new3")).toMatchObject({ type: "sticky", x: 44, y: 44, text: "copy me" });
    const connector = byId.get("new2");
    expect(connector?.type).toBe("connector");
    if (connector?.type === "connector") {
      // endpoint to copied element is rewired to the copy
      expect(connector.start.elementId).toBe("new1");
      // endpoint to an element outside the clipboard keeps pointing at the original
      expect(connector.end.elementId).toBe("ext");
    }
    expect(materializeElements(doc)).toHaveLength(8);
  });
});

describe("replaceElements (snapshot restore)", () => {
  it("replaces the whole element set and keeps the restore undoable", () => {
    const doc = new Y.Doc();
    initDocument(doc);
    const history = createLocalHistory(doc);
    createElement(doc, rect("old", "a0", 10, 10));
    createElement(doc, createStickyElement({ id: "keep", z: "a1", x: 20, y: 20, text: "before" }));
    history.stopCapturing();

    const snapshot = [
      rect("keep", "a0", 5, 6),
      rect("restored", "a1", 40, 50),
      rect("ghost", "a2", 70, 80),
    ];
    replaceElements(doc, snapshot);

    expect(materializeElements(doc).map((element) => element.id)).toEqual([
      "keep",
      "restored",
      "ghost",
    ]);
    expect(boxX(readElement(doc, "keep"))).toBe(5);
    expect(readElement(doc, "old")).toBeNull();

    history.stopCapturing();
    expect(history.undo()).toBe(true);
    const afterUndo = materializeElements(doc);
    expect(afterUndo.map((element) => element.id).sort()).toEqual(["keep", "old"]);
    expect(boxX(readElement(doc, "keep"))).toBe(20);
  });

  it("validates elements before mutating the document", () => {
    const doc = new Y.Doc();
    initDocument(doc);
    createElement(doc, rect("a", "a0"));
    const invalid = { ...rect("bad", "a1"), width: 0 };
    expect(() => replaceElements(doc, [invalid])).toThrow();
    expect(materializeElements(doc).map((element) => element.id)).toEqual(["a"]);
  });
});

describe("setElementStyle", () => {
  it("updates only the provided style keys", () => {
    const doc = new Y.Doc();
    createElement(doc, rect("a", "a0"));
    setElementStyle(doc, "a", { stroke: "#DC2626", strokeStyle: "dashed" });
    const element = readElement(doc, "a");
    expect(element?.style.stroke).toBe("#DC2626");
    expect(element?.style.strokeStyle).toBe("dashed");
    expect(element?.style.fill).toBe("#FFFFFF");
    expect(LOCAL_ORIGIN).toBeDefined();
  });
});
