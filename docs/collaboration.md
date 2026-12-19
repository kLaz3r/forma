# Collaboration Architecture

Forma's real-time collaboration is built on **Yjs** (CRDT document state) and
**Hocuspocus v4** (WebSocket transport, awareness relay, persistence hooks).
This document explains the document model, collaborative text and comments,
undo semantics, authentication (accounts and guests), permission enforcement,
multi-instance synchronisation, persistence, snapshots, offline caching and
failure handling.

## 1. Document model

Each board is one Yjs `Y.Doc`. Shared types:

| Key | Type | Purpose |
| --- | --- | --- |
| `elements` | `Y.Map<Y.Map<unknown>>` | Canvas objects keyed by stable element id |
| `comments` | `Y.Map<Y.Map<unknown>>` | Comment threads/replies anchored to elements or world points |
| `meta` | `Y.Map<unknown>` | Document metadata (`schemaVersion`) |

Each element is its **own nested `Y.Map`** so concurrent edits to different
fields of the same object merge instead of overwriting. For example, one user
moves a shape (`x`/`y`) while another changes `style.fill`: both survive.

```text
elements (Y.Map)
 ├── "k3j9x..." (Y.Map)
 │    ├── type: "sticky"
 │    ├── x, y, width, height, rotation
 │    ├── z: "a0V"                    ← fractional z-order key
 │    ├── style: { fill, stroke, ... } (plain JSON value)
 │    ├── groupId? / frameId? / containerId? / locked? / hidden? / name?
 │    └── text: Y.Text("Ship it")     ← collaborative text
 └── "m2p8q..." (Y.Map)
      ├── type: "connector"
      ├── start / end: { elementId, x, y, anchor? }
      ├── routing: straight | elbow | curved
      └── label: Y.Text(...)
comments (Y.Map)
 └── "threadId" (Y.Map)
      ├── authorId / authorName / body / createdAt
      ├── anchor: { elementId | null, x, y, offsetX?, offsetY? }
      ├── resolved / resolvedBy / resolvedByName / resolvedAt
      └── replies: Y.Array<Y.Map>
meta (Y.Map)
 └── schemaVersion
```

Key design points:

- **Stacking order** is a fractional-index string `z` per element
  (`fractional-indexing`), not a shared `Y.Array`. Reordering is a single-key
  write and never conflicts with concurrent inserts; ties break deterministically
  by id.
- **Connectors** reference elements by id (`start.elementId`, `end.elementId`)
  with fallback coordinates; endpoints resolve from attached bounds at render
  time, so connectors follow moved/resized shapes. Deleting an element
  cascade-deletes attached connectors in the same transaction. Connectors carry
  routing (`straight`/`elbow`/`curved`), label, markers/arrows and style.
- **Images** store only `assetId`, natural size, geometry/style and crop.
  Bytes live in private Vercel Blob or local disk, never in Yjs.
- **Text** is a collaborative `Y.Text` (`engine/collaborative-text.ts`,
  `ensureElementYText`, `updateElementText`) in the element's Y.Map. Multiple
  users can edit the same text concurrently; the in-place editor synchronises
  local/remote deltas and remote caret positions via awareness. Legacy string
  values remain readable.
- **Comments** live in `comments` (not `elements`) so they don't interfere with
  canvas selection/z-order. Anchors store a fallback world point and optional
  offset from an attached element's center so pins follow elements. Bodies are
  capped (2 000 chars) and parsed defensively.
- **Layers/hierarchy:** `group` selection/movement uses shared `groupId`;
  frames use `frameId` and geometric containment; text inside a shape stores
  `containerId` (host shape id) + shared `groupId` so it stays centered and
  grouped. Group/frame/container expansion is implemented in
  `packages/canvas-core/src/engine/hierarchy.ts`.
- **Tagged union, validated on read:** Zod schemas per element type and a
  discriminated union (`CanvasElement`). Every read from a Y.Map goes through
  `readElementFromYMap`, which validates and returns `null` for corrupt records
  instead of crashing the board.
