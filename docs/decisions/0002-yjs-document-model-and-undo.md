# ADR 0002: Yjs document model, fractional z-order and local-only undo

## Status
Accepted (MVP)

## Context
Multiple people edit the same board simultaneously. Requirements: concurrent
changes must not silently overwrite unrelated changes, undo must not revert a
collaborator's edits, presence must stay ephemeral, and the canvas engine
should be testable without React or the network.

## Decision
- One Yjs document per board with `elements: Y.Map<Y.Map<unknown>>`: each
  element is its own nested `Y.Map`, so edits to different fields of the same
  object (move + restyle) merge cleanly.
- Element data is validated through Zod discriminated-union schemas in
  `canvas-core` on every read; invalid records are skipped instead of crashing
  the board.
- Stacking order uses a fractional-index string `z` field per element instead
  of a shared `Y.Array`, so reordering is a single-key write and does not
  conflict with concurrent inserts.
- Connectors store attached element ids plus fallback world coordinates and
  resolve endpoints from live element bounds at render time; deleting an
  element cascade-deletes attached connectors in the same transaction.
- Awareness carries presence (user, cursor, selection); it is never written to
  the document or database.
- Local edits use a dedicated `LOCAL_ORIGIN` symbol. `createLocalHistory`
  creates a `Y.UndoManager` scoped to the elements map with only that origin
  tracked. Gestures call `stopCapturing()` at start/end; drag commits are
  throttled and grouped.
- **Superseded undo steps are consumed as no-ops** rather than letting Yjs
  cascade into the previous step (which could delete an element the user
  created earlier after a collaborator moved it). This relies on inspecting
  undo stack entries (`insertions` / `deletions` delete sets) from pinned Yjs
  13.6.33, covered by tests.
- **Update (post-MVP):** text and connector labels are now stored as
  collaborative `Y.Text` values (legacy plain strings remain readable), so
  concurrent typing in the same text converges character-wise; the in-place
  editor also exchanges caret positions via awareness. Comments live in a
  separate `comments` map. Text inside shapes adds optional `containerId` plus
  shared `groupId` so the text stays centered/grouped with its host shape.

## Consequences
- Different-field concurrent edits merge; same-field concurrent edits resolve
  last-writer-wins per field (e.g. both dragging the same object), which is
  expected CRDT behaviour.
- The undo wrapper touches semi-internal Yjs structures. The dependency is
  pinned and tests cover the behaviour; re-verify on Yjs upgrades.
- Presence costs no Yjs document updates, persistence writes or canvas
  re-renders.
- Adding relation fields (`groupId`, `frameId`, `containerId`) requires
  clipboard/component remapping and cleanup when the referenced element is
  deleted; covered by hierarchy/history tests.
