// @vitest-environment jsdom
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import * as Y from "yjs";
import { Awareness } from "y-protocols/awareness";
import {
  createElement,
  createLocalHistory,
  createTextElement,
  getElementYText,
  readElement,
} from "@forma/canvas-core";
import { TextEditorOverlay } from "@/features/canvas/components/TextEditorOverlay";
import { BoardRuntimeProvider, type BoardRuntime } from "@/features/canvas/runtime";
import { useCanvasStore } from "@/features/canvas/store";

let awareness: Awareness | null = null;

beforeEach(() => {
  useCanvasStore.getState().reset();
  useCanvasStore.getState().setCanEdit(true);
  useCanvasStore.getState().setEditingId("t");
});

afterEach(() => {
  awareness?.destroy();
  awareness = null;
});

function setup() {
  const doc = new Y.Doc();
  createElement(
    doc,
    createTextElement({ id: "t", z: "a1", x: 0, y: 0, width: 240, text: "Hello world" }),
  );
  awareness = new Awareness(doc);
  const runtime: BoardRuntime = {
    boardId: "board",
    boardTitle: "Board",
    doc,
    history: createLocalHistory(doc),
    awareness,
    notifyLocalEdit: () => undefined,
    publishCursor: () => undefined,
    destroy: () => undefined,
  };
  render(
    <BoardRuntimeProvider value={runtime}>
      <TextEditorOverlay />
    </BoardRuntimeProvider>,
  );
  const textarea = screen.getByTestId("canvas-text-editor") as HTMLTextAreaElement;
  return { doc, runtime, textarea };
}

describe("collaborative text editor", () => {
  it("writes edits through the element's Y.Text and persists them", async () => {
    const { doc, textarea } = setup();
    expect(textarea.value).toBe("Hello world");
    fireEvent.change(textarea, { target: { value: "Hello, brave world" } });
    expect(readElement(doc, "t")).toMatchObject({ text: "Hello, brave world" });
    expect(getElementYText(doc, "t")?.toString()).toBe("Hello, brave world");
    await waitFor(() => expect(textarea.value).toBe("Hello, brave world"));
  });

  it("applies remote text edits while editing and adjusts the local caret", async () => {
    const { doc, textarea } = setup();
    const ytext = getElementYText(doc, "t");
    expect(ytext).not.toBeNull();
    textarea.focus();
    textarea.setSelectionRange(5, 5);
    act(() => {
      doc.transact(() => {
        ytext?.insert(0, ">> ");
      }, { remote: true });
    });
    await waitFor(() => expect(textarea.value).toBe(">> Hello world"));
    expect(textarea.selectionStart).toBe(8);
    expect(textarea.selectionEnd).toBe(8);
  });

  it("publishes text cursor and selection positions through awareness", async () => {
    const { textarea } = setup();
    textarea.focus();
    textarea.setSelectionRange(2, 5);
    fireEvent.select(textarea);
    expect(awareness?.getLocalState()?.textCursor).toEqual({
      elementId: "t",
      anchor: 2,
      head: 5,
    });
  });

  it("finishes editing with Escape without losing text", async () => {
    const { doc, textarea } = setup();
    fireEvent.change(textarea, { target: { value: "Updated" } });
    fireEvent.keyDown(textarea, { key: "Escape" });
    expect(useCanvasStore.getState().editingId).toBeNull();
    expect(readElement(doc, "t")).toMatchObject({ text: "Updated" });
  });
});
