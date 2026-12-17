import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { materializeElements } from "@forma/canvas-core";
import { BOARD_TEMPLATE_IDS } from "@forma/shared";
import { createTemplateDocumentState } from "@/features/boards/server/templates";

function decode(state: Uint8Array) {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, state);
  const elements = materializeElements(doc);
  doc.destroy();
  return elements;
}

describe("board templates", () => {
  it("creates an empty document for the blank template", () => {
    expect(decode(createTemplateDocumentState("blank"))).toHaveLength(0);
  });

  it("creates valid, non-empty elements for every non-blank template", () => {
    for (const template of BOARD_TEMPLATE_IDS) {
      if (template === "blank") continue;
      const elements = decode(createTemplateDocumentState(template));
      expect(elements.length, template).toBeGreaterThan(0);
      const ids = new Set(elements.map((element) => element.id));
      expect(ids.size, template).toBe(elements.length);
      for (const element of elements) {
        expect(element.z.length, `${template}:${element.id}`).toBeGreaterThan(0);
        if (element.type === "connector") {
          if (element.start.elementId) expect(ids.has(element.start.elementId)).toBe(true);
          if (element.end.elementId) expect(ids.has(element.end.elementId)).toBe(true);
        }
      }
    }
  });

  it("connects the flowchart template shapes", () => {
    const elements = decode(createTemplateDocumentState("flow"));
    expect(elements.filter((element) => element.type === "connector")).toHaveLength(2);
  });
});
