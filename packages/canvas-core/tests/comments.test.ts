import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import {
  addCommentReply,
  createCommentThread,
  createShapeElement,
  deleteCommentReply,
  deleteCommentThread,
  materializeComments,
  resolveCommentAnchor,
  setCommentResolved,
  updateElementText,
  createTextElement,
  createElement,
} from "../src";

const author = { id: "user-1", name: "Ada" };
const collaborator = { id: "user-2", name: "Grace" };

describe("canvas comments", () => {
  it("creates threads, appends replies, resolves and reopens them", () => {
    const doc = new Y.Doc();
    createCommentThread(doc, {
      id: "c1",
      author,
      body: "  PostgreSQL or MongoDB?  ",
      anchor: { elementId: "db-1", x: 100, y: 80, offsetX: 10, offsetY: -4 },
      createdAt: 1000,
    });
    expect(materializeComments(doc)).toEqual([
      {
        id: "c1",
        authorId: "user-1",
        authorName: "Ada",
        body: "PostgreSQL or MongoDB?",
        anchor: { elementId: "db-1", x: 100, y: 80, offsetX: 10, offsetY: -4 },
        createdAt: 1000,
        resolved: false,
        resolvedBy: null,
        resolvedByName: null,
        resolvedAt: null,
        replies: [],
      },
    ]);

    expect(
      addCommentReply(doc, "c1", {
        id: "r1",
        author: collaborator,
        body: "PostgreSQL for relational data.",
        createdAt: 1200,
      }),
    ).toMatchObject({ id: "r1", authorName: "Grace" });
    expect(materializeComments(doc)[0]?.replies).toHaveLength(1);

    expect(setCommentResolved(doc, "c1", true, collaborator)).toBe(true);
    expect(materializeComments(doc)[0]).toMatchObject({
      resolved: true,
      resolvedBy: "user-2",
      resolvedByName: "Grace",
    });
    expect(setCommentResolved(doc, "c1", false, collaborator)).toBe(true);
    expect(materializeComments(doc)[0]).toMatchObject({
      resolved: false,
      resolvedBy: null,
      resolvedByName: null,
      resolvedAt: null,
    });
  });

  it("merges concurrent replies and resolves from two clients", () => {
    const docA = new Y.Doc();
    createCommentThread(docA, {
      id: "c1",
      author,
      body: "Which database?",
      anchor: { elementId: null, x: 10, y: 20 },
      createdAt: 1000,
    });
    const docB = new Y.Doc();
    Y.applyUpdate(docB, Y.encodeStateAsUpdate(docA));

    addCommentReply(docA, "c1", { id: "rA", author, body: "Option A", createdAt: 1100 });
    addCommentReply(docB, "c1", { id: "rB", author: collaborator, body: "Option B", createdAt: 1100 });
    setCommentResolved(docB, "c1", true, collaborator, { remote: true });

    Y.applyUpdate(docB, Y.encodeStateAsUpdate(docA));
    Y.applyUpdate(docA, Y.encodeStateAsUpdate(docB));

    for (const doc of [docA, docB]) {
      const thread = materializeComments(doc)[0];
      expect(thread?.resolved).toBe(true);
      expect(thread?.replies.map((reply) => reply.id).sort()).toEqual(["rA", "rB"]);
    }
  });

  it("deletes replies and whole threads", () => {
    const doc = new Y.Doc();
    createCommentThread(doc, {
      id: "c1",
      author,
      body: "Comment",
      anchor: { elementId: null, x: 0, y: 0 },
      createdAt: 1000,
    });
    addCommentReply(doc, "c1", { id: "r1", author, body: "Reply", createdAt: 1001 });
    expect(deleteCommentReply(doc, "c1", "missing")).toBe(false);
    expect(deleteCommentReply(doc, "c1", "r1")).toBe(true);
    expect(materializeComments(doc)[0]?.replies).toEqual([]);
    expect(deleteCommentThread(doc, "c1")).toBe(true);
    expect(deleteCommentThread(doc, "c1")).toBe(false);
    expect(materializeComments(doc)).toEqual([]);
  });

  it("rejects empty comment bodies", () => {
    const doc = new Y.Doc();
    expect(
      createCommentThread(doc, {
        id: "c1",
        author,
        body: "   ",
        anchor: { elementId: null, x: 0, y: 0 },
      }),
    ).toBeNull();
    expect(materializeComments(doc)).toEqual([]);
  });

  it("keeps element anchors attached when objects move and falls back for missing elements", () => {
    const shape = createShapeElement("rectangle", {
      id: "db",
      x: 100,
      y: 50,
      z: "a1",
      width: 200,
      height: 100,
    });
    const anchor = { elementId: "db", x: 250, y: 80, offsetX: 50, offsetY: -20 };
    expect(resolveCommentAnchor(anchor, (id) => (id === "db" ? shape : null))).toEqual({
      x: 250,
      y: 80,
    });
    const moved = { ...shape, x: 400, y: 300 };
    expect(resolveCommentAnchor(anchor, (id) => (id === "db" ? moved : null))).toEqual({
      x: 500 + 50,
      y: 350 - 20,
    });
    expect(resolveCommentAnchor(anchor, () => null)).toEqual({ x: 250, y: 80 });
  });

  it("persists comments alongside collaborative text in the same document", () => {
    const doc = new Y.Doc();
    createElement(
      doc,
      createTextElement({ id: "t", z: "a1", x: 0, y: 0, width: 200, text: "Note" }),
    );
    updateElementText(doc, "t", "Note updated");
    createCommentThread(doc, {
      id: "c1",
      author,
      body: "Check this",
      anchor: { elementId: "t", x: 10, y: 10, offsetX: 0, offsetY: 0 },
    });
    const restored = new Y.Doc();
    Y.applyUpdate(restored, Y.encodeStateAsUpdate(doc));
    expect(materializeComments(restored)[0]).toMatchObject({
      id: "c1",
      body: "Check this",
    });
    expect(restored.getMap("elements").size).toBe(1);
  });
});
