# Architecture

Forma is a pnpm monorepo with four packages and two deployable apps. The
guiding rule is that **canvas logic, coordinated document state and rendering
are separate layers**, each testable on its own.

```
┌──────────────────────────── Browser ────────────────────────────┐
│  Next.js App Router (apps/web)                                  │
│                                                                 │
│  Dashboard / workspaces        Board workspace                  │
│  (Server Components +         ┌──────────────────────────────┐  │
│   client mutations)           │ React-Konva stage (dynamic,  │  │
│                               │ client-only)                 │  │
│                               │  · Grid · Objects · Overlay  │  │
│                               │ Toolbars / dialogs / export  │  │
│                               └──────────────┬───────────────┘  │
│                                              │                  │
│   @forma/canvas-core (pure TS)  ◄────────────┤  Yjs commands    │
│   geometry · schemas · Yjs binding · undo    │  & undo manager  │
│                                              ▼                  │
│   @forma/collaboration (provider, awareness, token helpers)     │
└───────────────┬──────────────────────────────┬──────────────────┘
                │ HTTPS (cookies, REST)        │ WebSocket (JWT)
                ▼                              ▼
┌────────────────────────────┐   ┌────────────────────────────────┐
│ Next.js server             │   │ Collaboration server           │
│ (apps/web route handlers   │   │ (apps/collaboration,           │
│  + server components)      │   │  Hocuspocus v4 + Yjs)          │
│  · Better Auth sessions    │   │  · onAuthenticate (JWT + DB)   │
│  · workspaces/boards/      │   │  · read-only connections       │
│    members REST API        │   │  · awareness relay             │
│  · Zod validation          │   │  · persistence + snapshots     │
│  · access checks           │   │  · periodic revalidation       │
│  · collab token minting    │   │                                │
└──────────────┬─────────────┘   └───────────────┬────────────────┘
               │            @forma/db            │
               └──────────────► PostgreSQL ◄─────┘
                         users · workspaces ·
                         boards · members ·
                         board_documents ·
                         board_snapshots
```

## Packages

| Package | Responsibility | Depends on |
| --- | --- | --- |
| `@forma/shared` | Roles and capability helpers, limits, colours, API DTOs, Zod request schemas | zod |
| `@forma/canvas-core` | Pure canvas engine: geometry/viewport math, element schemas & factories, connectors, fractional z-order, Yjs document commands, local undo manager, selection helpers, SVG export | yjs, zod, fractional-indexing |
| `@forma/collaboration` | Client-side collaboration helpers: collab token sign/verify, stateless protocol messages, awareness parsing/creation, HocuspocusProvider wrapper | @forma/shared, @hocuspocus/provider, yjs, y-protocols, jose |
| `@forma/db` | Drizzle schema, migrations, client factory, access-resolution queries | drizzle-orm, pg, @forma/shared |
| `apps/web` | Next.js 16 App Router UI + REST API (Better Auth, services, canvas UI) | all packages |
| `apps/collaboration` | Hocuspocus server: auth, persistence, connection registry | @forma/db, @forma/collaboration, @forma/canvas-core, @hocuspocus/server |

There is no build step for the internal packages: they export TypeScript
sources, Next transpiles them (`transpilePackages`) and the collaboration
server runs them through `tsx`. This keeps type changes atomic across the
monorepo.

## Web application

### Routing