- **Board titles and permissions stay in PostgreSQL.** Yjs only holds canvas
  content and comments.
- **Presence is ephemeral:** names, colors, cursors, selections and text caret
  travel over Yjs Awareness only and are never written to the document or DB.

Element limits enforced by schemas: text ≤ 10 000 chars, sticky ≤ 5 000 chars,
freehand ≤ 40 000 coordinates, connector labels ≤ 500 chars, comment bodies
≤ 2 000 chars, layer names ≤ 120 chars, bounded coordinates/sizes, images ≤ 10 MB
(validated server-side with `sharp`).

### Client write path

Local edits go through typed commands in `packages/canvas-core`
(`createElement`, `patchElement`, `moveElements`, `deleteElements`,
`changeZOrder`, `alignElements`, `distributeElements`, `createTextElementInShape`,
`groupElements`, `assignElementsToFrame`, clipboard helpers, comments helpers,
…). Each command:

1. validates the resulting element against its schema,
2. writes only changed keys inside a single Yjs transaction,
3. uses the shared `LOCAL_ORIGIN` origin.

The server accepts binary Yjs updates (it cannot cheaply field-validate them),
so it enforces payload limits, read-only connections and token/invite/upload
rate limits, while typed commands and defensive read validation protect the
document.

## 2. Undo / redo

`createLocalHistory(doc)` creates a `Y.UndoManager` scoped to the `elements`
map and tracking **only** `LOCAL_ORIGIN` transactions:

- Remote updates arrive with the provider origin and never enter local undo.
- Applying a remote edit to the same field means Yjs won't overwrite newer
  remote values on undo.
- Gestures call `stopCapturing()` at start/end; drag commits throttle (~70 ms)
  but group into one undo step per gesture.
- **Superseded-step protection:** if the top undo entry's insertions are all
  dead/superseded by a collaborator, it is consumed as a no-op instead of
  cascading into the previous step (which could delete an element the user
  created earlier). Covered by tests in `packages/canvas-core/tests/history.test.ts`.
- Selection, viewport and text-editor focus are UI state and not in history.
- Text edits commit live while typing and on blur/Escape/Ctrl+Enter within one
  gesture.
- Snapshot restore uses `replaceElements` in one local-origin transaction, so
  it is undoable and syncs like any other edit.

## 3. Connection authentication

The WebSocket server runs on its own origin, so the web app's session cookie is
not relied on there. Instead, the web app mints a short-lived board-scoped JWT.

```mermaid
sequenceDiagram
  participant Browser
  participant Web as Web API
  participant Collab as Collaboration server
  participant DB as PostgreSQL
  loop Every (re)connect
    Browser->>Web: POST /api/boards/:id/collab-token (cookie)
    Web->>Web: Resolve principal (session user OR guest cookie)
    Web->>DB: resolveBoardAccess / resolveGuestBoardAccess
    DB-->>Web: role or no access
    Web-->>Browser: 60s HS256 JWT (sub, boardId, profile, kind, guestLinkId?)
  end
  Browser->>Collab: WSS connect + Hocuspocus auth message (token)
  Collab->>Collab: verify signature/issuer/audience/expiry, boardId match
  Collab->>DB: re-read access (user membership or guest link)
  DB-->>Collab: role (owner/editor/viewer) or null
  Collab-->>Browser: Authenticated (read-write or readonly)
  Collab->>Collab: load/create document, sync Yjs + awareness
```

### Token claims

Minted with `COLLAB_JWT_SECRET` (HS256, issuer `forma-web`, audience
`forma-collab`, 60 s TTL):

| Claim | Meaning |
| --- | --- |
| `sub` | Account user id, or guest id for guest sessions |
| `boardId` | Board UUID the token is valid for |
| `name`, `email`, `avatarUrl` | Profile used for awareness/presence (guest email empty) |
| `kind` | `user` or `guest` (optional for legacy tokens) |
| `guestLinkId` | Present for guests; identifies the `board_invite_links` row to re-check |
| `iss`, `aud`, `iat`, `exp` | Standard JWT claims |

