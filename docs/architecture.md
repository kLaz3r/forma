# Architecture

Forma is a pnpm monorepo with four shared packages and two deployable apps. The
guiding rule is that **canvas logic, coordinated document state and rendering
are separate layers**, each testable on its own.

![Forma system architecture](diagrams/system-architecture.svg)

## 1. Runtime at a glance

```mermaid
flowchart LR
  subgraph Browser["Browser"]
    UI["Next.js App Router UI<br/>pages, dialogs, canvas"]
    Core["@forma/canvas-core<br/>pure geometry + Yjs commands"]
    Client["@forma/collaboration<br/>provider + awareness"]
    IDB[("IndexedDB<br/>offline cache")]
    UI --> Core
    UI --> Client
    Client --> IDB
  end

  subgraph Web["Next.js web app (Vercel)"]
    RSC["Server Components<br/>dashboard, board shell"]
    API["Route handlers<br/>REST API"]
    Auth["Better Auth<br/>sessions + users"]
    Guard["Board principal access<br/>user or guest cookie"]
    Services["Domain services<br/>boards, members, invitations,<br/>snapshots, assets, guests"]
    RSC --> Services
    API --> Auth
    API --> Guard
    API --> Services
  end

  subgraph Collab["Collaboration server<br/>Vercel Function or container"]
    Hocus["Hocuspocus v4 + Yjs"]
    CAuth["JWT auth +<br/>revalidation"]
    Persist["Persistence +<br/>snapshots"]
    Relay["Postgres sync relay"]
    Hocus --> CAuth
    Hocus --> Persist
    Hocus --> Relay
  end

  subgraph Data["Backing services"]
    PG[("PostgreSQL")]
    Blob[("Vercel Blob<br/>private images")]
    Email["Resend / email outbox"]
  end

  Client -- "HTTPS REST + cookies" --> API
  Client -- "WSS + short-lived JWT" --> Hocus
  Services --> PG
  Auth --> PG
  Guard --> PG
  Services --> Blob
  Services --> Email
  Persist --> PG
  Relay <--> PG
```

## 2. Monorepo packages

| Package | Responsibility | Depends on |
| --- | --- | --- |
| `@forma/shared` | Roles and capability helpers, limits, colours, DTOs, Zod request schemas, template metadata | zod |
| `@forma/canvas-core` | Pure canvas engine: geometry/viewport math, element schemas & factories, connectors, fractional z-order, Yjs document commands, collaborative text helpers, comments, local undo manager, selection helpers, SVG export | yjs, zod, fractional-indexing |
| `@forma/collaboration` | Client-side collaboration helpers: collab token sign/verify, stateless protocol messages, awareness parsing/creation, HocuspocusProvider wrapper | @forma/shared, @hocuspocus/provider, yjs, y-protocols, jose |
| `@forma/db` | Drizzle schema, committed SQL migrations, client factory, access-resolution queries, migration runner | drizzle-orm, pg, @forma/shared |
| `apps/web` | Next.js 16 App Router UI + REST API (Better Auth, services, canvas UI) | all packages |
| `apps/collaboration` | Hocuspocus server: auth, persistence, connection registry, Postgres relay; also exports a Vercel Node function entrypoint | @forma/db, @forma/collaboration, @forma/canvas-core, @hocuspocus/server |

Internal packages export TypeScript sources directly: Next transpiles them via
`transpilePackages`, the collaboration server runs via `tsx`, and the Vercel
collaboration function is bundled with esbuild (`scripts/build-vercel.mjs`).

```mermaid
graph TD
  shared["@forma/shared"]
  canvas["@forma/canvas-core"]
  collab["@forma/collaboration"]
  db["@forma/db"]
  web["apps/web"]
  server["apps/collaboration"]

  shared --> canvas
  shared --> collab
  shared --> db
  canvas --> collab
  canvas --> web
  collab --> web
  db --> web
  canvas --> server
  collab --> server
  db --> server
  shared --> server
```