| Route | Type | Purpose |
| --- | --- | --- |
| `/` | Server Component | Landing page with product preview |
| `/sign-in`, `/sign-up` | Server shell + client form | Better Auth email/password; redirects signed-in users |
| `/dashboard` | Server Component | All accessible boards, workspace navigation, pagination |
| `/workspaces/[workspaceId]` | Server Component | Boards inside one workspace (403 UI if no access) |
| `/boards/[boardId]` | Server Component shell | Full-screen canvas workspace (403/404 UIs) |
| `/api/auth/[...all]` | Route handler | Better Auth endpoints (sign-up, sign-in, session, sign-out) |
| `/api/workspaces`, `/api/workspaces/:id` | Route handlers | List/create/read/rename/delete workspaces |
| `/api/workspaces/:id/members`, `/members/:userId` | Route handlers | List workspace members, add by email / remove (owner only for mutations) |
| `/api/boards`, `/api/boards/:id` | Route handlers | List/create/read/rename/delete boards |
| `/api/boards/:id/collab-token` | Route handler | Mints the short-lived collaboration token |
| `/api/boards/:id/members`, `/members/:userId` | Route handlers | List/invite/change role/remove members |
| `/api/boards/:id/snapshots`, `/:snapshotId` | Route handlers | List version history / decode a snapshot for preview |
| `/api/boards/:id/snapshots/:snapshotId/restore` | Route handler | Prepares a restore (editor+): safety snapshot + snapshot elements |

### Server-side Code Organization

- `src/lib/server/auth.ts` – Better Auth instance (Drizzle adapter, email +
  password, rate limiting) and session helpers.
- `src/lib/server/api.ts` – `ApiError`, consistent `{ error: { code, message,
  details? } }` responses, JSON/query validation helpers, UUID param guard.
- `src/lib/server/guard.ts` – `requireUser(request)` resolves identity from
  the server-validated session cookie only.
- `src/lib/server/board-access.ts` – `requireBoardAccess(db, userId, boardId,
  minRole)` (404 vs 403, role hierarchy).
- `src/features/*/server/service.ts` – domain logic for workspaces, boards and
  board members; `features/members/server/workspace-service.ts` handles
  workspace membership, and `features/boards/server/snapshots.ts` handles
  version-history listing, preview decoding and restore preparation (raw SQL
  for list queries, Drizzle query builder / transactions for writes). Route
  handlers stay thin.
- `src/lib/server/rate-limit.ts` – fixed-window limiter backed by the shared
  `rate_limits` Postgres table (single atomic upsert per request), applied to
  token minting (60/min per user+board) and invites (30/min per user, shared
  across board and workspace invites). Better Auth applies its own limits to
  auth endpoints (custom rules: 20/min for sign-in/sign-up per IP).
- `src/lib/board-cache.ts` – client-side IndexedDB cache of each opened
  board's Yjs document, scoped per user+board; debounced writes, flush on
  hide/unmount, cleared on sign-out or when access is revoked.
- All API failures use the same envelope:
  ```json
  { "error": { "code": "FORBIDDEN", "message": "You do not have permission to access this board." } }
  ```
  Internal errors are logged server-side and returned as a generic
  `INTERNAL_ERROR` 500.

### Canvas workspace UI

`BoardWorkspace` (client) is rendered with `key={board.id}` and owns:

- the Yjs `Y.Doc` and the local `UndoManager` (`useBoardConnection`),
- the Hocuspocus provider connection, awareness/presence publishing, and all
  transitions mirrored into a per-board Zustand UI store,
- keyboard shortcuts (`useKeyboardShortcuts`).

**State boundaries**

| State | Where it lives | Why |
| --- | --- | --- |
| Elements | Yjs `elements` map | Shared, persistent, conflict-free |
| Selection, active tool, text editing id, viewport, clipboard, drafts | Zustand store (`features/canvas/store.ts`) | Purely local UI; excluded from history and persistence |
| Connection status, scope, save state, presence | Zustand store, fed by provider callbacks | Ephemeral |
| Board title, members, roles, workspace metadata | PostgreSQL via REST | Authoritative relational data |

`BoardRuntimeProvider` exposes `{ doc, history, awareness, notifyLocalEdit,
publishCursor }` to canvas components. Local mutations go through
`features/canvas/actions.ts` or call `canvas-core` commands directly with the
shared `LOCAL_ORIGIN`.

**Rendering (React-Konva)**

