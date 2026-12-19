"use client";

import { create } from "zustand";
import type { CanvasElement, CommentAnchor, Viewport } from "@forma/canvas-core";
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
  "frame",
  "comment",
] as const;
export type Tool = (typeof CANVAS_TOOLS)[number];

export type SaveState = "saved" | "saving" | "offline" | "error";

/** World-space spacing used when snap-to-grid is enabled. */
export const SNAP_GRID_SIZE = 24;

export const SKETCH_RENDERING_STORAGE_KEY = "forma-sketch-rendering";

function readStoredSketchRendering(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(SKETCH_RENDERING_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

export interface CanvasUiState {
  tool: Tool;
  viewport: Viewport;
  stageSize: { width: number; height: number };
  selection: ReadonlySet<string>;
  editingId: string | null;
  /** Image element currently in crop mode, if any. */
  croppingId: string | null;
  /** Authoritative edit permission (server role, refined by the collab scope). */
  canEdit: boolean;
  /** Set when the collaboration server rejects/revokes access mid-session. */
  accessRevoked: string | null;
  /** Board role from the page load, used for management UI (share dialog). */
  boardRole: "owner" | "editor" | "viewer";
  /** True when the session belongs to an unauthenticated guest invite link. */
  isGuest: boolean;
  status: TransportStatus;
  synced: boolean;
  scope: AccessScope | null;
  saveState: SaveState;
  persistedVersion: number | null;
  /** Number of local document updates not yet acknowledged by the sync server. */
  unsyncedChanges: number;
  /** Epoch ms of the last server persistence acknowledgement. */
  lastSyncedAt: number | null;
  /** Human-readable failure from authentication, connection or persistence. */
  syncError: string | null;
  /** Set when the local IndexedDB offline cache cannot be read or written. */
  offlineStorageError: string | null;
  presence: PresenceEntry[];
  selfUser: PresenceUser | null;
  canUndo: boolean;
  canRedo: boolean;
  clipboard: CanvasElement[];
  pasteCount: number;
  spaceDown: boolean;
  snapToGrid: boolean;
  /** Render shapes and connectors with a hand-drawn sketch style. */
  sketchRendering: boolean;
  searchOpen: boolean;
  saveComponentOpen: boolean;
  /** Pending comment anchor being composed on the canvas. */
  commentDraft: CommentAnchor | null;
  /** Comment thread currently open in the thread popover. */
  activeCommentId: string | null;
  /** Bumped whenever the element set/order changes (transformer re-attach). */
  elementsVersion: number;

  setTool: (tool: Tool) => void;
  setViewport: (viewport: Viewport) => void;
  setStageSize: (size: { width: number; height: number }) => void;
  setSelection: (ids: Iterable<string>) => void;
  clearSelection: () => void;
  toggleSelected: (id: string) => void;
  setEditingId: (id: string | null) => void;
  setCroppingId: (id: string | null) => void;
  setCanEdit: (canEdit: boolean) => void;
  setAccessRevoked: (message: string | null) => void;
  setBoardRole: (role: "owner" | "editor" | "viewer") => void;
  setIsGuest: (isGuest: boolean) => void;
  setStatus: (status: TransportStatus) => void;
  setSynced: (synced: boolean) => void;
  setScope: (scope: AccessScope | null) => void;
  setSaveState: (state: SaveState) => void;
  setPersistedVersion: (version: number) => void;
  setUnsyncedChanges: (count: number) => void;
  setLastSyncedAt: (timestamp: number | null) => void;
  setSyncError: (message: string | null) => void;
  setOfflineStorageError: (message: string | null) => void;
  setPresence: (entries: PresenceEntry[]) => void;
  setSelfUser: (user: PresenceUser | null) => void;
  setHistoryState: (canUndo: boolean, canRedo: boolean) => void;
  setClipboard: (items: CanvasElement[]) => void;
  bumpPasteCount: () => void;
  setSpaceDown: (down: boolean) => void;
  setSnapToGrid: (snap: boolean) => void;
  setSketchRendering: (sketch: boolean) => void;
  setSearchOpen: (open: boolean) => void;
  setSaveComponentOpen: (open: boolean) => void;
  setCommentDraft: (anchor: CommentAnchor | null) => void;
  setActiveCommentId: (id: string | null) => void;
  bumpElementsVersion: () => void;
  reset: () => void;
}

const INITIAL = {
  tool: "select" as Tool,
  viewport: { x: 0, y: 0, scale: 1 } as Viewport,
  stageSize: { width: 0, height: 0 },
  selection: new Set<string>() as ReadonlySet<string>,
  editingId: null as string | null,
  croppingId: null as string | null,
  canEdit: false,
  accessRevoked: null as string | null,
  boardRole: "viewer" as const,
  isGuest: false,
  status: "connecting" as TransportStatus,
  synced: false,
  scope: null as AccessScope | null,
  saveState: "saved" as SaveState,
  persistedVersion: null as number | null,
  unsyncedChanges: 0,
  lastSyncedAt: null as number | null,
  syncError: null as string | null,
  offlineStorageError: null as string | null,
  presence: [] as PresenceEntry[],
  selfUser: null as PresenceUser | null,
  canUndo: false,
  canRedo: false,
  clipboard: [] as CanvasElement[],
  pasteCount: 0,
  spaceDown: false,
  snapToGrid: false,
  sketchRendering: false,
  searchOpen: false,
  saveComponentOpen: false,
  commentDraft: null as CommentAnchor | null,
  activeCommentId: null as string | null,
  elementsVersion: 0,
};

export const useCanvasStore = create<CanvasUiState>()((set, get) => ({
  ...INITIAL,
  sketchRendering: typeof window !== "undefined" ? readStoredSketchRendering() : false,
  setTool: (tool) => {
    const state = get();
    if (!state.canEdit && tool !== "select" && tool !== "hand" && tool !== "comment") return;
    set({
      tool,
      editingId: tool === "select" ? state.editingId : null,
      croppingId: tool === "select" ? state.croppingId : null,
    });
  },
  setViewport: (viewport) => set({ viewport }),
  setStageSize: (stageSize) => {
    const current = get().stageSize;
    if (current.width === stageSize.width && current.height === stageSize.height) return;
    set({ stageSize });
  },
  setSelection: (ids) => {
    const next = new Set(ids);
    const state = get();
    const current = state.selection;
    if (next.size === current.size && [...next].every((id) => current.has(id))) return;
    set({
      selection: next,
      croppingId: state.croppingId && next.has(state.croppingId) ? state.croppingId : null,
    });
  },
  clearSelection: () => {
    const state = get();
    if (state.selection.size === 0 && state.croppingId === null) return;
    set({ selection: new Set<string>(), croppingId: null });
  },
  toggleSelected: (id) => {
    const next = new Set(get().selection);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    set({ selection: next });
  },
  setEditingId: (editingId) =>
    set(editingId ? { editingId, croppingId: null } : { editingId }),
  setCroppingId: (croppingId) => {
    if (get().croppingId === croppingId) return;
    set({ croppingId, editingId: croppingId ? null : get().editingId });
  },
  setCanEdit: (canEdit) =>
    set(canEdit ? { canEdit } : { canEdit, croppingId: null, editingId: null }),
  setAccessRevoked: (accessRevoked) => set({ accessRevoked }),
  setBoardRole: (boardRole) => set({ boardRole }),
  setIsGuest: (isGuest) => set({ isGuest }),
  setStatus: (status) => set({ status }),
  setSynced: (synced) => set({ synced }),
  setScope: (scope) => set({ scope }),
  setSaveState: (saveState) => {
    if (get().saveState === saveState) return;
    set({ saveState });
  },
  setPersistedVersion: (persistedVersion) => set({ persistedVersion }),
  setUnsyncedChanges: (unsyncedChanges) => {
    if (get().unsyncedChanges === unsyncedChanges) return;
    set({ unsyncedChanges });
  },
  setLastSyncedAt: (lastSyncedAt) => set({ lastSyncedAt }),
  setSyncError: (syncError) => {
    if (get().syncError === syncError) return;
    set({ syncError });
  },
  setOfflineStorageError: (offlineStorageError) => {
    if (get().offlineStorageError === offlineStorageError) return;
    set({ offlineStorageError });
  },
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
  setSnapToGrid: (snapToGrid) => {
    if (get().snapToGrid === snapToGrid) return;
    set({ snapToGrid });
  },
  setSketchRendering: (sketchRendering) => {
    if (get().sketchRendering === sketchRendering) return;
    try {
      window.localStorage.setItem(SKETCH_RENDERING_STORAGE_KEY, String(sketchRendering));
    } catch {
      // Ignore storage failures; the toggle still applies for this session.
    }
    set({ sketchRendering });
  },
  setSearchOpen: (searchOpen) => {
    if (get().searchOpen === searchOpen) return;
    set({ searchOpen });
  },
  setSaveComponentOpen: (saveComponentOpen) => {
    if (get().saveComponentOpen === saveComponentOpen) return;
    set({ saveComponentOpen });
  },
  setCommentDraft: (commentDraft) => set({ commentDraft }),
  setActiveCommentId: (activeCommentId) => set({ activeCommentId }),
  bumpElementsVersion: () => set({ elementsVersion: get().elementsVersion + 1 }),
  // Keeps the measured stage size: the canvas child effect may have already
  // measured it before the parent connection effect runs on mount.
  reset: () =>
    set((state) => ({
      ...INITIAL,
      sketchRendering: state.sketchRendering || readStoredSketchRendering(),
      selection: new Set<string>(),
      stageSize: state.stageSize,
    })),
}));
