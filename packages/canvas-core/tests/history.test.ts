import * as Y from "yjs";
import { describe, expect, it } from "vitest";
import {
  createElement,
  createLocalHistory,
  createShapeElement,
  createStickyElement,
  deleteElements,
  materializeElements,
  moveElements,
  readElement,
  setElementStyle,
} from "../src";

const REMOTE_ORIGIN = "remote-test-origin";

/** Exchanges state between two documents as if synced through the server. */
function sync(a: Y.Doc, b: Y.Doc) {
  Y.applyUpdate(b, Y.encodeStateAsUpdate(a, Y.encodeStateVector(b)), REMOTE_ORIGIN);
  Y.applyUpdate(a, Y.encodeStateAsUpdate(b, Y.encodeStateVector(a)), REMOTE_ORIGIN);
}

function boxX(element: ReturnType<typeof readElement>): number | undefined {
  return element && element.type !== "connector" ? element.x : undefined;
}

function rect(id: string, z: string, x = 0, y = 0) {
  return createShapeElement("rectangle", { id, x, y, z, width: 100, height: 60 });
}

describe("local undo/redo", () => {
  it("undoes and redoes creation, patching, moving and deletion", () => {
    const doc = new Y.Doc();
    const history = createLocalHistory(doc);

    createElement(doc, rect("a", "a0", 0, 0));
    expect(materializeElements(doc)).toHaveLength(1);
    history.undo();
    expect(materializeElements(doc)).toHaveLength(0);
    history.redo();
    expect(materializeElements(doc)).toHaveLength(1);

    setElementStyle(doc, "a", { fill: "#FEE2E2" });
    expect(readElement(doc, "a")?.style.fill).toBe("#FEE2E2");
    history.undo();
    expect(readElement(doc, "a")?.style.fill).toBe("#FFFFFF");
    history.redo();
    expect(readElement(doc, "a")?.style.fill).toBe("#FEE2E2");

    moveElements(doc, [{ id: "a", x: 200, y: 120 }]);
    expect(readElement(doc, "a")).toMatchObject({ x: 200, y: 120 });
    history.undo();
    expect(readElement(doc, "a")).toMatchObject({ x: 0, y: 0 });
    history.redo();
    expect(readElement(doc, "a")).toMatchObject({ x: 200, y: 120 });

    deleteElements(doc, ["a"]);
    expect(materializeElements(doc)).toHaveLength(0);
    history.undo();
    expect(readElement(doc, "a")).toMatchObject({ x: 200, y: 120 });

    history.destroy();
  });

  it("groups consecutive moves into a single gesture step after stopCapturing", () => {
    const doc = new Y.Doc();
    const history = createLocalHistory(doc, { captureTimeout: 5000 });
    createElement(doc, rect("a", "a0", 0, 0));
    history.stopCapturing();

    // emulate a drag: several throttled commits in one gesture
    moveElements(doc, [{ id: "a", x: 10, y: 0 }]);
    moveElements(doc, [{ id: "a", x: 20, y: 0 }]);
    moveElements(doc, [{ id: "a", x: 30, y: 0 }]);
    history.stopCapturing();
    moveElements(doc, [{ id: "a", x: 300, y: 0 }]);
    history.stopCapturing();

    history.undo();
    expect(boxX(readElement(doc, "a"))).toBe(30);
    history.undo();
    expect(boxX(readElement(doc, "a"))).toBe(0);
    history.destroy();
  });

  it("never reverts a collaborator's concurrent changes", () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();
    const historyA = createLocalHistory(docA);

    // A creates the element, B receives it
    createElement(docA, rect("a", "a0", 0, 0));
    sync(docA, docB);
    historyA.stopCapturing();

    // A moves it; B restyles it, both before syncing
    moveElements(docA, [{ id: "a", x: 500, y: 250 }]);
    setElementStyle(docB, "a", { fill: "#DCFCE7", strokeStyle: "dashed" });
    sync(docA, docB);

    // Both changes survive the merge (different fields on the same element)
    expect(readElement(docA, "a")).toMatchObject({ x: 500, y: 250 });
    expect(readElement(docA, "a")?.style).toMatchObject({ fill: "#DCFCE7", strokeStyle: "dashed" });
    expect(readElement(docB, "a")).toMatchObject({ x: 500, y: 250 });

    // A undoes only its own move — B's style change stays
    historyA.undo();
    sync(docA, docB);
    expect(readElement(docA, "a")).toMatchObject({ x: 0, y: 0 });
    expect(readElement(docA, "a")?.style).toMatchObject({ fill: "#DCFCE7", strokeStyle: "dashed" });
    expect(readElement(docB, "a")).toMatchObject({ x: 0, y: 0, style: expect.objectContaining({ fill: "#DCFCE7" }) });

    // Redo re-applies only A's move
    historyA.redo();
    sync(docA, docB);
    expect(readElement(docB, "a")).toMatchObject({ x: 500, y: 250 });
    expect(readElement(docB, "a")?.style.fill).toBe("#DCFCE7");
    historyA.destroy();
  });

  it("does not track remote changes in the local undo stack", () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();
    const historyA = createLocalHistory(docA);

    // Only B makes changes, synced to A as remote updates
    createElement(docB, rect("b", "a0", 0, 0));
    sync(docA, docB);
    createElement(docB, createStickyElement({ id: "s", z: "a1", x: 50, y: 50, text: "remote" }));
    sync(docA, docB);
    moveElements(docB, [{ id: "b", x: 999, y: 999 }]);
    sync(docA, docB);

    expect(historyA.canUndo()).toBe(false);
    historyA.undo(); // no-op
    expect(materializeElements(docA).map((e) => e.id)).toEqual(["b", "s"]);
    expect(readElement(docA, "b")).toMatchObject({ x: 999, y: 999 });
    historyA.destroy();
  });

  it("keeps an upstream change made after a local edit when undoing", () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();
    const historyA = createLocalHistory(docA);

    createElement(docA, rect("a", "a0", 0, 0));
    sync(docA, docB);
    historyA.stopCapturing();

    // A moves x, then B later moves x again (sequential, after syncing)
    moveElements(docA, [{ id: "a", x: 100, y: 0 }]);
    sync(docA, docB);
    moveElements(docB, [{ id: "a", x: 400, y: 0 }]);
    sync(docA, docB);
    expect(boxX(readElement(docA, "a"))).toBe(400);

    // Undoing A's older move must not clobber B's later value of x
    historyA.undo();
    expect(boxX(readElement(docA, "a"))).toBe(400);
    historyA.destroy();
  });
});
