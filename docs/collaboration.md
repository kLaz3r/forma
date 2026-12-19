# Collaboration architecture

Forma's real-time collaboration is built on **Yjs** (CRDT document state) and
**Hocuspocus v4** (WebSocket transport, awareness relay, persistence hooks).
This document explains the document model, undo semantics, authentication,
permission enforcement and the persistence protocol.

## 1. Document model

Each board is one Yjs document. Shared types:

| Type | Key | Purpose |
| --- | --- | --- |
| `Y.Map<Y.Map<unknown>>` | `elements` | Canvas objects keyed by stable element id |
| `Y.Map<unknown>` | `meta` | Document metadata (`schemaVersion`) |

Each element is stored as its **own nested `Y.Map`** so that concurrent edits
to different fields of the same object merge instead of overwriting each
other. For example, while one collaborator changes `x`/`y` (moving), another
can change `style.fill`: both writes touch different keys of the same nested
map and both survive.

```
elements (Y.Map)
 └── "k3j9x..." (Y.Map)
      ├── type: "sticky"
      ├── x, y, width, height, rotation
      ├── z: "a0V"                  ← fractional z-order key
      ├── style: { fill, stroke, ... }   (plain JSON value)
      └── text: "Ship it"
```

- **Stacking order** is a fractional-index string `z` on each element
  (`fractional-indexing`), not a shared `Y.Array`. Reordering one element is a
  single-key write, so it never conflicts with concurrent inserts elsewhere in
  the stack. Ties are broken deterministically by element id.
- **Connectors** reference other elements by id (`start.elementId`,
  `end.elementId`), with stored `x`/`y` coordinates as a fallback. Their world
  endpoints are resolved at render time from the attached element's bounds, so
  they follow shapes as they move. Connectors also carry `routing`
  (`straight`/`elbow`/`curved`), optional `label`, arrow toggles and style.
  Deleting an element cascade-deletes attached connectors in the same
  transaction.
- **Images** are elements of type `image` carrying only `assetId`, natural
  dimensions and geometry/style — image bytes are never stored in Yjs. Asset
  metadata lives in the `assets` table and bytes live in Vercel Blob or local
  storage.
- **Styles and layers:** every element has a validated `style` object
  (including colour, opacity, font size/weight/style/decoration/alignment) and
  optional `name`, `locked`, `hidden` fields.
- **Tagged union, validated on read.** `packages/canvas-core` defines a Zod
  schema per element type and a discriminated union (`CanvasElement`). Every
  read from a Y.Map goes through `readElementFromYMap`, which validates and
  returns `null` for corrupt/invalid records instead of crashing the board.
- **Board titles stay in Postgres.** The Yjs document only holds canvas
  content; metadata and permissions live in relational tables.
- **Presence is ephemeral.** Names, colours, cursors and selection travel over
  Yjs Awareness only. Awareness is never written to the document or database;
  remote selection ids are rendered as coloured outlines.

Element limits (enforced by the schemas): text ≤ 10 000 chars, sticky text
≤ 5 000 chars, ≤ 40 000 freehand coordinates, connector labels ≤ 500 chars,
layer names ≤ 120 chars, bounded coordinates/sizes and image assets ≤ 10 MB
(validated server-side with `sharp`).

### Client write path

All local edits go through typed commands in `packages/canvas-core`
(`createElement`, `patchElement`, `moveElements`, `deleteElements`,
`changeZOrder`, `alignElements`, `distributeElements`, clipboard helpers, …).
Each command:

1. validates the resulting element against its schema,
2. writes only the changed keys inside a single Yjs transaction,
3. uses the shared `LOCAL_ORIGIN` transaction origin.

The collaboration server accepts binary Yjs updates, which cannot be
field-validated cheaply on the server; therefore the server enforces payload
size (`websocketOptions.maxPayload`), read-only connections, and rate limits
on token minting/invites, while the typed command layer and defensive read
validation protect the document itself.

## 2. Undo / redo

