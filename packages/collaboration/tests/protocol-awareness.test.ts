import * as Y from "yjs";
import { describe, expect, it } from "vitest";
import {
  collectPresence,
  createAwarenessState,
  createEmptyDocumentState,
  createPresenceUser,
  decodePersistedMessage,
  encodePersistedMessage,
  parseAwarenessState,
  publishPresence,
} from "../src";
import { Awareness } from "y-protocols/awareness";

describe("document protocol helpers", () => {
  it("creates an empty document state that can be applied", () => {
    const state = createEmptyDocumentState();
    const doc = new Y.Doc();
    Y.applyUpdate(doc, state);
    expect(doc.getMap("elements").size).toBe(0);
  });

  it("round-trips persisted stateless messages", () => {
    const payload = encodePersistedMessage(7, 123456);
    expect(decodePersistedMessage(payload)).toEqual({ type: "persisted", version: 7, at: 123456 });
    expect(decodePersistedMessage("not json")).toBeNull();
    expect(decodePersistedMessage(JSON.stringify({ type: "other" }))).toBeNull();
    expect(decodePersistedMessage(JSON.stringify({ type: "persisted", version: "7" }))).toBeNull();
  });
});

describe("awareness state helpers", () => {
  it("builds deterministic presence users", () => {
    const user = createPresenceUser({ id: "user-1", name: "Ada", avatarUrl: null });
    expect(user.color).toMatch(/^#[0-9A-F]{6}$/i);
    expect(createAwarenessState(user)).toEqual({ user, cursor: null, selection: [] });
  });

  it("validates untrusted awareness payloads", () => {
    const user = createPresenceUser({ id: "u1", name: "Ada", avatarUrl: null });
    expect(parseAwarenessState({ user, cursor: { x: 1, y: 2 }, selection: ["a", 5, "b"] })).toEqual({
      user,
      cursor: { x: 1, y: 2 },
      selection: ["a", "b"],
    });
    expect(parseAwarenessState(null)).toBeNull();
    expect(parseAwarenessState({ user: { id: "u1" } })).toBeNull();
    expect(parseAwarenessState({ user, cursor: { x: Number.NaN, y: 1 }, selection: "nope" })).toEqual({
      user,
      cursor: null,
      selection: [],
    });
    expect(
      parseAwarenessState({
        user,
        cursor: null,
        selection: [],
        textCursor: { elementId: "text-1", anchor: 2, head: 5 },
      }),
    ).toEqual({
      user,
      cursor: null,
      selection: [],
      textCursor: { elementId: "text-1", anchor: 2, head: 5 },
    });
    expect(
      parseAwarenessState({
        user,
        cursor: null,
        selection: [],
        textCursor: { elementId: "", anchor: "no", head: -1 },
      }),
    ).toEqual({ user, cursor: null, selection: [] });
  });

  it("filters the local client and sorts presence entries", () => {
    const a = createPresenceUser({ id: "a", name: "A", avatarUrl: null });
    const b = createPresenceUser({ id: "b", name: "B", avatarUrl: null });
    const entries = collectPresence(
      [
        [5, { user: b, cursor: null, selection: [] }],
        [2, { user: a, cursor: { x: 0, y: 0 }, selection: [] }],
        [9, { garbage: true }],
      ],
      { excludeClientId: 5 },
    );
    expect(entries.map((entry) => entry.clientId)).toEqual([2]);
    expect(entries[0]?.state.user.id).toBe("a");
  });

  it("publishes presence fields into a local awareness instance", () => {
    const awareness = new Awareness(new Y.Doc());
    const user = createPresenceUser({ id: "u1", name: "Ada", avatarUrl: null });
    awareness.setLocalStateField("user", user);
    publishPresence(awareness, { cursor: { x: 10, y: 20 } });
    publishPresence(awareness, { selection: ["el-1"] });
    expect(awareness.getLocalState()).toMatchObject({
      user,
      cursor: { x: 10, y: 20 },
      selection: ["el-1"],
    });
    publishPresence(null, { cursor: { x: 1, y: 1 } }); // no-op
    awareness.destroy();
  });
});