The token intentionally carries **no role**: permissions are always re-read
from the database on connect and during revalidation.

For guest connections (`kind: "guest"`):

1. `POST /api/guests/join` (or `/api/guests/boards`) issues a signed, httpOnly,
   board-scoped cookie (`forma_guest_<boardId>`) after validating the guest
   link.
2. `POST /api/boards/:id/collab-token` re-validates that link and mints a token
   with `kind: "guest"` and `guestLinkId`.
3. `onAuthenticate` calls `resolveGuestBoardAccess(db, guestLinkId, boardId)`:
   link must exist, be `kind='guest'`, unexpired, and its role (`editor`,
   `viewer`, or private owner link for guest-started boards) determines
   read-write vs read-only. The guest link is re-checked on every revalidation,
   so revoking/expiring it closes open connections and rejects reconnect.

### Read-only enforcement

Hocuspocus v4 blocks mutations from read-only connections natively:
`SyncStep2` updates are only acknowledged if contained in the server snapshot
(otherwise `SyncStatus(false)`), and `Update` messages from read-only
connections are rejected. Viewers still receive document updates and awareness.
The client UI also hides editing tools when authenticated scope is `readonly`
and shows a **View only** indicator.

### Permission changes while connected

- `ConnectionRegistry` tracks every connection and re-checks access every 15 s
  (`COLLAB_REVALIDATE_INTERVAL_MS`).
- The web app publishes affected board ids on Postgres channel
  `forma_collab_invalidation` after member/role/board/invite-link/workspace
  changes. The collaboration relay list enforces immediate revalidation via
  `registry.revalidateBoard(boardId)`.
- When access is gone or role changes, the server closes the Hocuspocus session
  (`connection.close({ code: 4403, reason })`). A Hocuspocus `CLOSE` message
  only detaches the provider without closing the socket, so
  `createBoardConnection` listens for `onClose`, emits `onServerClose`, and
  reconnects the socket. Reconnect fetches a fresh token, reruns
  `onAuthenticate`, and either reconnects with the new role or receives
  `forbidden`/`access-revoked`, which shows an "Access changed" overlay.
- Transient database errors during revalidation keep connections alive.
- Guest link revocation also publishes invalidation, closing guest connections
  immediately; expiry is enforced by DB checks in the periodic sweep/next
  request.

### Collab authentication error reasons

`CollabAuthError` sends client-safe reasons: `invalid-token`, `token-expired`,
`board-mismatch`, `forbidden`, `unknown-board`, plus access-change close reasons
`access-revoked` / `access-changed`. The provider surfaces them to the UI store.

## 4. Multi-instance sync relay (Postgres LISTEN/NOTIFY)

When the collaboration server runs as a Vercel Function, multiple instances may
serve connections for the same board. Persistence merge-before-write prevents
lost writes, but clients on different instances also need each other's live
document and awareness updates. `PostgresSyncRelay`
(`apps/collaboration/src/rooms/syncRelay.ts`) provides this without an extra
service:

```mermaid
sequenceDiagram
  participant A as Client A
  participant S1 as Collab instance 1
  participant DB as PostgreSQL
  participant S2 as Collab instance 2
  participant B as Client B
  A->>S1: Yjs update (connection origin)
  S1->>S1: apply/broadcast locally
  S1-->>DB: pg_notify('forma_collab_sync', inline payload)
  DB-->>S2: LISTEN notification (origin instance id included)
  S2->>S2: ignore own origin; apply update to live doc with origin {source:'redis'}
  S2-->>B: broadcast live update
  Note over S1,S2: awareness updates use the same channel;<br/>updates > 5 KB are stored in collab_sync_events and notified by id
```

Details:

- **Payload transport:** notifications are capped at 8 kB by PostgreSQL. Small
  updates (`≤ 5 000` bytes raw) are base64-encoded inline in a JSON notification.
  Larger updates/awareness snapshots are inserted into `collab_sync_events` and
  the notification carries only the event id/origin; receiving instances read
  the row. Rows older than 5 minutes are pruned periodically.