`createLocalHistory(doc)` creates a `Y.UndoManager` scoped to the `elements`
map and tracking **only** `LOCAL_ORIGIN` transactions:

- Remote updates arrive with the provider's origin and are never tracked, so
  undo only reverts the local user's own changes.
- Applying a remote change to the same *field* means Yjs will not overwrite
  the newer remote value on undo (Yjs's "never overwrite remote map changes"
  behaviour).
- Gestures are grouped with `stopCapturing()` at gesture start/end. Dragging
  commits throttled updates every ~70 ms as one undo step.
- **Superseded-step protection.** Yjs's undo manager, when an undo step has
  been completely superseded by a collaborator's newer edit, silently skips to
  the *previous* stack entry. Pressing undo once after someone else moved the
  element you just moved could otherwise undo your earlier creation and
  delete the element for everyone. `createLocalHistory` therefore inspects the
  top undo entry first: if none of its insertions are alive (directly or via a
  redo clone) and none of its deleted map entries are restorable, that entry
  is consumed as a no-op. A second undo press is required to reach earlier
  actions.
- Selection, viewport and text-editor focus are UI state and are not part of
  history. Text edits are committed while typing (throttled) and on blur, all
  within one undo step.

Tests: `packages/canvas-core/tests/history.test.ts` covers create/patch/move/
delete undo/redo, gesture grouping, remote style edits surviving local undo,
upstream map overwrites, and remote-only changes not entering the local stack.

## 3. Connection authentication

The WebSocket server runs as a separate service on its own origin, so the web
app's session cookie is not sent to it. Instead:

1. The browser calls `POST /api/boards/:id/collab-token` on the web app.
   The route requires a valid Better Auth session, resolves the caller's
   effective board role from Postgres (`resolveBoardAccess`) and mints a
   **short-lived (60 s), board-scoped HS256 JWT** (`COLLAB_JWT_SECRET`,
   issuer `forma-web`, audience `forma-collab`). The token carries `sub`
   (user id), `boardId`, `name`, `email`, `avatarUrl` (**no role**).
2. The provider passes a `getToken` function to Hocuspocus, so every
   (re)connect fetches a fresh token.
3. In Hocuspocus `onAuthenticate`, the collaboration server:
   - validates the board name is a UUID and verifies the token signature,
     issuer, audience and expiry;
   - rejects if the token's `boardId` differs from the requested document;
   - re-reads access from the database (`resolveBoardAccess`), so the client
     cannot assert its own board id, role or identity;
   - sets `connectionConfig.readOnly = true` for viewers;
   - returns a `ConnectionContext` (`userId`, `boardId`, `role`, profile).
4. Guest connections use the same token flow with `kind: "guest"` and a
   `guestLinkId` claim minted after validating the guest session cookie. In
   `onAuthenticate` the collaboration server verifies the link still exists,
   is unexpired and is a guest link (`resolveGuestBoardAccess`), derives the
   role from the link row (editor/owner = read-write, viewer = read-only), and
   records `guestLinkId` on the connection context. Revalidation re-checks the
   guest link instead of `board_members`, so revoking/expiring a link closes
   guest connections and rejects reconnects.
5. Failures throw a `CollabAuthError` with a client-safe reason
   (`invalid-token`, `token-expired`, `board-mismatch`, `forbidden`,
   `unknown-board`). The provider surfaces `onAuthenticationFailed`.

### Read-only enforcement

Hocuspocus v4 natively blocks document mutations from read-only connections:
for `SyncStep2` updates it only acknowledges updates already contained in the
server snapshot (otherwise replies `SyncStatus(false)`), and `Update`
messages from read-only connections are rejected. Viewers still receive
updates and awareness. The UI additionally hides editing tools when the
authenticated scope is `readonly`.

### Permission changes while connected