- The container measures itself with `ResizeObserver` and fills the area below
  the top bar. Konva is loaded client-only (`next/dynamic` with `ssr: false`).
- Three Konva layers:
  1. **Grid** – one custom `Shape` drawing dots in screen space, spaced
     adaptively with zoom.
  2. **Objects** – a single `Group` transformed by the viewport
     (`x/y/scaleX/scaleY`), containing `ElementsLayer` and the `Transformer`.
     Objects keep world coordinates; zooming never rewrites element positions.
  3. **Overlay** – the same viewport transform, used for creation previews,
     the marquee, connector drafts and freehand strokes.
- Remote cursors and the text editor overlay are DOM elements positioned from
  world coordinates via `worldToScreen`, so they stay crisp and cheap.
- **Per-element subscriptions.** `ElementsLayer` keeps an ordered id list plus
  an id→element lookup cache updated from `observeDeep` events (only changed
  keys are re-read). Each `ElementNode`/`ConnectorNode` subscribes to its own
  Y.Map with `useSyncExternalStore`, so moving or restyling an element
  re-renders only that group. Connector nodes additionally re-render on a
  shared revision so they follow attached shapes. `ElementsLayer` itself is
  memoised and unaffected by drafts or viewport changes.
- **Node geometry.** Every box element renders as a Konva `Group` positioned
  at the box centre with `offsetX/offsetY = half size`. Rotation therefore
  happens around the centre, matching `canvas-core` bounds math. The
  transformer scales the group; on `transformend` the scale is folded back
  into `width`/`height` (and freehand points/text height are adjusted), the
  node scale resets to 1, and a single validated patch is committed.
- **Interactions** are handled with a small gesture state machine
  (`pan`, `move`, `marquee`, `create`, `connector`, `pen`) fed by Konva
  pointer events plus window-level `mouseup`/`touchend` listeners so gestures
  finish cleanly outside the canvas. Drag/move updates Konva nodes
  imperatively for zero-latency feedback and commits absolute positions to
  Yjs every ~70 ms and on release (one undo step per gesture).
- **Text editing** overlays a textarea at the element's screen box (rotated to
  match). The underlying Konva text is hidden while editing; edits commit
  throttled and on blur/Escape/Ctrl+Enter. Global shortcuts ignore events from
  inputs, textareas and contenteditable elements, and while `editingId` is
  set.
- **Tools:** select, hand/pan, rectangle, ellipse, diamond, sticky note, text,
  connector, freehand pen. Click-to-create uses default sizes; drag-to-create
  uses a preview and minimum size. Connectors snap to shapes (cursor tool
  starts on a shape, release on another shape or empty canvas) and preview
  their resolved anchors.
- **Context toolbar** (appears when editable elements are selected): fill and
  stroke palettes, stroke width/style, font size, bring to front / send to
  back, duplicate, delete. **Zoom controls:** zoom in/out around the viewport
  centre, reset zoom to 100 %, fit content (all elements with padding), reset
  view.
- **Shortcuts:** Space+drag pan, Ctrl/Cmd+Z undo, Ctrl/Cmd+Shift+Z / Ctrl+Y
  redo, Delete/Backspace delete, Escape exit tool/selection, Ctrl/Cmd+A select
  all, Ctrl/Cmd+C/V copy/paste, Ctrl/Cmd+D duplicate, arrow-key nudging
  (Shift = 10), `V H R O D S T C P` tool switches.
- **Export:** PNG is rendered offscreen with the same `ElementContent` Konva
  components (no UI chrome) using an offscreen React root, sized to content
  bounds + 40 px padding, at a pixel ratio up to 2 (capped at 8192 px). Empty
  boards export a clean 800×600 image. SVG is produced by a pure serializer in
  `canvas-core/export/svg.ts` covering every element type (including wrapped
  text and arrowheads).
- **Share dialog:** lists members (owners first; workspace owner flagged
  "Workspace owner"), invite by email with editor/viewer selector, role
  selector and remove button for owners, copy board link. Non-owners see a
  read-only view. All mutations go through the members API and reload the
  list.