- **Origins:** each server instance generates a random `instanceId`; its own
  notifications are ignored to prevent echo loops. Relayed updates are applied
  with Hocuspocus's `{ source: "redis" }` origin, which broadcasts to local
  connections and skips persistence hooks/store scheduling and never re-publishes
  through `onChange`/`onAwarenessUpdate`.
- **Awareness:** `onAwarenessUpdate` encodes changed client ids and publishes
  them; relayed updates use `applyAwarenessUpdate(..., { source: "redis" })` so
  Hocuspocus treats them as from another instance and broadcasts to local
  clients, including explicit removals when clients disconnect.
- **Invalidation:** the same listener connection listens on
  `forma_collab_invalidation` and calls the connection registry for immediate
  revalidation.
- **Listener connection:** uses a direct (non-pooler) Postgres connection
  (`DATABASE_URL_UNPOOLED` on Vercel, falling back to `DATABASE_URL`) because
  `LISTEN` requires a persistent session; it reconnects automatically with a
  short delay on errors. The web app still uses the pooled connection for REST
  and `pg_notify`.
- **No relay for unloaded documents:** if an instance isn't holding a board
  document in memory, incoming notifications are ignored; when a client later
  connects, the document is loaded from `board_documents` (which receives
  debounced persisted state). Persistence merge-before-write keeps all stored
  updates consistent.

## 5. Persistence and snapshots

Persistence lives in `apps/collaboration/src/persistence/persistence.ts` and is
wired through Hocuspocus `onLoadDocument` / `onStoreDocument`.

### Hocuspocus v4 behaviour used

- Each updated document schedules a debounced `onStoreDocument` (`debounce`,
  `maxDebounce`) under a per-document save mutex so stores never overlap in one
  process.
- `unloadImmediately: true` forces a pending debounced store immediately when
  the last connection closes.
- Failed stores remain in memory in `failedStores` and are retried by
  `retryFailedStores()` (called every `COLLAB_RETRY_FAILED_STORES_MS`, default
  5 s). `server.destroy()` flushes pending stores on shutdown.
- These guarantees are per process; cross-instance consistency uses the store
  protocol below + the sync relay.

### Store protocol

`storeBoardDocument(db, boardId, liveDocument)` runs one PostgreSQL transaction:

1. `pg_advisory_xact_lock(hashtext(boardId))` serialises writers per board
   across all instances.
2. If the board row no longer exists, return `null` (nothing written; registry
   disconnects clients).
3. Read stored `board_documents.state` and `version`; if absent, seed an empty
   Yjs document row.
4. **Merge before write:** `Y.applyUpdate(liveDocument, storedState)` merges
   anything persisted by another writer into the live document. Yjs updates are
   commutative/idempotent; the merge origin skips store hooks to avoid loops.
5. Encode full state (`Y.encodeStateAsUpdate`), write it with
   `version = previous + 1`, touch `boards.updated_at` and the board's
   `workspaces.updated_at` (so dashboard recency reflects canvas edits).
6. Snapshot policy: create a row in `board_snapshots` when there is no snapshot
   yet, when `version % COLLAB_SNAPSHOT_EVERY === 0` (default 25), or when the
   newest snapshot is older than `COLLAB_SNAPSHOT_INTERVAL_MS` (default 5 min);
   prune beyond `COLLAB_SNAPSHOT_RETENTION` (default 20) in one batched delete.

After a successful store, the server broadcasts a stateless message
`{ type: "persisted", version, at }` to that instance's document connections
(`document.broadcastStateless`); it never enters Yjs. The UI uses it to switch
the save pill to **Saved**.

```mermaid
sequenceDiagram
  participant Client
  participant H as Hocuspocus instance
  participant DB as PostgreSQL
  Client->>H: Document update
  H->>H: Broadcast + schedule debounced store (1.5s, max 8s)
  H->>DB: BEGIN; advisory_xact_lock(boardId)
  H->>DB: SELECT state, version
  H->>H: applyUpdate(live, stored, persistence origin)
  H->>H: encodeStateAsUpdate(live)
  H->>DB: UPDATE board_documents version+1; touch board/workspace
  H->>DB: INSERT snapshot if due; prune old snapshots
  DB-->>H: COMMIT
  H-->>Client: Stateless {type:"persisted", version, at}
```

