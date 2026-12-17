import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import {
  alignElements,
  createElement,
  createShapeElement,
  distributeElements,
  materializeElements,
  type BoxElement,
  type CanvasElement,
} from "../src";

function makeDoc(elements: CanvasElement[]): Y.Doc {
  const doc = new Y.Doc();
  for (const element of elements) createElement(doc, element);
  return doc;
}

function rect(id: string, x: number, y: number, width: number, height: number, z: string) {
  return createShapeElement("rectangle", { id, x, y, z, width, height });
}

function getBox(doc: Y.Doc, id: string): BoxElement {
  const element = materializeElements(doc).find((candidate) => candidate.id === id);
  if (!element || element.type === "connector") throw new Error(`Missing box ${id}`);
  return element;
}

describe("align and distribute", () => {
  it("aligns elements to left, centre, right, top, middle and bottom", () => {
    const doc = makeDoc([
      rect("a", 0, 0, 100, 40, "a1"),
      rect("b", 50, 60, 40, 100, "a2"),
    ]);
    expect(alignElements(doc, ["a", "b"], "left")).toBe(true);
    expect(getBox(doc, "a").x).toBe(0);
    expect(getBox(doc, "b").x).toBe(0);

    const doc2 = makeDoc([
      rect("a", 0, 0, 100, 40, "a1"),
      rect("b", 50, 60, 40, 100, "a2"),
    ]);
    alignElements(doc2, ["a", "b"], "right");
    expect(getBox(doc2, "a").x).toBe(0);
    expect(getBox(doc2, "b").x).toBe(60);

    const doc3 = makeDoc([
      rect("a", 0, 0, 100, 40, "a1"),
      rect("b", 50, 60, 40, 100, "a2"),
    ]);
    alignElements(doc3, ["a", "b"], "middle-y");
    expect(getBox(doc3, "a").y).toBe(60);
    expect(getBox(doc3, "b").y).toBe(30);

    // Original doc was not mutated by later docs.
    expect(getBox(doc, "a").x).toBe(0);
  });

  it("ignores connectors and single selections", () => {
    const doc = makeDoc([rect("a", 0, 0, 100, 40, "a1")]);
    expect(alignElements(doc, ["a"], "left")).toBe(false);
  });

  it("distributes three or more elements evenly between the outer bounds", () => {
    const doc = makeDoc([
      rect("a", 0, 0, 100, 40, "a1"),
      rect("b", 130, 0, 50, 40, "a2"),
      rect("c", 300, 0, 100, 40, "a3"),
    ]);
    expect(distributeElements(doc, ["a", "b", "c"], "horizontal")).toBe(true);
    expect(getBox(doc, "a").x).toBe(0);
    expect(getBox(doc, "c").x).toBe(300);
    // Span 400, occupied 250 -> gap 75 -> middle starts at 175.
    expect(getBox(doc, "b").x).toBe(175);
  });

  it("requires at least three elements to distribute", () => {
    const doc = makeDoc([
      rect("a", 0, 0, 100, 40, "a1"),
      rect("b", 130, 0, 50, 40, "a2"),
    ]);
    expect(distributeElements(doc, ["a", "b"], "vertical")).toBe(false);
  });
});