## 3. Web application

### 3.1 Routes and pages

| Route | Type | Purpose |
| --- | --- | --- |
| `/` | Server Component | Landing page with animated product preview, features, steps, templates and CTA; template cards deep-link to guest/signed-in board creation |
| `/sign-in`, `/sign-up` | Server shell + client form | Better Auth email/password; redirect signed-in users; `?next=` safe redirect |
| `/dashboard` | Server Component | Accessible boards, URL-synced search/sort/favourites/archive filters, pagination, templates; `?newBoard=<template>` opens the create dialog preselected |
| `/workspaces/[workspaceId]` | Server Component | Boards inside one workspace (403 UI if no access) |
| `/boards/[boardId]` | Server Component shell | Full-screen canvas workspace; supports signed-in members and guest cookies; 403/404/expired-guest UIs |
| `/guest/new` | Server Component shell | Guest board start form with name, title and template picker (`?template=`) |
| `/guest/[token]` | Server Component shell | Guest invite-link join page (name entry, no account) |
| `/invite/[token]` | Server Component shell | Member invite-link acceptance page (sign-in required); redirects guest links to `/guest/:token` |
| `/invitation/[token]` | Server Component shell | Email invitation accept/reject page |
| `/settings` | Server Component shell | Account profile and password settings |
| `/api/*` | Route handlers | REST API, Better Auth proxy, token minting, assets, invitations, guest sessions |

### 3.2 Full REST surface

Route handlers are thin wrappers around domain services:

- **Auth**: `/api/auth/[...all]` (Better Auth).
- **Workspaces**: `/api/workspaces`, `/api/workspaces/:id`, members, invitations.
- **Boards**: `/api/boards`, `/api/boards/:id`, favorite, archive, duplicate,
  move, preview, collab-token.
- **Sharing**: board members, board/workspace invitations, invitation tokens,
  member/guest invite links, `/api/invites/:token`.
- **Canvas data services**: snapshots list/preview/restore, assets
  config/upload/upload-local/finalize/GET, reusable components.
- **Guests**: `/api/guests/boards`, `/api/guests/join`, `/api/guests/leave`.

See [API reference](api.md) for methods, payloads and examples.

### 3.3 Server-side code organisation

| File / folder | Responsibility |
| --- | --- |
| `src/lib/server/auth.ts` | Better Auth instance (Drizzle adapter, email/password, rate limiting), `getSessionUser`, `getServerSessionUser`. |
| `src/lib/server/guest.ts` | Guest session JWT sign/verify, per-board cookie helpers (`forma_guest_<boardId>`), reading guest sessions from requests/headers, joining/leaving helpers. |
| `src/lib/server/board-access.ts` | `BoardActor` = user id or `BoardPrincipal` (user/guest); `requireBoardAccess`, `requirePrincipalBoardAccess`, `requireBoardAccessForActor`, `resolveRequestBoardActor`, `requireRequestBoardAccess`, rate-limit key helper. |
| `src/lib/server/guard.ts` | `requireUser(request)` for account-only endpoints. |
| `src/lib/server/api.ts` | `ApiError`, consistent error envelope, JSON/query validation, UUID guards, `route()` wrapper. |
| `src/lib/server/rate-limit.ts` | Postgres fixed-window limiter (atomic upsert); bounded in-process fallback on DB outage. |
| `src/lib/server/collab-notify.ts` | Publishes board ids on `forma_collab_invalidation` via `pg_notify`. |
| `src/lib/server/asset-storage.ts` | Storage driver selection (Vercel Blob/local), `sharp` validation, read/write/copy/delete of asset bytes. |
| `src/lib/server/email.ts` | Invitation email rendering, Resend delivery or dev logging, `email_notifications` outbox rows. |
| `src/features/*/server/*` | Domain logic: workspaces, boards, templates, filters, previews, snapshots, assets, members, invite links, guest boards, invitations, components. |
| `src/features/canvas/*` | Canvas UI, actions, hooks, store, export, upload/asset helpers. |
| `src/features/*/components/*` | Landing/auth/dashboard/shell/canvas/client UI. |
| `src/lib/board-cache.ts` | IndexedDB per-user+board offline cache (v2, debounced, LRU bounded, clearable). |