Other details:

- `onLoadDocument` reads `board_documents.state`, applies it with the
  persistence origin, then ensures `meta.schemaVersion`.
- Defaults: debounce 1.5 s (`COLLAB_PERSIST_DEBOUNCE_MS`), max 8 s
  (`COLLAB_PERSIST_MAX_DEBOUNCE_MS`), retry 5 s, snapshot every 25 versions /
  5 min, retention 20, max payload 1.5 MB.
- **Crash window:** a hard crash can lose up to one debounce window (≤ 1.5 s) of
  edits for active boards; snapshots are recovery points. An append-only update
  log is a future improvement.
- **Version history / restore:** `GET /api/boards/:id/snapshots` lists metadata;
  `GET .../:snapshotId` decodes elements for preview (requires viewer). Restore
  (`POST .../:snapshotId/restore`, editor/owner) takes the same per-board
  advisory lock, saves the current persisted state as a safety snapshot first
  (same retention), and returns the snapshot's validated elements; the client
  applies them with `replaceElements` in a single `LOCAL_ORIGIN` transaction.
  Restore therefore syncs live, persists normally and is undoable.
- **Board deletion:** if a board is deleted mid-session, persistence returns
  null; invalidation closes connections and registry removes them.

## 6. Client connection lifecycle

`packages/collaboration/src/provider/provider.ts` wraps HocuspocusProvider;
`apps/web/src/features/canvas/hooks/use-board-connection.ts` wires it to the UI.

```mermaid
stateDiagram-v2
  [*] --> connecting
  connecting --> connected: authenticated + synced
  connected --> disconnected: network drop
  disconnected --> connecting: provider reconnect / Retry now
  connected --> connected: server CLOSE (role/access changed)<br/>socket reconnect with fresh token
  connecting --> auth_failed: invalid-token / token-expired / forbidden
  auth_failed --> connecting: user retry (fresh token)
  auth_failed --> [*]: access revoked -> cache cleared + overlay
  connected --> [*]: leave / unmount
```

- `getToken` is always a function → every (re)connect requests a fresh 60 s
  token from the web API.
- The board workspace keeps a per-user offline copy in IndexedDB
  (`apps/web/src/lib/board-cache.ts`, database `forma-board-cache`): cached state
  merges into the live doc on mount with a non-local origin (no undo step),
  updates debounce 400 ms and flush on page hide/unmount, LRU evicts beyond 50
  entries / 20 MB, and cache is cleared when the server reports revoked/missing
  access or on sign-out.
- Provider callbacks forward status (`connecting`/`connected`/`disconnected`),
  sync flag, authenticated scope (`read-write`/`readonly`), unsynced changes,
  persisted acks, presence entries and server close/auth failures into the
  Zustand store. The top bar pill, offline overlay, error banners and command
  palette retry expose save/sync/offline state; `runtime.retryConnection()`
  flushes the cache and forces reconnect/fresh token.
- Presence entries are parsed defensively (`parseAwarenessState`), excluding
  malformed states and the local client. Cursor updates come from stage pointer
  moves, throttled via `requestAnimationFrame`, stored as world coordinates,
  and rendered in a DOM overlay (`RemoteCursors`) that does not touch Konva or
  Yjs. Selection ids and text caret positions use awareness similarly.
- On a Hocuspocus server `CLOSE` (role change/revocation), `createBoardConnection`
  schedules a reconnect with a fresh token as described in §3.

## 7. Failure modes and behaviour

