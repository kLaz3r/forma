import * as Y from "yjs";
import type { Point } from "../geometry/math";
import { getElementBounds, type ElementLookup } from "../objects/bounds";
import { COMMENTS_MAP_KEY } from "./keys";
import { LOCAL_ORIGIN } from "./origin";

export const MAX_COMMENT_BODY_LENGTH = 2_000;

export interface CommentAnchor {
  /** Attached element, or null for a free world-space coordinate. */
  elementId: string | null;
  /** World-space anchor point (fallback when the element is gone). */
  x: number;
  y: number;
  /** Offset from the attached element's centre so comments follow objects. */
  offsetX?: number;
  offsetY?: number;
}

export interface CommentAuthor {
  id: string;
  name: string;
}

export interface CommentReply {
  id: string;
  authorId: string;
  authorName: string;
  body: string;
  createdAt: number;
}

export interface CommentThread {
  id: string;
  authorId: string;
  authorName: string;
  body: string;
  anchor: CommentAnchor;
  createdAt: number;
  resolved: boolean;
  resolvedBy: string | null;
  resolvedByName: string | null;
  resolvedAt: number | null;
  replies: CommentReply[];
}

export interface CreateCommentThreadInput {
  id: string;
  author: CommentAuthor;
  body: string;
  anchor: CommentAnchor;
  createdAt?: number;
}

export interface CreateCommentReplyInput {
  id: string;
  author: CommentAuthor;
  body: string;
  createdAt?: number;
}