All API failures use one envelope; internal errors are logged server-side and
returned as a generic 500:

```json
{ "error": { "code": "FORBIDDEN", "message": "You do not have permission to access this board." } }
```

### 3.4 Request and identity resolution

```mermaid
flowchart TD
  Req["Incoming request"] --> Kind{"Route type?"}
  Kind -- "Account-only<br/>dashboard, settings, manage members" --> User{"Valid Better Auth session?"}
  User -- No --> U401["401 UNAUTHORIZED"]
  User -- Yes --> UserPrincipal["Principal = user"]
  Kind -- "Board-scoped<br/>board GET/PATCH, assets, snapshots, invite links, collab-token" --> Board["Resolve board"]
  Board --> Session{"Valid Better Auth session?"}
  Session -- Yes --> UserPrincipal
  Session -- No --> GuestCookie{"Valid signed guest cookie<br/>for this boardId?"}
  GuestCookie -- No --> G401["401 UNAUTHORIZED"]
  GuestCookie -- Yes --> GuestPrincipal["Principal = guest(linkId, guestId, name)"]
  UserPrincipal --> Access["resolveBoardAccess / resolveGuestBoardAccess"]
  GuestPrincipal --> Access
  Access -- "Board missing" --> R404["404 NOT_FOUND"]
  Access -- "No access" --> R403["403 FORBIDDEN"]
  Access -- "Role below minimum" --> R403
  Access -- "Allowed" --> Service["Run service / return data"]
```

Guest access is always derived from the current `board_invite_links` row
(exists, `kind='guest'`, unexpired, role); there is no guest membership row.
`BoardPrincipal` is also accepted by board services (`getBoardDetail`,
`renameBoard`, snapshots, assets) so guest editors/owners work through the same
authorisation code as accounts.

### 3.5 Authentication and guest sessions

- Better Auth email/password with database sessions stored in httpOnly cookies;
  `(app)/layout.tsx` checks the session server-side for protected pages, and
  API routes never accept a user id from the client.
- Guest sessions are short-lived signed JWTs in an httpOnly, `SameSite=Lax`,
  `Secure` (production) cookie named `forma_guest_<boardId>`, issued by
  `POST /api/guests/join` or `POST /api/guests/boards`. The cookie carries
  guest id, board id, link id and display name; it is signed with
  `COLLAB_JWT_SECRET` and has a 30-day lifetime.
- Guests can also start a board: `POST /api/guests/boards` creates a synthetic
  non-login user, workspace, owner membership, template/blank document and a
  private `role='owner'` guest link in one transaction, then issues the guest
  session cookie. Owner links are excluded from link listings and public joins.

### 3.6 Invitations and email flow

```mermaid
sequenceDiagram
  participant Owner
  participant Web as Web API
  participant DB as PostgreSQL
  participant Mail as Resend / log
  participant Invitee
  Owner->>Web: POST /api/boards/:id/invitations {email, role, expiresInDays}
  Web->>DB: insert invitation (SHA-256 token hash, pending, expiry)
  Web->>DB: insert email_notifications (pending)
  Web->>Mail: send email with /invitation/:token link
  Mail-->>Web: sent / failed / logged
  Web->>DB: update email_notifications status
  Web-->>Owner: InvitationCreatedDto (+ raw inviteUrl once)
  Invitee->>Web: GET /invitation/:token or GET /api/invitation-tokens/:token
  Web->>DB: lookup by token hash, check expiry/status
  Invitee->>Web: accept/reject (signed in)
  Web->>DB: update invitation status + create membership if accepted
  Web->>DB: pg_notify -> revalidate open collab connections
```

