// @vitest-environment jsdom
import * as React from "react";
import { beforeEach, describe, expect, it } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import * as Y from "yjs";
import {
  createElement,
  createLocalHistory,
  createShapeElement,
  materializeComments,
  setCommentResolved,
} from "@forma/canvas-core";
import { CommentLayer } from "@/features/canvas/components/CommentLayer";
import { BoardRuntimeProvider, type BoardRuntime } from "@/features/canvas/runtime";
import { useCanvasStore } from "@/features/canvas/store";
import { TooltipProvider } from "@/components/ui/tooltip";

beforeEach(() => {
  useCanvasStore.getState().reset();
  useCanvasStore.getState().setStageSize({ width: 900, height: 650 });
  useCanvasStore.getState().setViewport({ x: 0, y: 0, scale: 1 });
  useCanvasStore.getState().setSelfUser({
    id: "user-1",
    name: "Ada Lovelace",
    color: "#2563EB",
    avatarUrl: null,
  });
  useCanvasStore.getState().setBoardRole("editor");
});

function setup() {
  const doc = new Y.Doc();
  createElement(
    doc,
    createShapeElement("rectangle", {
      id: "db",
      x: 200,
      y: 150,
      z: "a1",
      width: 160,
      height: 100,
    }),
  );
  const runtime: BoardRuntime = {
    boardId: "board",
    boardTitle: "Board",
    doc,
    history: createLocalHistory(doc),
    awareness: null,
    notifyLocalEdit: () => undefined,
    publishCursor: () => undefined,
    destroy: () => undefined,
  };
  render(
    <TooltipProvider>
      <BoardRuntimeProvider value={runtime}>
        <CommentLayer />
      </BoardRuntimeProvider>
    </TooltipProvider>,
  );
  return { doc, runtime };
}

describe("CommentLayer", () => {
  it("composes a comment anchored to an object, then replies and resolves it", async () => {
    const { doc } = setup();
    useCanvasStore.getState().setCommentDraft({
      elementId: "db",
      x: 360,
      y: 150,
      offsetX: 80,
      offsetY: -50,
    });
    const composer = await screen.findByTestId("comment-composer");
    expect(composer).toHaveTextContent("Anchored to the selected object");
    const input = screen.getByTestId("comment-input");
    fireEvent.change(input, { target: { value: "PostgreSQL or MongoDB?" } });
    fireEvent.click(screen.getByTestId("comment-submit"));

    await waitFor(() => expect(materializeComments(doc)).toHaveLength(1));
    expect(materializeComments(doc)[0]).toMatchObject({
      body: "PostgreSQL or MongoDB?",
      authorName: "Ada Lovelace",
      anchor: { elementId: "db" },
    });
    expect(screen.getByTestId("comment-pin")).toBeInTheDocument();
    expect(screen.getByTestId("comment-thread")).toHaveTextContent("Ada Lovelace");

    fireEvent.change(screen.getByTestId("comment-reply-input"), {
      target: { value: "PostgreSQL fits the relational model." },
    });
    fireEvent.click(screen.getByTestId("comment-reply-submit"));
    await waitFor(() => expect(materializeComments(doc)[0]?.replies).toHaveLength(1));
    expect(screen.getByTestId("comment-reply")).toHaveTextContent(
      "PostgreSQL fits the relational model.",
    );

    fireEvent.click(screen.getByTestId("comment-resolve"));
    await waitFor(() => expect(materializeComments(doc)[0]?.resolved).toBe(true));
    expect(materializeComments(doc)[0]).toMatchObject({
      resolved: true,
      resolvedByName: "Ada Lovelace",
    });
  });

  it("displays a comment in the thread when selected", async () => {
    const { doc } = setup();
    useCanvasStore.getState().setCommentDraft({ elementId: null, x: 400, y: 250 });
    fireEvent.change(await screen.findByTestId("comment-input"), {
      target: { value: "Free-floating note" },
    });
    fireEvent.click(screen.getByTestId("comment-submit"));
    await waitFor(() => expect(materializeComments(doc)).toHaveLength(1));
    expect(screen.getByTestId("comment-pin")).toBeInTheDocument();
    expect(screen.getByTestId("comment-thread")).toHaveTextContent("Free-floating note");

    const threadId = materializeComments(doc)[0]!.id;
    setCommentResolved(doc, threadId, true, { id: "user-2", name: "Grace" });
    await waitFor(() =>
      expect(screen.getByTestId("comment-thread")).toHaveTextContent("Resolved by Grace"),
    );
  });
});
