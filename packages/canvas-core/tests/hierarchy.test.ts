import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import {
  assignElementsToFrame,
  createElements,
  createFrameElement,
  createShapeElement,
  expandGroupSelection,
  expandSelectionForMovement,
  frameContents,
  groupElements,
  materializeElements,
  preparePaste,
  readElement,
  serializeSvg,
  syncFrameMembership,
  ungroupElements,
} from "../src";

function rect(id: string, x: number, y: number, z: string) {
  return createShapeElement("rectangle", { id, x, y, z, width: 100, height: 60 });
}

function frame(id: string, x: number, y: number, w: number, h: number, z: string, name: string) {
  return createFrameElement({ id, x, y, z, width: w, height: h, name });
}

describe("groups", () => {
  it("assigns a shared group id and expands selection to all members", () => {
    const doc = new Y.Doc();
    createElements(doc, [rect("a", 0, 0, "a1"), rect("b", 200, 0, "a2"), rect("c", 400, 0, "a3")]);
    const result = groupElements(doc, ["a", "b"], "grp1");
    expect(result).toEqual({ groupId: "grp1", elementIds: ["a", "b"] });
    const elements = materializeElements(doc);
    expect(elements.find((element) => element.id === "a")?.groupId).toBe("grp1");
    expect(elements.find((element) => element.id === "c")?.groupId).toBeUndefined();
    expect([...expandGroupSelection(elements, ["a"])].sort()).toEqual(["a", "b"]);
  });

  it("ungroups every member of each touched group", () => {
    const doc = new Y.Doc();
    createElements(doc, [
      rect("a", 0, 0, "a1"),
      rect("b", 200, 0, "a2"),
      rect("c", 400, 0, "a3"),
      rect("d", 600, 0, "a4"),
    ]);
    groupElements(doc, ["a", "b"], "grp1");
    groupElements(doc, ["c", "d"], "grp2");
    expect(ungroupElements(doc, ["a"])).toBe(true);
    const elements = materializeElements(doc);
    expect(elements.find((element) => element.id === "a")?.groupId).toBeUndefined();
    expect(elements.find((element) => element.id === "b")?.groupId).toBeUndefined();
    expect(elements.find((element) => element.id === "c")?.groupId).toBe("grp2");
  });

  it("remaps group ids and drops missing frame parents when pasting", () => {
    const doc = new Y.Doc();
    createElements(doc, [rect("a", 0, 0, "a1"), rect("b", 200, 0, "a2")]);
    groupElements(doc, ["a", "b"], "grp1");
    const copied = materializeElements(doc);
    let counter = 0;
    const pasted = preparePaste(copied, {
      offset: 20,
      newId: () => `new${(counter += 1)}`,
      zKeys: ["b1", "b2"],
    });
    expect(pasted[0]?.groupId).toBe(pasted[1]?.groupId);
    expect(pasted[0]?.groupId).not.toBe("grp1");
    const first = pasted[0];
    expect(first && first.type !== "connector" ? first.x : null).toBe(20);
  });
});

describe("frames", () => {
  it("collects elements inside a frame and syncs membership after moves", () => {
    const doc = new Y.Doc();
    createElements(doc, [
      frame("f1", 0, 0, 400, 300, "a0", "Intro"),
      rect("inside", 50, 50, "a1"),
      rect("outside", 500, 50, "a2"),
      rect("border", 300, 240, "a3"),
    ]);
    expect(syncFrameMembership(doc, ["inside", "outside", "border"])).toBe(true);
    let elements = materializeElements(doc);
    expect(elements.find((element) => element.id === "inside")?.frameId).toBe("f1");
    expect(elements.find((element) => element.id === "border")?.frameId).toBe("f1");
    expect(elements.find((element) => element.id === "outside")?.frameId).toBeUndefined();
    expect(frameContents(elements, "f1").map((element) => element.id).sort()).toEqual([
      "border",
      "inside",
    ]);

    // Move "inside" out of the frame and resync.
    const ymap = doc.getMap<Y.Map<unknown>>("elements").get("inside");
    ymap?.set("x", 600);
    syncFrameMembership(doc, ["inside"]);
    elements = materializeElements(doc);
    expect(elements.find((element) => element.id === "inside")?.frameId).toBeUndefined();
  });

  it("moves frame contents and grouped members together", () => {
    const doc = new Y.Doc();
    createElements(doc, [
      frame("f1", 0, 0, 500, 400, "a0", "Frame 1"),
      rect("inside", 50, 50, "a1"),
      rect("outside", 700, 50, "a2"),
      rect("mate", 900, 50, "a3"),
    ]);
    assignElementsToFrame(doc, "f1", ["inside"]);
    groupElements(doc, ["outside", "mate"], "g1");
    const elements = materializeElements(doc);
    expect([...expandSelectionForMovement(elements, ["f1"])].sort()).toEqual(["f1", "inside"]);
    expect([...expandSelectionForMovement(elements, ["outside"])].sort()).toEqual([
      "mate",
      "outside",
    ]);
  });

  it("validates frame elements and exports them behind their contents", () => {
    const doc = new Y.Doc();
    const f = frame("f1", 10, 20, 500, 300, "z9", "Slide 1");
    const shape = rect("r1", 50, 50, "a1");
    createElements(doc, [f, shape]);
    expect(readElement(doc, "f1")).toMatchObject({ type: "frame", name: "Slide 1" });
    const svg = serializeSvg([shape, f]);
    expect(svg.indexOf('rx="8"')).toBeLessThan(svg.indexOf('x="50" y="50" width="100" height="60"'));
    expect(svg).toContain("Slide 1");
  });
});