- Direct board/workspace member invites (`POST .../members`) still add an
  existing registered user immediately; unknown emails get 404 from that
  endpoint and the UI falls back to creating a pending email invitation.
- Invitations store only the token hash; the raw token is returned once on
  create/resend and included in the email link.
- Workspace invitations add the user as workspace `member` (they still need
  explicit board access to open specific boards).

### 3.7 Guest board creation flow

```mermaid
sequenceDiagram
  participant Browser
  participant Web as Next.js Web API
  participant DB as PostgreSQL
  Browser->>Web: POST /api/guests/boards {name, title, template}
  Web->>Web: validate schema, rate limit by IP
  Web->>DB: transaction: synthetic user, workspace, board, owner member, document (template/blank), owner guest link
  DB-->>Web: boardId, linkId
  Web->>Web: sign guest session JWT (guestId, boardId, linkId, name)
  Web-->>Browser: 201 {board, guest} + Set-Cookie forma_guest_<boardId>
  Browser->>Web: GET /boards/:id (cookie)
  Web->>DB: resolveGuestBoardAccess -> owner
  Web-->>Browser: BoardWorkspace with collab URL
```

### 3.8 Image asset pipeline

```mermaid
sequenceDiagram
  participant Browser
  participant Web as Web API
  participant Blob as Vercel Blob (private)
  participant Sharp as sharp validation
  participant DB as PostgreSQL
  Browser->>Web: GET /api/boards/:id/assets/config
  Web-->>Browser: {driver, maxBytes, allowedTypes}
  alt vercel-blob
    Browser->>Web: POST /api/boards/:id/assets/upload (handleUpload body)
    Web-->>Browser: client upload token
    Browser->>Blob: PUT private blob (≤ 10 MB)
    Browser->>Web: POST /api/boards/:id/assets/finalize {pathname}
    Web->>Blob: get bytes
    Web->>Sharp: validate MIME/format/dimensions
    Web->>DB: insert assets row
    Web-->>Browser: 201 AssetDto
  else local
    Browser->>Web: POST /api/boards/:id/assets/upload-local (multipart)
    Web->>Sharp: validate image bytes
    Web->>Web: write .data/uploads/boards/<id>/...
    Web->>DB: insert assets row
    Web-->>Browser: 201 AssetDto
  end
  Browser->>Web: GET /api/assets/:id (+ session or guest cookie)
  Web->>DB: asset -> boardId -> viewer access check
  Web-->>Browser: private image bytes
```

Client-side `prepareImageFile` downsizes/compresses non-GIF images to WebP
(max 2048 px, quality 0.85) before upload. `sharp` validates real bytes (≤ 10 MB,
≤ 50M pixels, allowed formats) on the server. Asset uploads are rate-limited per
principal (60/min). Image elements in Yjs only store `assetId` + geometry/crop.

### 3.9 Canvas workspace architecture

`BoardWorkspace` (client) is mounted with `key={board.id}` and owns:

- the Yjs `Y.Doc` and local `UndoManager` (`useBoardConnection`),
- the Hocuspocus provider connection, awareness/presence publishing, and all
  connection/save state mirrored into a per-board Zustand UI store,
- keyboard shortcuts (`useKeyboardShortcuts`), comments hook, and board UI.

**State boundaries**

| State | Where it lives | Why |
| --- | --- | --- |
| Elements, comments, collaborative text | Yjs maps in the board document | Shared, persistent, conflict-free |
| Selection, active tool, text editing id, viewport, clipboard, drafts, panels | Zustand store (`features/canvas/store.ts`) | Purely local UI; excluded from history and persistence |
| Connection status, scope, save state, unsynced count, presence, self identity | Zustand store fed by provider callbacks | Ephemeral |
| Board title, members, roles, workspace metadata, invitations, assets metadata, components | PostgreSQL via REST | Authoritative relational data |
| Image bytes | Vercel Blob / local disk | Private, large binary outside Yjs |
| Last known document copy | Browser IndexedDB (`lib/board-cache.ts`) | Offline reload + reconnect |

