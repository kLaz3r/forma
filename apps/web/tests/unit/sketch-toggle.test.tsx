// @vitest-environment jsdom
import * as React from "react";
import { beforeEach, describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import * as Y from "yjs";
import { createLocalHistory } from "@forma/canvas-core";
import { ZoomControls } from "@/features/canvas/components/ZoomControls";
import { BoardRuntimeProvider, type BoardRuntime } from "@/features/canvas/runtime";
import {
  SKETCH_RENDERING_STORAGE_KEY,
  useCanvasStore,
} from "@/features/canvas/store";
import { TooltipProvider } from "@/components/ui/tooltip";

function runtime(doc: Y.Doc): BoardRuntime {
  return {
    boardId: "board",
    boardTitle: "Board",
    doc,
    history: createLocalHistory(doc),
    awareness: null,
    notifyLocalEdit: () => undefined,
    publishCursor: () => undefined,
    destroy: () => undefined,
  };
}

beforeEach(() => {
  window.localStorage.clear();
  useCanvasStore.getState().reset();
  useCanvasStore.getState().setSketchRendering(false);
});

describe("sketch rendering toggle", () => {
  it("toggles sketch rendering from the canvas controls and persists the preference", () => {
    const doc = new Y.Doc();
    render(
      <TooltipProvider>
        <BoardRuntimeProvider value={runtime(doc)}>
          <ZoomControls />
        </BoardRuntimeProvider>
      </TooltipProvider>,
    );
    const toggle = screen.getByTestId("toggle-sketch");
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(toggle);
    expect(useCanvasStore.getState().sketchRendering).toBe(true);
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(window.localStorage.getItem(SKETCH_RENDERING_STORAGE_KEY)).toBe("true");
    fireEvent.click(toggle);
    expect(useCanvasStore.getState().sketchRendering).toBe(false);
    expect(window.localStorage.getItem(SKETCH_RENDERING_STORAGE_KEY)).toBe("false");
  });
});