| Failure | What happens |
| --- | --- |
| Token expired during reconnect | `getToken` requests a fresh token before each connect; if server rejects `token-expired`, UI shows sync error and retry. |
| `COLLAB_JWT_SECRET` mismatch or wrong URL | Server rejects with `invalid-token`; check secrets and `NEXT_PUBLIC_COLLAB_URL` (must be same `wss://.../api/collab`). |
| Network drop | Provider reconnects automatically; offline edits stay in IndexedDB and merge on sync; status shows Offline/Connecting. |
| Server closes connection due role change | Provider reconnects with fresh token and re-authenticates; viewer/editor scope updates or access-revoked overlay appears. |
| Guest link revoked/expired | HTTP requests return 403; open WebSockets close on invalidation/revalidation; reconnect is rejected; guest UI shows access ended. |
| Collaboration instance crash | Other instances keep serving via DB; clients reconnect; up to ≤1.5 s of unpersisted edits may be lost if not yet stored, snapshots provide recovery. |
| Persistence store failure | Hocuspocus keeps document in memory and retries every 5 s; save pill shows error if unresolved. |
| Board deleted while open | Persistence returns null, notifications close connections; clients see "board no longer available". |
| Offline cache unavailable (private mode) | Board still works online; UI surfaces `offlineStorageError` banner. |
| Multiple instances for same board | Postgres relay broadcasts updates/awareness between instances; persistence merge prevents lost writes. |

## 8. Configuration reference

| Env var | Default | Used by |
| --- | --- | --- |
| `COLLAB_JWT_SECRET` | required (≥16 chars) | Web guest cookies + collab tokens; collab verification |
| `DATABASE_URL` | required | Web + collab DB pool |
| `DATABASE_URL_UNPOOLED` | falls back to `DATABASE_URL` | Collab relay LISTEN connection (use direct/unpooled on Neon) |
| `NEXT_PUBLIC_COLLAB_URL` | `ws://localhost:1234` | Browser WebSocket URL (`wss://.../api/collab` on Vercel) |
| `COLLAB_PORT`, `COLLAB_HOST` | `1234`, `0.0.0.0` | Container/local server listen address |
| `COLLAB_REVALIDATE_INTERVAL_MS` | `15000` | Periodic access revalidation |
| `COLLAB_PERSIST_DEBOUNCE_MS` | `1500` | Store debounce |
| `COLLAB_PERSIST_MAX_DEBOUNCE_MS` | `8000` | Max debounce under continuous edits |
| `COLLAB_SNAPSHOT_EVERY` | `25` | Snapshot version interval |
| `COLLAB_SNAPSHOT_INTERVAL_MS` | `300000` | Snapshot time interval |
| `COLLAB_SNAPSHOT_RETENTION` | `20` | Snapshots kept per board |
| `COLLAB_MAX_PAYLOAD_BYTES` | `1500000` | Max WebSocket message size |
| `COLLAB_RETRY_FAILED_STORES_MS` | `5000` | Failed store retry interval |
| `COLLAB_CONNECTION_TIMEOUT_MS` | `30000` | Hocuspocus connection timeout |

## 9. Testing summary

- `packages/canvas-core` (129 tests): geometry/viewport, schemas/factories,
  connectors/routing/labels, images, text formatting, layers/lock/hide,
  align/distribute, engine commands, undo/redo across replicas, clipboard,
  comments/text-in-shape, hierarchy, z-order, SVG export, 500-element scale.
- `packages/collaboration` (14 tests): token sign/verify (tamper, expiry, wrong
  secret, guest claims), stateless messages, awareness guards.
- `apps/collaboration` integration (17 tests, real PostgreSQL + real
  HocuspocusProvider over WebSockets): authentication matrix including guest
  links and revocation/expiry, live multi-client sync and concurrent field
  merges, viewer read-only rejection, awareness propagation/cleanup, persisted
  acks/reload, snapshot policy/pruning, merge-before-write, deleted-board
  handling, role demotion/removal revalidation, reconnect with while-offline
  edits.
- Web integration (49 tests) and unit tests (55) cover APIs, templates, guest
  boards/links, invitations, invite links, assets, snapshots, offline cache and
  UI logic. E2E (4 Playwright specs) cover workflow, live collaboration, access
  control and reconnection convergence.