**Rendering (React-Konva)**

- The stage is loaded client-only (`next/dynamic`, `ssr: false`) and measures its
  container with `ResizeObserver`.
- Three Konva layers:
  1. **Grid**: one custom `Shape` drawing dots in screen space with
     zoom-adaptive spacing.
  2. **Objects**: a `Group` transformed by the viewport (`x/y/scaleX/scaleY`)
     containing `ElementsLayer` and `Transformer`. Elements keep world
     coordinates; zoom never rewrites element positions.
  3. **Overlay**: the same viewport transform for creation previews, marquee,
     connector drafts, lens/crop overlays and freehand strokes.
- Remote cursors, remote text presence, comment popovers, markdown-like overlays
  and the in-place text editor are DOM elements positioned via world→screen
  math.
- **Per-element subscriptions:** `ElementsLayer` keeps an ordered id list and
  lookup cache updated from `observeDeep` events. Each `ElementNode` /
  `ConnectorNode` subscribes to its own `Y.Map` with `useSyncExternalStore`, so
  moving/restyling one element re-renders only that node. Connectors re-render
  on a shared revision to follow attached shapes.
- **Node geometry:** every box element renders as a Konva `Group` positioned at
  the box center with `offsetX/offsetY = half size`; rotation happens around
  the center matching canvas-core bounds. `transformend` folds scale back into
  width/height (and freehand points/text height), resets scale to 1, and commits
  one validated patch. Texts attached to shapes (`containerId`) are re-centred
  after transforms.
- **Gestures:** a small state machine (`pan`, `move`, `marquee`, `create`,
  `connector`, `pen`, `crop`) handles Konva pointer events, plus window-level
  mouseup/touchend listeners so gestures finish outside the canvas. Drag/move
  previews mutate Konva nodes imperatively; Yjs commits are throttled (~70 ms)
  and grouped into one undo step per gesture. Smart alignment guides and
  optional 24-unit grid snapping apply to moves/creation; Shift constrains
  squares/circles, aspect ratio and 15° rotation steps.
- **Text editing:** `TextEditorOverlay` renders a textarea at the element's
  screen box (rotated to match). Underlying Konva text hides while editing;
  edits update the collaborative `Y.Text` live and commit height/re-centering
  logic on changes/blur/Escape/Ctrl+Enter. Global shortcuts ignore typing.
- **Tools:** select, hand/pan, rectangle, ellipse, diamond, sticky, text,
  connector, freehand pen, comment, image upload. Click-to-create uses default
  sizes; drag-to-create previews and enforces minimum size. Drawing tool stays
  active after creation; Esc/V returns to select. Text tool inside a
  rectangle/ellipse/diamond creates centered, grouped, container-bound text;
  clicking existing bound text edits it.
- **Overlays:** remote selection outlines (awareness ids + presence colors),
  minimap with draggable viewport, board search (`Ctrl/⌘ F`), right-click
  context menu, layers panel, zoom/fit/reset controls, snap/sketch toggles.
- **Productivity controls:** context toolbar (fill/stroke/text colours,
  opacity, stroke width/style, font size/weight/style/alignment, connector
  routing/arrows/labels, align/distribute, frontier/order, duplicate/delete),
  layers panel (select/locate/reorder/rename/lock/hide), comments, reusable
  components panel + save dialog, command palette.
- **Export:** PNG rendered offscreen with the same Konva components (content
  bounds + 40 px padding, pixel ratio ≤ 2, capped 8192 px, preloads images;
  empty board 800×600). SVG produced by pure `serializeSvg` covering every
  element type, images embedded as data URIs, hidden elements excluded.
- **Offline/cache UI:** `OfflineStatus` overlay, top-bar save pill, error
  banners, and retry action; connection status mirrors provider callbacks.
- **Route resilience:** `error.tsx` boundaries (root, app shell, board), global
  error page, loading skeletons, consistent API error messages.

