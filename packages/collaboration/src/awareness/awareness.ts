import { presenceColorFor, type AwarenessState, type PresenceUser } from "@forma/shared";

export const AWARENESS_USER_FIELD = "user";
export const AWARENESS_CURSOR_FIELD = "cursor";
export const AWARENESS_SELECTION_FIELD = "selection";
export const AWARENESS_TEXT_CURSOR_FIELD = "textCursor";

const MAX_SELECTION_IDS = 2_000;
const MAX_TEXT_OFFSET = 1_000_000;

export function createPresenceUser(input: {
  id: string;
  name: string;
  avatarUrl: string | null;
}): PresenceUser {
  return {
    id: input.id,
    name: input.name.slice(0, 80),
    color: presenceColorFor(input.id),
    avatarUrl: input.avatarUrl,
  };
}

export function createAwarenessState(user: PresenceUser): AwarenessState {
  return { user, cursor: null, selection: [] };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Validates untrusted awareness payloads coming from other clients. */
export function parseAwarenessState(value: unknown): AwarenessState | null {
  if (!isRecord(value)) return null;
  const user = value.user;
  if (!isRecord(user)) return null;
  if (
    typeof user.id !== "string" ||
    typeof user.name !== "string" ||
    typeof user.color !== "string"
  ) {
    return null;
  }
  const avatarUrl = typeof user.avatarUrl === "string" ? user.avatarUrl : null;

  let cursor: AwarenessState["cursor"] = null;
  if (isRecord(value.cursor)) {
    const { x, y } = value.cursor;
    if (typeof x === "number" && typeof y === "number" && Number.isFinite(x) && Number.isFinite(y)) {
      cursor = { x, y };
    }
  }

  let selection: string[] = [];
  if (Array.isArray(value.selection)) {
    selection = value.selection
      .filter((id): id is string => typeof id === "string" && id.length <= 64)
      .slice(0, MAX_SELECTION_IDS);
  }

  let textCursor: AwarenessState["textCursor"];
  if (isRecord(value.textCursor)) {
    const { elementId, anchor, head } = value.textCursor;
    if (
      typeof elementId === "string" &&
      elementId.length > 0 &&
      typeof anchor === "number" &&
      Number.isFinite(anchor) &&
      typeof head === "number" &&
      Number.isFinite(head)
    ) {
      const clampOffset = (offset: number) =>
        Math.max(0, Math.min(MAX_TEXT_OFFSET, Math.floor(offset)));
      textCursor = {
        elementId: elementId.slice(0, 64),
        anchor: clampOffset(anchor),
        head: clampOffset(head),
      };
    }
  }

  return {
    user: {
      id: user.id.slice(0, 128),
      name: user.name.slice(0, 80),
      color: user.color.slice(0, 32),
      avatarUrl,
    },
    cursor,
    selection,
    ...(textCursor ? { textCursor } : {}),
  };
}

export interface PresenceEntry {
  clientId: number;
  state: AwarenessState;
}

/** Parses and filters the awareness states of connected clients. */
export function collectPresence(
  states: Iterable<[number, unknown]>,
  options: { excludeClientId?: number | null } = {},
): PresenceEntry[] {
  const entries: PresenceEntry[] = [];
  for (const [clientId, raw] of states) {
    if (options.excludeClientId != null && clientId === options.excludeClientId) continue;
    const state = parseAwarenessState(raw);
    if (state) entries.push({ clientId, state });
  }
  entries.sort((a, b) => a.clientId - b.clientId);
  return entries;
}