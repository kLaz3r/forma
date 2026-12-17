import { describe, expect, it } from "vitest";
import {
  createConnectorElement,
  createShapeElement,
  normalizeComponentElements,
  preparePaste,
  translateElements,
} from "../src";

describe("reusable component snapshots", () => {
  it("normalises bounds to the origin and clears lock state", () => {
    const elements = [
      { ...createShapeElement("rectangle", { id: "a", x: 200, y: 100, z: "a1", width: 100, height: 60 }), locked: true },
      createShapeElement("rectangle", { id: "b", x: 340, y: 220, z: "a2", width: 60, height: 40 }),
    ];
    const snapshot = normalizeComponentElements(elements);
    expect(snapshot).not.toBeNull();
    expect(snapshot?.width).toBe(200);
    expect(snapshot?.height).toBe(160);
    expect(snapshot?.elements[0]).toMatchObject({ id: "a", x: 0, y: 0 });
    expect("locked" in (snapshot?.elements[0] ?? {})).toBe(false);
    expect(snapshot?.elements[1]).toMatchObject({ id: "b", x: 140, y: 120 });
  });

  it("detaches connectors from elements outside the selection", () => {
    const shape = createShapeElement("rectangle", { id: "a", x: 50, y: 50, z: "a1", width: 100, height: 60 });
    const connector = createConnectorElement({
      id: "c",
      z: "a2",
      start: { elementId: "a", x: 150, y: 80 },
      end: { elementId: "outside", x: 300, y: 80 },
    });
    const snapshot = normalizeComponentElements([shape, connector]);
    expect(snapshot).not.toBeNull();
    const copy = snapshot?.elements.find((element) => element.id === "c");
    expect(copy?.type).toBe("connector");
    if (copy?.type === "connector") {
      expect(copy.start.elementId).toBe("a");
      expect(copy.end.elementId).toBeNull();
    }
    // bounds include the connector's stroke padding (50..302), so the shape shifts to x=0.
    expect(snapshot?.width).toBe(252);
    expect(snapshot?.elements[0]).toMatchObject({ x: 0, y: 0 });
  });

  it("translates elements and produces fresh ids on paste", () => {
    const elements = [
      createShapeElement("rectangle", { id: "a", x: 10, y: 20, z: "a1" }),
      createConnectorElement({
        id: "c",
        z: "a2",
        start: { elementId: "a", x: 10, y: 20 },
        end: { elementId: null, x: 50, y: 60 },
      }),
    ];
    const moved = translateElements(elements, 5, -10);
    expect(moved[0]).toMatchObject({ x: 15, y: 10 });
    const connector = moved[1];
    expect(connector?.type === "connector" ? connector.end : null).toMatchObject({ x: 55, y: 50 });

    const pasted = preparePaste(moved, {
      offset: 0,
      newId: (old) => `copy-${old}`,
      zKeys: ["b1", "b2"],
    });
    const pastedConnector = pasted[1];
    expect(pastedConnector?.id).toBe("copy-c");
    if (pastedConnector?.type === "connector") {
      expect(pastedConnector.start.elementId).toBe("copy-a");
    }
  });
});