A complete state machine of the connection is in
[Collaboration §6](collaboration.md#6-client-connection-lifecycle).

## 4. Collaboration server

`apps/collaboration` is a Hocuspocus v4 + Yjs server with two entrypoints:

- `src/server.ts`: standalone Node process for containers/local development:
  loads env, creates DB pool, listens, starts relay/retry timers, graceful
  SIGINT/SIGTERM shutdown.
- `vercel/collab.ts` → bundled `api/collab.js` (+ `vercel.json`): Vercel Node
  Function exporting the Hocuspocus HTTP/WebSocket server at `/api/collab`.
  `scripts/build-vercel.mjs` bundles workspace packages with esbuild; the
  committed `api/collab.js` is a small build placeholder overwritten during
  Vercel builds (`pnpm run vercel-build`). The Vercel project uses
  `apps/collaboration` as Root Directory and Node 22.

Modules:

| Module | Responsibility |
| --- | --- |
| `src/auth/authenticate.ts` | Verify token, resolve user/guest access from DB, decide read-only, attach `ConnectionContext`. |
| `src/persistence/persistence.ts` | Load/store protocol with advisory lock, merge-before-write, snapshots, pruning, workspace activity touch. |
| `src/rooms/revalidation.ts` | Track live connections; periodic + notification-triggered access/role checks; close connections on changes. |
| `src/rooms/syncRelay.ts` | Postgres LISTEN/NOTIFY relay for document updates and awareness across instances; large updates stored in `collab_sync_events`; also listens to invalidation channel. |
| `src/rooms/collabServer.ts` | Hocuspocus hooks wiring (`onAuthenticate`, `connected`, `onDisconnect`, `onLoadDocument`, `onStoreDocument`, `onChange`, `onAwarenessUpdate`). |
| `src/env.ts` | Env loading/defaults (`COLLAB_*` tuning, `DATABASE_URL_UNPOOLED` for listener). |

See [Collaboration](collaboration.md) for the document model, relay, persistence
and failure semantics.

## 5. Backing services and data ownership

| Data | Owner / store | Notes |
| --- | --- | --- |
| Users, sessions, credentials | PostgreSQL + Better Auth | `users`, `sessions`, `accounts`, `verifications` |
| Workspaces, members, boards, roles | PostgreSQL | `workspaces`, `workspace_members`, `boards`, `board_members` |
| Board content | Yjs state in `board_documents`; snapshots in `board_snapshots` | Encoded binary Yjs state, versioned |
| Invitations and email outbox | PostgreSQL | `invitations`, `email_notifications`; raw tokens only in email, hashes in DB |
| Reusable components | PostgreSQL | `components` JSONB per user |
| Images | Metadata in `assets`; bytes in private Vercel Blob or local disk | Never in Yjs |
| Realtime transport state | Memory + Postgres notifications | `collab_sync_events` fallback for large relay updates |
| Rate limiting | PostgreSQL | `rate_limits` shared across instances |
| Offline board cache | Browser IndexedDB | per user+board, bounded LRU, cleared on sign-out/revocation |
| Presence/cursors/selections | Yjs Awareness | ephemeral, never persisted |
| Theme preference / guest name convenience | Browser localStorage | UI only |

Detailed schema and ERD: [Database design](database.md).

## 6. Security architecture summary

- **Server-side sessions** and httpOnly cookies for accounts; signed httpOnly
  board-scoped cookie for guests.
- **One authorisation source of truth** (`packages/db/src/access.ts`) used by
  both HTTP and WebSocket paths; guest links re-checked against DB.
- **Short-lived (60 s) HS256 JWTs** for WebSockets; role/identity re-read from
  DB, read-only enforcement, periodic + immediate revalidation; invalidate
  notifications via Postgres.
- **Zod validation** on all request inputs and element schemas; consistent
  error envelopes with no internal leakage.
- **Rate limits** on auth, token minting, invites/links, uploads, guest joins,
  guest board creation.
- **Private images** with server-side byte/dimension validation, path checks,
  access checks and best-effort cleanup.
- **No secrets in repo**; environment variables documented in
  [Deployment](deployment.md#environment-variables).

See [Security](security.md) for the full threat model and hardening checklist.

## 7. Deployment topology

```mermaid
flowchart LR
  User["Users<br/>browser"] -->|HTTPS| Web["Vercel project: forma<br/>Root: apps/web<br/>auto migrations on build"]
  User -->|WSS /api/collab| Collab["Vercel project: forma-collab<br/>Root: apps/collaboration<br/>Hocuspocus Function"]
  Web --> DB[("Neon PostgreSQL<br/>pooled + unpooled URL")]
  Collab --> DB
  DB -->|LISTEN/NOTIFY| Collab
  Web --> Blob[("Vercel Blob<br/>forma-uploads private")]
  Web --> Mail["Resend (optional)<br/>or logged outbox"]
  GitHub["GitHub master"] --> Web
  GitHub --> Collab
```

Alternative: run `apps/collaboration` as a long-lived container with
`Dockerfile.collaboration`; the same Postgres relay and persistence code work.
Full setup instructions and troubleshooting are in [Deployment](deployment.md).

## 8. Environment notes and known limitations

- Next.js runs in **webpack mode** (`next dev --webpack`, `next build --webpack`)
  for cross-platform compatibility (including Android/Termux). Webpack works on
  Linux/macOS/Vercel.
- Playwright's Chromium binary is not available on Android/Termux; E2E runs in
  GitHub Actions.
- Rate limiting uses shared Postgres counters; if the DB is unavailable the
  limiter falls back to a bounded per-instance in-memory window and logs the
  error.
- Vercel WebSocket connections live as long as the Function instance/max
  duration; clients auto-reconnect with a fresh collab token and reload from DB
  (the UI saves continuously). Multiple function instances are synchronised via
  the Postgres relay, not a Redis bus.
- A hard collaboration server crash can lose up to one persistence debounce
  window (≤ 1.5 s) of edits for active boards; snapshots mitigate recovery.
  An append-only update log is a future improvement.
- Guests are identified by self-chosen display names (not verified accounts);
  guest links are bearer tokens and can be revoked/expired.
- Account deletion removes owned workspaces, transfers boards created in other
  workspaces to their workspace owner (satisfying the `boards.created_by`
  restrict FK), and cleans up stored assets.

## 9. Testing strategy

| Layer | Tools / location | What it proves |
| --- | --- | --- |
| Pure engine | Vitest, `packages/canvas-core/tests` (129 tests) | Geometry, schemas, elements, connectors, hierarchy, comments/text, undo, clipboard, snapshots, SVG, 500-element scale |
| Shared/auth helpers | Vitest, `packages/shared/tests` (12) | Roles, validation, limits |
| Collaboration helpers | Vitest, `packages/collaboration/tests` (14) | Token sign/verify incl. guest claims, stateless/awareness protocol |
| Web unit | Vitest + RTL, `apps/web/tests/unit` (55) | Forms, canvas logic, UI store, offline cache, templates, filters, command palette, route errors |
| Web integration | Vitest + real Postgres, `apps/web/tests/integration` (49) | Auth, workspaces, boards, members, invite links, guest flows, invitations, templates, snapshots, uploads, rate limiting, DB constraints/migrations |
| Collaboration integration | Vitest + real Hocuspocus + WebSockets + Postgres, `apps/collaboration/tests/integration` (17) | Auth matrix incl. guest links, sync, read-only, awareness, persistence/snapshots, relay-safe hooks, revalidation/revocation, reconnection |
| E2E | Playwright Chromium, `apps/web/e2e` (9 specs / 14 tests) | Sign-up → board workflow, live two-context collaboration, access control, reconnect convergence, guest/template flows, comments/components, 500-element performance budget, axe WCAG checks, visual regression |

See [Testing](testing.md) for commands, CI and contributing tests.