export function getCommentsMap(doc: Y.Doc): Y.Map<Y.Map<unknown>> {
  return doc.getMap<Y.Map<unknown>>(COMMENTS_MAP_KEY);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readAnchor(value: unknown): CommentAnchor | null {
  if (!isRecord(value)) return null;
  const { elementId, x, y, offsetX, offsetY } = value;
  if (elementId !== null && typeof elementId !== "string") return null;
  if (typeof x !== "number" || !Number.isFinite(x)) return null;
  if (typeof y !== "number" || !Number.isFinite(y)) return null;
  return {
    elementId: elementId && elementId.length > 0 ? elementId.slice(0, 64) : null,
    x,
    y,
    ...(typeof offsetX === "number" && Number.isFinite(offsetX) ? { offsetX } : {}),
    ...(typeof offsetY === "number" && Number.isFinite(offsetY) ? { offsetY } : {}),
  };
}

function readReply(value: unknown): CommentReply | null {
  if (!isRecord(value)) return null;
  const { id, authorId, authorName, body, createdAt } = value;
  if (
    typeof id !== "string" ||
    typeof authorId !== "string" ||
    typeof authorName !== "string" ||
    typeof body !== "string" ||
    typeof createdAt !== "number" ||
    !Number.isFinite(createdAt)
  ) {
    return null;
  }
  return {
    id,
    authorId,
    authorName: authorName.slice(0, 120),
    body: body.slice(0, MAX_COMMENT_BODY_LENGTH),
    createdAt,
  };
}

function readThread(id: string, ymap: Y.Map<unknown>): CommentThread | null {
  let raw: unknown;
  try {
    raw = ymap.toJSON();
  } catch {
    return null;
  }
  if (!isRecord(raw)) return null;
  const anchor = readAnchor(raw.anchor);
  if (
    !anchor ||
    typeof raw.authorId !== "string" ||
    typeof raw.authorName !== "string" ||
    typeof raw.body !== "string" ||
    typeof raw.createdAt !== "number" ||
    !Number.isFinite(raw.createdAt)
  ) {
    return null;
  }
  const replies: CommentReply[] = [];
  const repliesValue = ymap.get("replies");
  if (
    isRecord(repliesValue) &&
    typeof (repliesValue as { toArray?: unknown }).toArray === "function"
  ) {
    for (const reply of (
      repliesValue as unknown as Y.Array<Y.Map<unknown>>
    ).toArray()) {
      const parsed = readReply(isRecord(reply) && typeof reply.toJSON === "function" ? reply.toJSON() : reply);
      if (parsed) replies.push(parsed);
    }
  } else if (Array.isArray(raw.replies)) {
    for (const reply of raw.replies) {
      const parsed = readReply(reply);
      if (parsed) replies.push(parsed);
    }
  }
  return {
    id,
    authorId: raw.authorId,
    authorName: raw.authorName.slice(0, 120),
    body: raw.body.slice(0, MAX_COMMENT_BODY_LENGTH),
    anchor,
    createdAt: raw.createdAt,
    resolved: raw.resolved === true,
    resolvedBy: typeof raw.resolvedBy === "string" ? raw.resolvedBy : null,
    resolvedByName: typeof raw.resolvedByName === "string" ? raw.resolvedByName : null,
    resolvedAt: typeof raw.resolvedAt === "number" ? raw.resolvedAt : null,
    replies,
  };
}

/** All comment threads sorted oldest first. */
export function materializeComments(doc: Y.Doc): CommentThread[] {
  const threads: CommentThread[] = [];
  getCommentsMap(doc).forEach((value, key) => {
    if (!isRecord(value) || typeof (value as { get?: unknown }).get !== "function") return;
    const thread = readThread(key, value);
    if (thread) threads.push(thread);
  });
  threads.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
  return threads;
}

export function createCommentThread(
  doc: Y.Doc,
  input: CreateCommentThreadInput,
  origin: unknown = LOCAL_ORIGIN,
): CommentThread | null {
  const body = input.body.trim().slice(0, MAX_COMMENT_BODY_LENGTH);
  if (!body) return null;
  const anchor = readAnchor(input.anchor);
  if (!anchor) return null;
  const createdAt = input.createdAt ?? Date.now();
  const thread: CommentThread = {
    id: input.id,
    authorId: input.author.id,
    authorName: input.author.name.slice(0, 120),
    body,
    anchor,
    createdAt,
    resolved: false,
    resolvedBy: null,
    resolvedByName: null,
    resolvedAt: null,
    replies: [],
  };
  doc.transact(() => {
    const ymap = new Y.Map<unknown>();
    ymap.set("authorId", thread.authorId);
    ymap.set("authorName", thread.authorName);
    ymap.set("body", thread.body);
    ymap.set("anchor", thread.anchor);
    ymap.set("createdAt", thread.createdAt);
    ymap.set("resolved", false);
    ymap.set("resolvedBy", null);
    ymap.set("resolvedByName", null);
    ymap.set("resolvedAt", null);
    ymap.set("replies", new Y.Array<Y.Map<unknown>>());
    getCommentsMap(doc).set(thread.id, ymap);
  }, origin);
  return thread;
}

export function addCommentReply(
  doc: Y.Doc,
  threadId: string,
  input: CreateCommentReplyInput,
  origin: unknown = LOCAL_ORIGIN,
): CommentReply | null {
  const body = input.body.trim().slice(0, MAX_COMMENT_BODY_LENGTH);
  if (!body) return null;
  const thread = getCommentsMap(doc).get(threadId);
  if (!isRecord(thread) || typeof (thread as { get?: unknown }).get !== "function") return null;
  const replies = thread.get("replies");
  if (
    !isRecord(replies) ||
    typeof (replies as { push?: unknown }).push !== "function"
  ) {
    return null;
  }
  const reply: CommentReply = {
    id: input.id,
    authorId: input.author.id,
    authorName: input.author.name.slice(0, 120),
    body,
    createdAt: input.createdAt ?? Date.now(),
  };
  doc.transact(() => {
    const ymap = new Y.Map<unknown>();
    ymap.set("id", reply.id);
    ymap.set("authorId", reply.authorId);
    ymap.set("authorName", reply.authorName);
    ymap.set("body", reply.body);
    ymap.set("createdAt", reply.createdAt);
    (replies as unknown as Y.Array<Y.Map<unknown>>).push([ymap]);
  }, origin);
  return reply;
}

export function setCommentResolved(
  doc: Y.Doc,
  threadId: string,
  resolved: boolean,
  author: CommentAuthor,
  origin: unknown = LOCAL_ORIGIN,
): boolean {
  const thread = getCommentsMap(doc).get(threadId);
  if (!isRecord(thread) || typeof (thread as { set?: unknown }).set !== "function") return false;
  doc.transact(() => {
    const ymap = thread as Y.Map<unknown>;
    ymap.set("resolved", resolved);
    ymap.set("resolvedBy", resolved ? author.id : null);
    ymap.set("resolvedByName", resolved ? author.name.slice(0, 120) : null);
    ymap.set("resolvedAt", resolved ? Date.now() : null);
  }, origin);
  return true;
}

export function deleteCommentThread(
  doc: Y.Doc,
  threadId: string,
  origin: unknown = LOCAL_ORIGIN,
): boolean {
  const comments = getCommentsMap(doc);
  if (!comments.has(threadId)) return false;
  doc.transact(() => {
    comments.delete(threadId);
  }, origin);
  return true;
}

export function deleteCommentReply(
  doc: Y.Doc,
  threadId: string,
  replyId: string,
  origin: unknown = LOCAL_ORIGIN,
): boolean {
  const thread = getCommentsMap(doc).get(threadId);
  if (!isRecord(thread) || typeof (thread as { get?: unknown }).get !== "function") return false;
  const replies = (thread as Y.Map<unknown>).get("replies");
  if (
    !isRecord(replies) ||
    typeof (replies as { toArray?: unknown }).toArray !== "function" ||
    typeof (replies as { delete?: unknown }).delete !== "function"
  ) {
    return false;
  }
  const list = replies as unknown as Y.Array<Y.Map<unknown>>;
  const index = list.toArray().findIndex((reply) => reply.get("id") === replyId);
  if (index < 0) return false;
  doc.transact(() => {
    list.delete(index, 1);
  }, origin);
  return true;
}

/** Resolves a thread's anchor to a current world point. */
export function resolveCommentAnchor(
  anchor: CommentAnchor,
  lookup: ElementLookup,
): Point {
  if (anchor.elementId) {
    const element = lookup(anchor.elementId);
    if (element) {
      const bounds = getElementBounds(element, lookup);
      return {
        x: bounds.x + bounds.width / 2 + (anchor.offsetX ?? 0),
        y: bounds.y + bounds.height / 2 + (anchor.offsetY ?? 0),
      };
    }
  }
  return { x: anchor.x, y: anchor.y };
}
