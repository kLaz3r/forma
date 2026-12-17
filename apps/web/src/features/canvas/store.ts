"use client";

import { create } from "zustand";
import type { CanvasElement, Viewport } from "@forma/canvas-core";
import type { PresenceEntry } from "@forma/collaboration/awareness";
import type { AccessScope, TransportStatus } from "@forma/collaboration/provider";
import type { PresenceUser } from "@forma/shared";

export const CANVAS_TOOLS = [
  "select",
  "hand",
  "rectangle",
  "ellipse",
  "diamond",
  "sticky",
  "text",
  "connector",
  "pen",
] as const;
export type Tool = (typeof CANVAS_TOOLS)[number];

export type SaveState = "saved" | "saving" | "offline";

export interface CanvasUiState {
  tool: Tool;
  viewport: Viewport;
  stageSize: { width: number; height: number };
  selection: ReadonlySet<string>;
  editingId: string | null;
  /** Authoritative edit permission (server role, refined by the collab scope). */
  canEdit: boolean;
  /** Set when the collaboration server rejects/revokes access mid-session. */
  accessRevoked: string | null;
  /** Board role from the page load — used for management UI (share dialog). */
  boardRole: "owner" | "editor" | "viewer";
  status: TransportStatus;
  synced: boolean;
  scope: AccessScope | null;
  saveState: SaveState;
  persistedVersion: number | null;
  presence: PresenceEntry[];
  selfUser: PresenceUser | null;
  canUndo: boolean;
  canRedo: boolean;
  clipboard: CanvasElement[];
  pasteCount: number;
  spaceDown: boolean;
  /** Bumped whenever the element set/order changes (transformer re-attach). */
  elementsVersion: number;

  setTool: (tool: Tool) => void;
  setViewport: (viewport: Viewport) => void;
  setStageSize: (size: { width: number; height: number }) => void;
  setSelection: (ids: Iterable<string>) => void;
  clearSelection: () => void;
  toggleSelected: (id: string) => void;
  setEditingId: (id: string | null) => void;
  setCanEdit: (canEdit: boolean) => void;
  setAccessRevoked: (message: string | null) => void;
  setBoardRole: (role: "owner" | "editor" | "viewer") => void;
  setStatus: (status: TransportStatus) => void;
  setSynced: (synced: boolean) => void;
  setScope: (scope: AccessScope | null) => void;
  setSaveState: (state: SaveState) => void;
  setPersistedVersion: (version: number) => void;
  setPresence: (entries: PresenceEntry[]) => void;
  setSelfUser: (user: PresenceUser | null) => void;
  setHistoryState: (canUndo: boolean, canRedo: boolean) => void;
  setClipboard: (items: CanvasElement[]) => void;
  bumpPasteCount: () => void;
  setSpaceDown: (down: boolean) => void;
  bumpElementsVersion: () => void;
  reset: () => void;
}

const INITIAL = {
  tool: "select" as Tool,
  viewport: { x: 0, y: 0, scale: 1 } as Viewport,
  stageSize: { width: 0, height: 0 },
  selection: new Set<string>() as ReadonlySet<string>,
  editingId: null as string | null,
  canEdit: false,
  accessRevoked: null as string | null,
  boardRole: "viewer" as const,
  status: "connecting" as TransportStatus,
  synced: false,
  scope: null as AccessScope | null,
  saveState: "saved" as SaveState,
  persistedVersion: null as number | null,
  presence: [] as PresenceEntry[],
  selfUser: null as PresenceUser | null,
  canUndo: false,
  canRedo: false,
  clipboard: [] as CanvasElement[],
  pasteCount: 0,
  spaceDown: false,
  elementsVersion: 0,
};

export const useCanvasStore = create<CanvasUiState>()((set, get) => ({
  ...INITIAL,
  setTool: (tool) => {
    const state = get();
    if (!state.canEdit && tool !== "select" && tool !== "hand") return;
    set({ tool, editingId: tool === "select" ? state.editingId : null });
  },
  setViewport: (viewport) => set({ viewport }),
  setStageSize: (stageSize) => {
    const current = get().stageSize;
    if (current.width === stageSize.width && current.height === stageSize.height) return;
    set({ stageSize });
  },
  setSelection: (ids) => {
    const next = new Set(ids);
    const current = get().selection;
    if (next.size === current.size && [...next].every((id) => current.has(id))) return;
    set({ selection: next });
  },
  clearSelection: () => {
    if (get().selection.size === 0) return;
    set({ selection: new Set<string>() });
  },
  toggleSelected: (id) => {
    const next = new Set(get().selection);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    set({ selection: next });
  },
  setEditingId: (editingId) => set({ editingId }),
  setCanEdit: (canEdit) => set({ canEdit }),
  setAccessRevoked: (accessRevoked) => set({ accessRevoked }),
  setBoardRole: (boardRole) => set({ boardRole }),
  setStatus: (status) => set({ status }),
  setSynced: (synced) => set({ synced }),
  setScope: (scope) => set({ scope }),
  setSaveState: (saveState) => {
    if (get().saveState === saveState) return;
    set({ saveState });
  },
  setPersistedVersion: (persistedVersion) => set({ persistedVersion }),
  setPresence: (presence) => set({ presence }),
  setSelfUser: (selfUser) => set({ selfUser }),
  setHistoryState: (canUndo, canRedo) => {
    const state = get();
    if (state.canUndo === canUndo && state.canRedo === canRedo) return;
    set({ canUndo, canRedo });
  },
  setClipboard: (clipboard) => set({ clipboard, pasteCount: 0 }),
  bumpPasteCount: () => set({ pasteCount: get().pasteCount + 1 }),
  setSpaceDown: (spaceDown) => {
    if (get().spaceDown === spaceDown) return;
    set({ spaceDown });
  },
  bumpElementsVersion: () => set({ elementsVersion: get().elementsVersion + 1 }),
  // Keeps the measured stage size: the canvas child effect may have already
  // measured it before the parent connection effect runs on mount.
  reset: () =>
    set((state) => ({ ...INITIAL, selection: new Set<string>(), stageSize: state.stageSize })),
}));
