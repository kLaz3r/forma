import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import {
  createConnectorElement,
  createElement,
  createLocalHistory,
  createStickyElement,
  createTextElement,
  getElementsMap,
  isYText,
  materializeElements,
  patchElement,
  readElement,
  updateElementText,
} from "../src";

function textDoc(text = "Hello world"): Y.Doc {
  const doc = new Y.Doc();
  createElement(
    doc,
    createTextElement({ id: "t", z: "a1", x: 0, y: 0, width: 240, text }),
  );
  return doc;
}

function yTextOf(doc: Y.Doc, id = "t"): Y.Text {
  const value = getElementsMap(doc).get(id)?.get("text");
  expect(isYText(value)).toBe(true);
  return value as Y.Text;
}

describe("collaborative Y.Text", () => {
  it("stores text and sticky content as Y.Text while materialising strings", () => {
    const doc = new Y.Doc();
    createElement(
      doc,
      createTextElement({ id: "t", z: "a1", x: 0, y: 0, width: 240, text: "Hello" }),
    );
    createElement(
      doc,
      createStickyElement({ id: "s", z: "a2", x: 0, y: 0, text: "Sticky note" }),
    );
    createElement(
      doc,
      createConnectorElement({
        id: "c",
        z: "a3",
        start: { elementId: null, x: 0, y: 0 },
        end: { elementId: null, x: 100, y: 0 },
        label: "flows to",
      }),
    );
    expect(isYText(getElementsMap(doc).get("t")?.get("text"))).toBe(true);
    expect(isYText(getElementsMap(doc).get("s")?.get("text"))).toBe(true);
    expect(isYText(getElementsMap(doc).get("c")?.get("label"))).toBe(true);
    const elements = materializeElements(doc);
    expect(elements.find((element) => element.id === "t")).toMatchObject({ text: "Hello" });
    expect(elements.find((element) => element.id === "s")).toMatchObject({ text: "Sticky note" });
    expect(elements.find((element) => element.id === "c")).toMatchObject({ label: "flows to" });
  });

  it("merges concurrent edits from two clients without overwriting", () => {
    const docA = textDoc();
    const docB = new Y.Doc();
    Y.applyUpdate(docB, Y.encodeStateAsUpdate(docA));

    expect(updateElementText(docA, "t", "Hello, brave world")).toBe(true);
    expect(updateElementText(docB, "t", "Hello world!")).toBe(true);

    Y.applyUpdate(docB, Y.encodeStateAsUpdate(docA));
    Y.applyUpdate(docA, Y.encodeStateAsUpdate(docB));

    expect(readElement(docA, "t")).toMatchObject({ text: "Hello, brave world!" });
    expect(readElement(docB, "t")).toMatchObject({ text: "Hello, brave world!" });
  });

  it("merges concurrent full-string patches through minimal splices", () => {
    const docA = textDoc();
    const docB = new Y.Doc();
    Y.applyUpdate(docB, Y.encodeStateAsUpdate(docA));

    patchElement(docA, "t", { text: "Hello, brave world", height: 80 });
    patchElement(docB, "t", { text: "Hello world!" });

    Y.applyUpdate(docB, Y.encodeStateAsUpdate(docA));
    Y.applyUpdate(docA, Y.encodeStateAsUpdate(docB));

    expect(readElement(docA, "t")).toMatchObject({ text: "Hello, brave world!", height: 80 });
    expect(readElement(docB, "t")).toMatchObject({ text: "Hello, brave world!" });
  });

  it("does not replace the Y.Text instance when patching other fields", () => {
    const doc = textDoc();
    const ytext = yTextOf(doc);
    patchElement(doc, "t", { width: 320, height: 90 });
    expect(yTextOf(doc)).toBe(ytext);
    expect(readElement(doc, "t")).toMatchObject({ width: 320, height: 90, text: "Hello world" });
  });

  it("migrates legacy plain-string elements to Y.Text on first edit", () => {
    const doc = new Y.Doc();
    createElement(
      doc,
      createTextElement({ id: "t", z: "a1", x: 0, y: 0, width: 240, text: "Placeholder" }),
    );
    const ymap = getElementsMap(doc).get("t");
    ymap?.set("text", "Legacy text");
    expect(readElement(doc, "t")).toMatchObject({ text: "Legacy text" });
    expect(updateElementText(doc, "t", "Legacy text edited")).toBe(true);
    expect(isYText(ymap?.get("text"))).toBe(true);
    expect(readElement(doc, "t")).toMatchObject({ text: "Legacy text edited" });
  });

  it("undoes and redoes collaborative text edits through local history", () => {
    const doc = textDoc();
    const history = createLocalHistory(doc);
    history.stopCapturing();
    updateElementText(doc, "t", "Hello brave world");
    history.stopCapturing();
    expect(readElement(doc, "t")).toMatchObject({ text: "Hello brave world" });
    expect(history.canUndo()).toBe(true);
    history.undo();
    expect(readElement(doc, "t")).toMatchObject({ text: "Hello world" });
    history.redo();
    expect(readElement(doc, "t")).toMatchObject({ text: "Hello brave world" });
    history.destroy();
  });
});
