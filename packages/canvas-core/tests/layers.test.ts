import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import {
  alignElements,
  createElement,
  createShapeElement,
  createTextElement,
  patchElement,
  readElement,
  serializeSvg,
} from "../src";

describe("layer metadata (name, lock, hidden)", () => {
  it("patches and reads layer fields", () => {
    const doc = new Y.Doc();
    createElement(
      doc,
      createShapeElement("rectangle", { id: "r1", x: 0, y: 0, z: "a1" }),
    );
    const updated = patchElement(doc, "r1", {
      name: "Hero card",
      locked: true,
      hidden: false,
    });
    expect(updated).toMatchObject({ name: "Hero card", locked: true, hidden: false });
    expect(readElement(doc, "r1")).toMatchObject({
      name: "Hero card",
      locked: true,
      hidden: false,
    });
    patchElement(doc, "r1", { locked: false, hidden: true });
    expect(readElement(doc, "r1")).toMatchObject({ locked: false, hidden: true });
  });

  it("omits hidden elements from SVG export", () => {
    const visible = createShapeElement("rectangle", { id: "v", x: 0, y: 0, z: "a1" });
    const hiddenText = patchElement(
      (() => {
        const doc = new Y.Doc();
        createElement(
          doc,
          createTextElement({ id: "h", x: 100, y: 0, z: "a2", text: "Secret text" }),
        );
        return doc;
      })(),
      "h",
      { hidden: true },
    );
    const svg = serializeSvg([visible, hiddenText!]);
    expect(svg).toContain("<rect ");
    expect(svg).not.toContain("Secret text");
  });

  it("does not align locked elements", () => {
    const doc = new Y.Doc();
    createElement(doc, createShapeElement("rectangle", { id: "a", x: 0, y: 0, z: "a1" }));
    createElement(doc, createShapeElement("rectangle", { id: "b", x: 100, y: 0, z: "a2" }));
    patchElement(doc, "b", { locked: true });
    expect(alignElements(doc, ["a", "b"], "left")).toBe(false);
    expect(readElement(doc, "b")).toMatchObject({ x: 100, locked: true });
  });
});