Membership/roles are checked at connect time, then re-checked for every open
connection by `ConnectionRegistry` every 15 s (`COLLAB_REVALIDATE_INTERVAL_MS`).
In addition, the web app publishes affected board ids on the Postgres channel
`forma_collab_invalidation` after member/role/board/workspace changes; the
collaboration server listens on a dedicated connection and calls
`registry.revalidateBoard(boardId)` immediately, closing affected connections
without waiting for the periodic sweep. If access is gone or the role changed,
the server closes the Hocuspocus session (`connection.close({ code: 4403,
reason })`). A Hocuspocus `CLOSE`
message only detaches the provider without closing the socket, so
`createBoardConnection` listens for `onClose`, emits `onServerClose`, and
reconnects the socket. The reconnect requests a fresh token, re-runs
`onAuthenticate`, and the client ends up with the new permissions, or an
explicit `forbidden` failure, which shows an "Access changed" overlay instead
of silently leaving the board stale. Transient database errors during
revalidation keep connections alive.

## 4. Persistence

Persistence is implemented in `apps/collaboration/src/persistence/persistence.ts`
and wired through Hocuspocus's `onLoadDocument` / `onStoreDocument` hooks.

### Hocuspocus v4 guarantees (investigated before implementation)

- Each updated document schedules a debounced `onStoreDocument` call
  (`debounce`, `maxDebounce`), executed inside a per-document `saveMutex` so
  stores for one document never overlap in a process.
- When the last connection closes with a pending debounced store,
  `unloadImmediately: true` forces that store to run immediately before the
  document unloads.
- If `onStoreDocument` throws, the document stays in memory and the payload is
  kept in `failedStores`; `retryFailedStores()` retries it (the server calls
  this every 5 s). On shutdown, `server.destroy()` flushes pending stores.
- These guarantees are **per process**. With multiple collaboration server
  instances, two processes could hold divergent documents for the same board
  and write full snapshots over each other.

### Our store protocol

`storeBoardDocument(db, boardId, liveDocument)` runs one Postgres transaction:

1. `pg_advisory_xact_lock(hashtext(boardId))` serialises writers per board
   across all instances.
2. If the board row no longer exists, return `null` (nothing is written; the
   registry will disconnect clients).
3. Read the currently stored state and version. If no `board_documents` row
   exists, seed it with an empty Yjs document.
4. **Merge before write:** `Y.applyUpdate(liveDocument, storedState)` merges
   anything persisted by another writer into the live document. Yjs updates
   are commutative and idempotent, so this never loses writes and is a no-op
   for state the live document already has. The merge uses a
   `{ source: "local", skipStoreHooks: true }` origin so it does not schedule
   another store.
5. Encode the full state (`Y.encodeStateAsUpdate`), write it with
   `version = previous + 1`, and touch `boards.updated_at` plus the board's
   `workspaces.updated_at`; dashboard "last updated" and workspace ordering
   reflect canvas edits, not only renames.
6. Snapshot policy: create a row in `board_snapshots` when there is no
   snapshot yet, when `version % COLLAB_SNAPSHOT_EVERY === 0` (default 25),
   or when the newest snapshot is older than `COLLAB_SNAPSHOT_INTERVAL_MS`
   (default 5 min). Snapshots beyond `COLLAB_SNAPSHOT_RETENTION` (default 20)
   are pruned in one batched delete in the same transaction.

After a successful store, the server broadcasts a **stateless** message
`{ type: "persisted", version, at }` to the document's connections
(`document.broadcastStateless`). It never enters the Yjs document; the UI uses
it to switch the save indicator from "Saving…" to "Saved".

Other details:

- `onLoadDocument` reads `board_documents.state` and applies it with the
  persistence origin, then ensures `meta.schemaVersion` exists.
- Writes are debounced 1.5 s (`COLLAB_PERSIST_DEBOUNCE_MS`) with a maximum
  delay of 8 s under continuous editing.
- **Crash window:** a hard crash can lose the last debounce window (≤ 1.5 s of
  edits) per active board. Snapshots provide recovery points; using an
  append-only update log would narrow this window and is listed as a post-MVP
  improvement.