- **Version history dialog** (Top bar → History): lists auto-saved snapshots
  newest first with timestamp/version, previews a snapshot as a type
  breakdown of its elements, and lets editors/owners restore it after an
  inline confirmation. Restore fetches the snapshot elements from the API and
  applies them with `replaceElements` in one local transaction (undoable,
  synced live); viewers can browse and preview but not restore.
- **Workspace members dialog** (workspace page → Members): lists workspace
  members; the workspace owner can add existing users by email and remove
  members. Workspace members can view the list but cannot change it.
- **Offline cache:** opening a board merges the last cached Yjs state from
  IndexedDB with a non-local origin; edits update the cache (debounced 400 ms,
  flushed on page hide/unmount). Failed auth for revoked/missing boards clears
  the cached copy; sign-out clears all cached boards.
- **Resilience UI:** route-level `error.tsx` boundaries (root, app shell,
  board workspace) show a retry + back-to-dashboard fallback with the error
  digest; `global-error.tsx` covers root layout failures. `loading.tsx`
  skeletons cover dashboard/workspace pages and the board workspace.

### Authentication

Better Auth with email/password and database sessions (httpOnly cookie).
`(app)/layout.tsx` validates the session on the server for every protected
page; layout shells re-check and pass the user down. API routes use
`requireUser(request)` and never accept a user id from the client. The
collaboration server never trusts the browser either (see
`docs/collaboration.md` §3).

## Collaboration server

`apps/collaboration` is a standalone Node process built on Hocuspocus v4:

- `src/server.ts` – entry point: loads env, creates the DB pool, listens,
  starts periodic retry of failed stores, graceful shutdown on SIGINT/SIGTERM.
- `src/auth/authenticate.ts` – token verification + DB access resolution +
  read-only decision.
- `src/persistence/persistence.ts` – load/store protocol with advisory lock,
  merge-before-write, snapshots and pruning.
- `src/rooms/revalidation.ts` – connection registry that re-checks access every
  15 s and closes sessions whose role changed or was revoked.
- `src/rooms/collabServer.ts` – wires Hocuspocus hooks and exposes a handle
  used by both the entry point and integration tests.

## Testing strategy

- **Unit** (Vitest): `canvas-core` geometry/schemas/engine/history/export and
  500-element scenarios; `shared` schemas/roles; `collaboration` tokens,
  protocol and awareness; web helpers (node transform, path simplification,
  store) and React Testing Library tests for the auth forms, tool palette and
  remote cursor overlay.
- **Integration** (Vitest, real PostgreSQL): route handlers invoked with real
  Better Auth sessions (27 tests covering workspaces, boards, sharing,
  workspace membership and version history), shared rate limiter (1 test),
  schema/migration/constraint tests (7 tests), collaboration server over real
  WebSockets (15 tests).
- **End-to-end** (Playwright, Chromium in GitHub Actions): registration →
  board creation → shapes/sticky/text/connector/editing → reload persistence →
  PNG/SVG export → rename; two-context collaboration (presence, cursors, live
  creation and moves); access control (denied → viewer → editor → removed);
  disconnect/reconnect convergence. Persistence is asserted against Postgres
  directly and through the canvas UI.

## Environment notes and limitations

- Next.js runs in **webpack mode** (`next dev --webpack`, `next build
  --webpack`) because Turbopack has no native bindings for Android/Termux;
  webpack works on every platform including Vercel.
- Playwright's Chromium binary is not available on Android/Termux, so E2E
  tests are executed in CI; unit, integration and production builds run
  locally on the device.
- Rate limiting uses the shared `rate_limits` Postgres table, so it holds
  across multiple web instances (if the database is unavailable the limiter
  fails open and logs the error).
- One collaboration server instance is assumed for awareness fan-out; database
  writes are already safe across instances.
