// @vitest-environment jsdom
import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import * as Y from "yjs";
import {
  createElement,
  createLocalHistory,
  createShapeElement,
} from "@forma/canvas-core";
import { Minimap } from "@/features/canvas/components/Minimap";
import { BoardRuntimeProvider, type BoardRuntime } from "@/features/canvas/runtime";
import { useCanvasStore } from "@/features/canvas/store";

function makeRuntime(doc: Y.Doc): BoardRuntime {
  return {
    boardId: "board-1",
    boardTitle: "Test board",
    doc,
    history: createLocalHistory(doc),
    awareness: null,
    notifyLocalEdit: () => undefined,
    publishCursor: () => undefined,
    destroy: () => undefined,
  };
}

beforeEach(() => {
  const store = useCanvasStore.getState();
  store.reset();
  store.setStageSize({ width: 800, height: 600 });
  store.setViewport({ x: 0, y: 0, scale: 1 });
});

describe("Minimap", () => {
  it("renders an overview and highlights the current viewport", () => {
    const doc = new Y.Doc();
    createElement(
      doc,
      createShapeElement("rectangle", { id: "r1", x: 200, y: 100, z: "a1", width: 120, height: 80 }),
    );
    render(
      <BoardRuntimeProvider value={makeRuntime(doc)}>
        <Minimap />
      </BoardRuntimeProvider>,
    );
    expect(screen.getByTestId("minimap")).toBeInTheDocument();
    const viewport = screen.getByTestId("minimap-viewport");
    expect(viewport).toBeInTheDocument();
    expect(Number(viewport.getAttribute("width"))).toBeGreaterThan(0);
    expect(Number(viewport.getAttribute("height"))).toBeGreaterThan(0);
    const svg = screen.getByRole("img", { name: "Minimap overview" });
    expect(svg.querySelectorAll("rect").length).toBeGreaterThanOrEqual(2);
  });

  it("recenters the canvas viewport when the minimap is clicked", () => {
    const doc = new Y.Doc();
    createElement(
      doc,
      createShapeElement("rectangle", { id: "r1", x: 100, y: 100, z: "a1", width: 120, height: 80 }),
    );
    render(
      <BoardRuntimeProvider value={makeRuntime(doc)}>
        <Minimap />
      </BoardRuntimeProvider>,
    );
    const svg = screen.getByRole("img", { name: "Minimap overview" });
    vi.spyOn(svg, "getBoundingClientRect").mockReturnValue({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 176,
      bottom: 120,
      width: 176,
      height: 120,
      toJSON: () => ({}),
    } as DOMRect);
    expect(useCanvasStore.getState().viewport).toMatchObject({ x: 0, y: 0, scale: 1 });
    fireEvent.pointerDown(svg, { clientX: 170, clientY: 110, pointerId: 1 });
    fireEvent.pointerMove(svg, { clientX: 170, clientY: 110, pointerId: 1 });
    fireEvent.pointerUp(svg, { pointerId: 1 });
    const next = useCanvasStore.getState().viewport;
    expect(next.scale).toBe(1);
    expect(next.x).not.toBe(0);
    expect(next.y).not.toBe(0);
  });
});