- **Single instance:** the plan is one collaboration server instance. The
  advisory lock + merge-before-write makes full-state writes safe even if two
  instances write concurrently, but Yjs presence/awareness is not shared
  between instances (that would require Hocuspocus Redis extensions).
- **Version history / restore:** the web API lists snapshot metadata and
  decodes a snapshot for preview (`GET /api/boards/:id/snapshots[/:snapshotId]`).
  Restoring (`POST …/:snapshotId/restore`, editors/owners) takes the same
  per-board advisory lock as persistence, saves the current persisted document
  as a safety snapshot and returns the snapshot's validated elements; the
  client applies them with `replaceElements` in a single `LOCAL_ORIGIN`
  transaction. That makes restore an ordinary CRDT edit: it
  syncs to all collaborators, persists through the normal path and can be
  undone with Ctrl/Cmd+Z. Because only element content is replaced (not raw
  Yjs state), elements created after the snapshot are deleted and ones removed
  since are recreated.

## 5. Client connection lifecycle

`packages/collaboration/src/provider/provider.ts` wraps HocuspocusProvider:

- `getToken` is always a function → fresh token per connect.
- The board workspace keeps a per-user offline copy in IndexedDB
  (`apps/web/src/lib/board-cache.ts`): cached state is merged into the live
  document on mount with a non-local origin (no undo step), updates are
  debounced and flushed on page hide/unmount, least-recently-used boards are
  evicted beyond 50 entries / 20 MB, and the cached copy is deleted when the
  server reports revoked access / a missing board or on sign-out.
- Status callbacks (`connecting` / `connected` / `disconnected`), sync state,
  authenticated scope (`read-write` / `readonly`), unsynced-change counts,
  persisted acknowledgements and presence entries are forwarded to the canvas
  store. The store tracks `unsyncedChanges`, `lastSyncedAt`, `syncError` and
  `offlineStorageError`; the top bar pill, connection overlay, error banner and
  command palette expose offline state, counts and manual retry
  (`runtime.retryConnection()`, which flushes the local cache and forces a fresh
  provider reconnect/token request).
- On a server `CLOSE` message the socket is reconnected (see §3).
- Presence entries are parsed defensively (`parseAwarenessState`), excluding
  malformed states and the local client.
- Cursors are published from the stage's pointer-move handler, throttled with
  `requestAnimationFrame`, and written as world coordinates so they project
  correctly through any viewport. Cursor updates never touch the document, so
  they cause no Yjs updates, no persistence, and no canvas re-renders
  (`RemoteCursors` is a DOM overlay subscribing only to presence/viewport).

## 6. Testing summary

- `packages/canvas-core` (72 tests): geometry, viewport zoom-at-cursor math,
  schemas/factories, connectors/routing/labels, images, text formatting,
  layers/lock/hide, align/distribute, engine commands, undo/redo across
  replicas, clipboard, z-order, SVG export (opacity, hidden elements, images,
  labels), 500-element scenarios.
- `packages/collaboration` (12 tests): token signing/verification (tamper,
  expiry, wrong secret), stateless messages, awareness guards.
- `apps/collaboration` integration (15 tests, real Postgres + real
  HocuspocusProvider over `ws`): authentication matrix (forged/expired/
  mismatched/outsider/workspace member/missing board), live multi-client sync
  and concurrent field merges, viewer read-only rejection, awareness
  propagation and cleanup, persisted acknowledgements and reload, snapshot
  policy/pruning, merge-before-write, deleted-board handling, role
  demotion/removal revalidation, reconnect after disconnect with edits made
  while offline.
- Web integration (39 tests) covers invite links, previews, dashboard
  discovery filters/favourites/archive/duplicate/move, templates and private
  image upload/serving; web unit (40 tests) covers UI helpers, templates,
  offline cache, dashboard URL filters and canvas UI.
- End-to-end (`apps/web/e2e`, 4 specs): two browser contexts covering presence,
  cursors, object creation/move propagation, tool retention, access control
  roles, workflow persistence/exports and reconnect convergence (runs in
  GitHub Actions; see README for the Termux limitation).
