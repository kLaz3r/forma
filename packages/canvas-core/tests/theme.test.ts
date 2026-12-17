import { describe, expect, it } from "vitest";
import {
  createConnectorElement,
  createShapeElement,
  createTextElement,
  getCanvasPalette,
  mapCanvasColor,
  serializeSvg,
} from "../src";

describe("canvas themes", () => {
  it("uses distinct light and dark canvas palettes", () => {
    const light = getCanvasPalette("light");
    const dark = getCanvasPalette("dark");
    expect(light.background).not.toBe(dark.background);
    expect(light.gridDot).not.toBe(dark.gridDot);
    expect(light.selection).not.toBe(dark.selection);
    expect(light.exportBackground).toBe("#FFFFFF");
    expect(dark.exportBackground).toBe("#0F172A");
  });

  it("remaps neutrals and pastels for dark rendering while preserving accents", () => {
    expect(mapCanvasColor("#FFFFFF", "light")).toBe("#FFFFFF");
    expect(mapCanvasColor("#FFFFFF", "dark")).toBe("#1E293B");
    expect(mapCanvasColor("#1F2937", "dark")).toBe("#E2E8F0");
    expect(mapCanvasColor("#111827", "dark")).toBe("#F8FAFC");
    expect(mapCanvasColor("#FEF3C7", "dark")).toBe("#3B3216");
    expect(mapCanvasColor("#422006", "dark")).toBe("#FDE68A");
    expect(mapCanvasColor("#0D9488", "dark")).toBe("#2DD4BF");
    expect(mapCanvasColor("transparent", "dark")).toBe("transparent");
  });

  it("exports SVGs with theme-appropriate background and mapped colours", () => {
    const rect = createShapeElement("rectangle", {
      id: "r",
      x: 0,
      y: 0,
      z: "a1",
      width: 100,
      height: 80,
      style: { fill: "#FFFFFF", stroke: "#1F2937" },
    });
    const text = createTextElement({ id: "t", x: 10, y: 10, z: "a2", text: "Hello" });
    const connector = createConnectorElement({
      id: "c",
      z: "a3",
      start: { elementId: "r", x: 0, y: 0 },
      end: { elementId: null, x: 100, y: 100 },
      label: "Link",
      style: { stroke: "#1F2937" },
    });
    const lightSvg = serializeSvg([rect, text, connector], { theme: "light" });
    expect(lightSvg).toContain('fill="#FFFFFF"');
    expect(lightSvg).toContain('fill="#111827"');
    expect(lightSvg).toContain('fill="#FFFFFF" stroke="#CBD5E1"');

    const darkSvg = serializeSvg([rect, text, connector], { theme: "dark" });
    expect(darkSvg).toContain('fill="#0F172A"');
    expect(darkSvg).toContain('fill="#1E293B"');
    expect(darkSvg).toContain('stroke="#E2E8F0"');
    expect(darkSvg).toContain('fill="#F8FAFC"');
    expect(darkSvg).toContain('fill="#1E293B" stroke="#334155"');
  });
});
