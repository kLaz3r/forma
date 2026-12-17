import { describe, expect, it, beforeEach } from "vitest";
import {
  createShapeElement,
  createTextElement,
  createFreehandElement,
} from "@forma/canvas-core";
import {
  boxNodeGeometry,
  readTransformedBox,
  scaleFreehandPoints,
  isRotatable,
  isResizable,
} from "@/features/canvas/lib/node-transform";
import { simplifyPath } from "@/features/canvas/lib/simplify";
import { useCanvasStore } from "@/features/canvas/store";
import { formatRelativeTime, safeNextPath, slugify } from "@/lib/utils";

describe("Konva node geometry conversion", () => {
  const rect = createShapeElement("rectangle", { id: "r", x: 100, y: 50, z: "a0", width: 200, height: 80, rotation: 30 });

  it("centres box nodes so rotation happens around the box centre", () => {
    expect(boxNodeGeometry(rect)).toEqual({
      x: 200,
      y: 90,
      offsetX: 100,
      offsetY: 40,
      rotation: 30,
      width: 200,
      height: 80,
    });
  });

  it("reads transformer scale, rotation and centre back into world geometry", () => {
    const node = {
      x: () => 300,
      y: () => 140,
      rotation: () => 195,
      scaleX: () => 1.5,
      scaleY: () => 0.5,
    };
    // width 200*1.5 = 300, height 80*0.5 = 40, rotation normalised 195 -> -165
    expect(readTransformedBox(node, rect)).toEqual({
      x: 150,
      y: 120,
      width: 300,
      height: 40,
      rotation: -165,
      scaleX: 1.5,
      scaleY: 0.5,
    });
  });

  it("clamps box sizes to sensible minimums", () => {
    const tiny = { x: () => 10, y: () => 10, rotation: () => 0, scaleX: () => 0.001, scaleY: () => 0.001 };
    const text = createTextElement({ id: "t", x: 0, y: 0, z: "a0", text: "hello" });
    const sticky = createShapeElement("rectangle", { id: "s", x: 0, y: 0, z: "a0" });
    expect(readTransformedBox(tiny, rect).width).toBe(8);
    expect(readTransformedBox(tiny, text).width).toBe(24);
    expect(readTransformedBox(tiny, sticky).height).toBe(8);
  });

  it("scales freehand points proportionally with the bounding box", () => {
    expect(scaleFreehandPoints([0, 0, 50, 25, 100, 50], 100, 50, 200, 25)).toEqual([0, 0, 100, 12.5, 200, 25]);
  });

  it("classifies rotatable and resizable elements", () => {
    expect(isRotatable(rect)).toBe(true);
    expect(isRotatable(createTextElement({ id: "t", x: 0, y: 0, z: "a0" }))).toBe(false);
    expect(isResizable(rect)).toBe(true);
    expect(
      isResizable(
        createFreehandElement({ id: "f", z: "a0", points: [0, 0, 10, 10] }),
      ),
    ).toBe(true);
  });
});

describe("freehand path simplification", () => {
  it("keeps endpoints and drops points that are nearly collinear", () => {
    const line = [0, 0, 25, 0.05, 50, -0.05, 75, 0.02, 100, 0];
    expect(simplifyPath(line, 1)).toEqual([0, 0, 100, 0]);
  });

  it("preserves significant corners and tiny paths", () => {
    const corner = [0, 0, 50, 50, 100, 0];
    expect(simplifyPath(corner, 1)).toEqual(corner);
    expect(simplifyPath([10, 10], 1)).toEqual([10, 10]);
    expect(simplifyPath([1.111, 2.222, 3.333, 4.444], 1)).toEqual([1.11, 2.22, 3.33, 4.44]);
  });
});

describe("canvas UI store", () => {
  beforeEach(() => useCanvasStore.getState().reset());

  it("does not allow selecting drawing tools without edit permission", () => {
    const store = useCanvasStore.getState();
    store.setCanEdit(false);
    store.setTool("pen");
    expect(useCanvasStore.getState().tool).toBe("select");
    store.setCanEdit(true);
    store.setTool("pen");
    expect(useCanvasStore.getState().tool).toBe("pen");
  });

  it("clears text editing when switching away from the select tool", () => {
    const store = useCanvasStore.getState();
    store.setCanEdit(true);
    store.setEditingId("el-1");
    store.setTool("select");
    expect(useCanvasStore.getState().editingId).toBe("el-1");
    store.setTool("rectangle");
    expect(useCanvasStore.getState().editingId).toBeNull();
  });

  it("keeps selection updates referentially stable when unchanged", () => {
    const store = useCanvasStore.getState();
    store.setSelection(["a", "b"]);
    const first = useCanvasStore.getState().selection;
    store.setSelection(["b", "a"]);
    expect(useCanvasStore.getState().selection).toBe(first);
    store.toggleSelected("c");
    expect([...useCanvasStore.getState().selection].sort()).toEqual(["a", "b", "c"]);
  });

  it("preserves the measured stage size across resets", () => {
    useCanvasStore.getState().setStageSize({ width: 1200, height: 800 });
    useCanvasStore.getState().setSelection(["a"]);
    useCanvasStore.getState().reset();
    expect(useCanvasStore.getState().stageSize).toEqual({ width: 1200, height: 800 });
    expect(useCanvasStore.getState().selection.size).toBe(0);
  });

  it("resets clipboard paste count when new content is copied", () => {
    const store = useCanvasStore.getState();
    store.setClipboard([]);
    store.bumpPasteCount();
    store.bumpPasteCount();
    expect(useCanvasStore.getState().pasteCount).toBe(2);
    store.setClipboard([]);
    expect(useCanvasStore.getState().pasteCount).toBe(0);
  });
});

describe("utility helpers", () => {
  it("formats relative times", () => {
    const now = Date.parse("2026-06-01T12:00:00Z");
    expect(formatRelativeTime("2026-06-01T11:59:50Z", now)).toBe("just now");
    expect(formatRelativeTime("2026-06-01T11:40:00Z", now)).toBe("20 minutes ago");
    expect(formatRelativeTime("2026-06-01T09:00:00Z", now)).toBe("3 hours ago");
    expect(formatRelativeTime("2026-05-30T12:00:00Z", now)).toBe("2 days ago");
    expect(formatRelativeTime("not-a-date", now)).toBe("Unknown");
  });

  it("slugifies titles for export filenames", () => {
    expect(slugify("Q3 Roadmap — Draft!")).toBe("q3-roadmap-draft");
    expect(slugify("   ")).toBe("board");
    expect(slugify("!!!", "untitled")).toBe("untitled");
  });

  it("only allows relative redirect targets", () => {
    expect(safeNextPath("/boards/123")).toBe("/boards/123");
    expect(safeNextPath("https://evil.example")).toBe("/dashboard");
    expect(safeNextPath("//evil.example")).toBe("/dashboard");
    expect(safeNextPath(null)).toBe("/dashboard");
  });
});
