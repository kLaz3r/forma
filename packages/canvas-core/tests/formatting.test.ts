import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import {
  createElement,
  createTextElement,
  patchElement,
  readElement,
  serializeSvg,
} from "../src";

describe("text formatting styles", () => {
  it("defaults new and legacy styles to normal formatting", () => {
    const doc = new Y.Doc();
    createElement(doc, createTextElement({ id: "t1", x: 0, y: 0, z: "a1", text: "Hello" }));
    expect(readElement(doc, "t1")?.style).toMatchObject({
      fontWeight: "normal",
      fontStyle: "normal",
      textDecoration: "none",
      textAlign: "left",
    });
    const ymap = doc.getMap("elements").get("t1") as Y.Map<unknown>;
    const style = { ...(ymap.get("style") as Record<string, unknown>) };
    delete style.fontWeight;
    delete style.fontStyle;
    delete style.textDecoration;
    delete style.textAlign;
    ymap.set("style", style);
    expect(readElement(doc, "t1")?.style).toMatchObject({
      fontWeight: "normal",
      fontStyle: "normal",
      textDecoration: "none",
      textAlign: "left",
    });
  });

  it("renders bold, italic, underline and alignment in SVG", () => {
    const doc = new Y.Doc();
    createElement(doc, createTextElement({ id: "t2", x: 0, y: 0, z: "a1", width: 200, text: "Styled" }));
    const updated = patchElement(doc, "t2", {
      style: {
        fontWeight: "bold",
        fontStyle: "italic",
        textDecoration: "underline",
        textAlign: "center",
      },
    });
    expect(updated?.style.fontWeight).toBe("bold");
    const svg = serializeSvg([updated!]);
    expect(svg).toContain('font-weight="bold"');
    expect(svg).toContain('font-style="italic"');
    expect(svg).toContain('text-decoration="underline"');
    expect(svg).toContain('text-anchor="middle"');
  });
});
