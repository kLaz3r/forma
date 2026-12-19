# Forma: Collaborative Infinite Canvas

Forma is a real-time collaborative whiteboard: create workspaces and boards,
sketch with shapes, sticky notes, text, connectors and freehand drawing on an
infinite canvas, invite collaborators with editor or viewer roles, and watch
every change, cursor and selection sync live. Documents are persisted
automatically to PostgreSQL.

Built as a focused full-stack project: **Next.js 16 + React 19 + TypeScript
(strict) + Tailwind CSS v4 + shadcn-style UI + React-Konva** on the frontend,
**Yjs + Hocuspocus v4** for collaboration, **PostgreSQL + Drizzle ORM** and
**Better Auth** on the backend, organised as a **pnpm monorepo**.

---

## Highlights

- **Infinite canvas engine** (`packages/canvas-core`, pure TypeScript):
  world/screen coordinates, cursor-centred zoom (10%-400%), pan, reset,
  fit-to-content; rectangle, ellipse, diamond, text, sticky note, connector,
  freehand and image elements; selection, multi-select marquee, move, resize,
  rotate (shapes/stickies/images), text editing, colours, stroke width/style,
  font size/weight/style/alignment, connector routing (straight/elbow/curved)
  and labels, stacking order, duplicate, copy/cut/paste, undo/redo.
- **Real-time collaboration**: Yjs CRDT document per board, Hocuspocus
  WebSocket server, live cursors and presence via awareness, save
  acknowledgements, connection status, automatic reconnect, access revocation
  that takes effect on open connections.
- **Guest access**: visitors can start a new board as a guest from the landing
  page without creating an account, or join an existing board via a
  board-scoped guest link (editor or viewer, with expiry). Guests pick a
  display name and appear in presence with live cursors and edits; guest
  editors can use the full editor (including image uploads), guest board
  creators can create and revoke guest links, and all guest access is lost
  immediately when a link is revoked or expires.
- **Security**: Better Auth sessions validated server-side, explicit board
  membership with owner/editor/viewer roles, short-lived board-scoped tokens
  for WebSockets, server-side role checks at connect and periodically while
  connected, immediate access invalidation via Postgres notifications,
  read-only connections blocked from sending document updates, Zod validation
  on every API input, consistent error envelopes, rate limits, validated/private
  image assets, no secrets in the repo.
- **Reliable persistence and version history**: debounced full-state Yjs
  persistence with a transaction-scoped advisory lock, **merge-before-write**
  (no lost updates across writers), version counter, snapshots with retention,
  retry of failed stores, save acks. Snapshots are browsable and restorable
  from the board's **History** dialog (with visual SVG previews and a safety
  snapshot saved first); restores apply as one undoable CRDT transaction so
  every collaborator converges.
- **Offline resilience**: the latest board document is cached in IndexedDB
  per user (debounced writes, flushed on tab hide/unload, bounded LRU eviction
  at 50 boards / 20 MB), so reloading offline shows the last known board and
  offline edits sync back on reconnect. The cache is cleared on sign-out and
  when access is revoked.
- **Export**: PNG rendered offscreen from the same Konva components (content
  bounds + padding, no UI, works for empty boards, preloads images) and vector
  SVG covering all element types (images embedded as data URIs).
- **Polished UI**: landing page, auth screens with graceful error states,
  dashboard with workspace navigation, board grid, pagination, create/rename/
  delete dialogs, empty states, workspace member management dialog, share
  dialog, version history dialog, tool palette, contextual style toolbar, zoom
  controls, read-only experience, route-level error boundaries and loading
  skeletons, responsive layout down to tablet widths.
- **Canvas productivity**: layers panel (rename/lock/hide), align and
  distribute, smart alignment guides, snap-to-grid, Shift-constrained drawing
  and resizing, board search (Ctrl/⌘ F), right-click context menu, touch pinch
  zoom/two-finger pan, trackpad panning with Ctrl/⌘+wheel zoom, sticky tool
  selection after drawing (Esc or V returns to Select), contextual text
  colour/opacity/connector-arrow controls, remote selection outlines and visual
  snapshot previews. Connectors support straight/elbow/curved routing and
  labels; text supports bold, italic, underline and alignment.
- **Images**: upload via the toolbar, drag-and-drop or paste. Files are
  downscaled/compressed in the browser, validated with `sharp` on the server and
  stored as private assets — Vercel Blob on Vercel (`BLOB_READ_WRITE_TOKEN`) or
  local disk in development. Elements store only an `assetId` + geometry; image
  bytes never enter Yjs. PNG and standalone SVG exports embed the images.
- **Dashboard and sharing**: board templates (brainstorm, kanban, retro,
  flowchart), real SVG board thumbnails, URL-synced search/sort/favourites/
  archive filters, pagination, duplicate boards, move boards between
  workspaces, shareable member invite links and guest links, account settings
  (profile and password) and version-history previews.

## Repository layout

```
forma/
├── apps/
│   ├── web/                  Next.js app (UI + REST API + Better Auth)
│   │   ├── src/
│   │   │   ├── app/          routes: landing, auth, dashboard, workspace, board, settings, invite, /api/*
│   │   │   ├── components/   design system (Button, Dialog, Dropdown, Tooltip, Avatar…)
│   │   │   ├── features/     auth, shell, dashboard, access, canvas, boards, members, settings, workspaces
│   │   │   ├── hooks/
│   │   │   └── lib/          API client, board cache, asset storage, server auth/db/guard/rate-limit/notify helpers
│   │   ├── e2e/              Playwright specs (+ Postgres persistence assertions)
│   │   └── tests/            Vitest unit (RTL) and integration suites
│   │
│   └── collaboration/        Hocuspocus collaboration server
│       ├── src/
│       │   ├── auth/         token verification + DB role resolution
│       │   ├── persistence/  load/store protocol, snapshots
│       │   ├── rooms/        Hocuspocus wiring + connection revalidation
│       │   ├── env.ts
│       │   └── server.ts
│       └── tests/integration/
│
├── packages/
│   ├── canvas-core/          pure canvas engine (geometry, objects, engine, history, selection, export)
│   ├── collaboration/        token helpers, protocol, awareness, provider wrapper
│   ├── db/                   Drizzle schema, committed migrations, access queries, CLI
│   └── shared/               roles, limits, colours, DTOs, API validation schemas
│
├── docs/
│   ├── architecture.md       system design, rendering, auth, testing
│   ├── database.md           schema, constraints, authorisation, migrations
│   ├── collaboration.md      document model, undo, WS auth, persistence protocol
│   ├── performance.md        benchmark conditions and results
│   └── decisions/            ADRs 0001-0004
│
├── .github/workflows/ci.yml  lint, typecheck, unit, integration, build, Playwright E2E
├── Dockerfile.collaboration  container image for the collaboration server
├── scripts/pg.sh             helper for the local Termux PostgreSQL cluster
├── .env.example
├── pnpm-workspace.yaml
└── tsconfig.base.json
```

## Quick start

**Prerequisites:** Node.js ≥ 22, pnpm (v12 is pinned via `packageManager`),
PostgreSQL 16+ (18 was used locally).

```bash
pnpm install
cp .env.example .env          # then fill in the secrets (see below)
# generate secrets:
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"

# 1. Database: create forma_dev and forma_test, point DATABASE_URL / TEST_DATABASE_URL at them
pnpm db:migrate

# 2. Apps read the root .env through symlinks in each app folder
ln -sf ../../.env apps/web/.env
ln -sf ../../.env apps/collaboration/.env

# 3. Run web (http://localhost:3000) and collaboration server (ws://localhost:1234)
pnpm dev
```

Open <http://localhost:3000>, create an account, create a workspace and a
board, and start drawing. Open the board in a second browser (or a private
window with another account) and invite that account from **Share**. Image
uploads work without extra setup in development (stored under `.data/uploads`);
on Vercel connect a private Blob store to enable them in production.

### Environment variables

| Variable | Used by | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | web, collaboration, db CLI | PostgreSQL connection string |
| `TEST_DATABASE_URL` | integration tests | Separate database that tests migrate/truncate |
| `BETTER_AUTH_SECRET` | web | Session signing secret |
| `BETTER_AUTH_URL` | web | Public URL of the web app (e.g. `http://localhost:3000`) |
| `NEXT_PUBLIC_APP_URL` | web | Public app URL |
| `NEXT_PUBLIC_COLLAB_URL` | web (browser) | WebSocket URL of the collaboration server (`ws://localhost:1234`; use `wss://` in production) |
| `COLLAB_JWT_SECRET` | web, collaboration | Shared HS256 secret for collaboration tokens (≥ 16 chars, same value in both) |
| `COLLAB_PORT`, `COLLAB_HOST` | collaboration | Listen address (defaults `1234`, `0.0.0.0`) |
| `COLLAB_*` optional tuning | collaboration | Debounce, revalidation interval, snapshot policy, max payload (documented in `.env.example`) |
| `BLOB_READ_WRITE_TOKEN` | web | Vercel Blob token for private image uploads; auto-injected on Vercel when a Blob store is connected |
| `ASSET_STORAGE_DRIVER` | web | `local` (default without a Blob token) or `vercel-blob` |
| `ASSET_LOCAL_DIR` | web | Local upload directory when using the `local` driver (default `.data/uploads`) |

Never commit `.env`; `.env.example` contains placeholders only.

### Local PostgreSQL on Termux/Android

```bash
pkg install postgresql
initdb -D "$HOME/.local/share/forma-pg/data" -U postgres -A trust --locale=C -E UTF8
scripts/pg.sh start
createdb -h 127.0.0.1 -U postgres forma_dev
createdb -h 127.0.0.1 -U postgres forma_test
```

On other systems use Docker (`docker run -e POSTGRES_PASSWORD=postgres -p 5432:5432 postgres:16`),
a local install, or a Neon/Supabase database. `TEST_DATABASE_URL` should point
to a separate database or branch.

## Scripts

| Command | Description |
| --- | --- |
| `pnpm dev` | Run web + collaboration server together |
| `pnpm dev:web` / `pnpm dev:collab` | Run one app |
| `pnpm build` | Build web (production) and typecheck the collaboration server |
| `pnpm start` | Start both production builds |
| `pnpm lint` / `pnpm typecheck` | ESLint and strict TypeScript across the monorepo |
| `pnpm test:unit` | Vitest unit tests (no database needed) |
| `pnpm test:integration` | Real-DB web API/DB tests + collaboration server WebSocket tests (needs `TEST_DATABASE_URL`) |
| `pnpm test:e2e` | Playwright end-to-end tests (needs Chromium; see below) |
| `pnpm db:generate` / `db:migrate` / `db:reset` | Drizzle migrations |
| `pnpm --filter @forma/web demo:seed you@example.com` | Seeds a demo workspace + board for an existing user |
| `pnpm --filter @forma/web bench` | Runs the canvas-core benchmark (see `docs/performance.md`) |

> **Termux note:** Next.js runs in webpack mode (`next dev --webpack`,
> `next build --webpack`) in this repo because Turbopack has no native
> Android/Termux bindings. Webpack also works on Linux/macOS/Vercel, so the
> scripts are uniform.

## Testing

| Suite | Tool | What it covers |
| --- | --- | --- |
| `packages/shared` (11) | Vitest | Role helpers, limits, validation schemas |
| `packages/canvas-core` (72) | Vitest | Coordinate transforms, cursor-centred zoom, schemas, factories, connector routing/labels, image elements, text formatting, z-order, align/distribute, layer metadata (lock/hide), clipboard, undo/redo across replicas (incl. superseded undo steps), snapshot restore replacement, SVG export (opacity, hidden elements, images, labels), 500-element scenarios |
| `packages/collaboration` (12) | Vitest | Token sign/verify (tamper, expiry, wrong secret), stateless messages, awareness guards |
| `apps/web` unit (40) | Vitest + React Testing Library | Auth forms validation/errors/redirects, tool palette permissions, remote cursors, Konva geometry conversion, freehand simplification, UI store, utils, offline board cache (restore/debounce/clear/failure handling), board templates, dashboard URL filters, route error fallback |
| `apps/web` integration (39) | Vitest + real PostgreSQL | Auth requirements, workspace/board/member CRUD and permissions, workspace membership API, version history list/preview/restore, board templates, dashboard search/sort/favourites/archive/duplicate/move, share previews, invite links, local image uploads/serving/validation, shared Postgres rate limiter, implicit workspace-owner access, token minting, cascades, pagination; schema/migration/constraint tests |
| `apps/collaboration` integration (15) | Vitest + real Hocuspocus + real WebSockets + PostgreSQL | Auth matrix, multi-client sync & concurrent field merges, viewer write rejection, awareness ephemerality, persistence acks/reload, snapshot policy/pruning, merge-before-write, deleted-board handling, role demotion/removal revalidation, offline-edit reconnect |
| `apps/web/e2e` (4 specs) | Playwright (Chromium) | Register→workspace→board→objects→reload persistence→PNG/SVG export→rename; two-context live collaboration (presence, cursors, create/move); access control (denied → viewer → editor → removed); disconnect/reconnect convergence |

Running locally:

```bash
pnpm test:unit
pnpm test:integration      # requires TEST_DATABASE_URL (migrations are applied by the tests)
pnpm test:e2e              # requires Playwright Chromium (`pnpm --filter @forma/web exec playwright install chromium`)
```

**Playwright on Android/Termux:** Chromium binaries are not available for
Android/Termux, so E2E tests are authored here and executed in GitHub Actions
(see `.github/workflows/ci.yml`, which builds the apps, starts the
collaboration server and the Next.js production server, and runs the specs
against a Postgres service container). Unit, integration and production builds
run on-device.

**CI** runs on every push/PR: `lint`, `typecheck`, unit tests, migrations,
integration tests, production build, then the Playwright job with report
artifacts on failure.

## Deployment

Three pieces: web app (Vercel), collaboration server (Railway/Render/Fly or any
container host), PostgreSQL (Neon/Supabase/Railway).

### 1. Database (Neon / Supabase)
Create a project and copy the pooled connection string. Run migrations from
your machine or CI against it: `DATABASE_URL=... pnpm db:migrate`.

### 2. Collaboration server (Vercel Function or Railway / Render / Fly)
- **Vercel Functions (WebSockets)**: create a second Vercel project with Root
  Directory `apps/collaboration` and Node 22. Its `vercel.json` and
  `vercel/collab.ts` serve Hocuspocus at `/api/collab`; `pnpm run vercel-build`
  bundles `api/collab.js` for the function. Set `DATABASE_URL`,
  `DATABASE_URL_UNPOOLED` (used for the Postgres LISTEN/NOTIFY sync relay) and
  the same `COLLAB_JWT_SECRET` as the web project, then point the web project's
  `NEXT_PUBLIC_COLLAB_URL` at `wss://<collab-project>.vercel.app/api/collab`.
  Multiple function instances stay in sync via Postgres notifications; client
  reconnect logic handles the function maximum duration.
- **Container host (Railway / Render / Fly)**: deploy the repo with
  `Dockerfile.collaboration` (build context: repository root), or use build
  command `pnpm install --frozen-lockfile` and start command
  `pnpm --filter @forma/collaboration-server start` on Node 22.
- Expose port `1234` (or set `COLLAB_PORT`). Enable public networking so the
  browser can reach it over `wss://`.
- Environment: `DATABASE_URL`, `COLLAB_JWT_SECRET` (same as web),
  `COLLAB_PORT`, optional `COLLAB_*` tuning. Set `COLLAB_HOST=0.0.0.0`.
- The server shuts down gracefully on SIGTERM, flushing pending document
  stores before exiting.

### 3. Web app (Vercel)
- Import the repository, set the project root to `apps/web` (framework
  Next.js). Vercel installs the pnpm workspace automatically; the build
  command is `pnpm build` in `apps/web` (already uses `next build --webpack`).
- Environment variables:
  `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL=https://your-domain`,
  `NEXT_PUBLIC_APP_URL=https://your-domain`,
  `NEXT_PUBLIC_COLLAB_URL=wss://your-collab-host`, `COLLAB_JWT_SECRET`.
  `NEXT_PUBLIC_COLLAB_URL` is inlined at build time, so set it before building.
- Migrations: Vercel builds (`VERCEL=1`) automatically run
  `pnpm --filter @forma/db db:migrate` before `next build`, so schema changes
  ship with each deploy. You can also run `DATABASE_URL=... pnpm db:migrate`
  manually against the production database.
- Image uploads: in the Vercel dashboard open **Storage → Blob**, create a
  private Blob store and connect it to the project. Vercel injects
  `BLOB_READ_WRITE_TOKEN`; browser uploads then go directly to private Blob
  storage (bypassing the 4.5 MB Function body limit). Without a Blob token the
  app falls back to local disk storage, which is suitable for development only.
  The Hobby plan includes 1 GB storage, 2,000 advanced operations and 10 GB
  transfer per month (hard limits).

### Demo content
After deploying and signing up:

```bash
DATABASE_URL=postgres://... pnpm --filter @forma/web demo:seed you@example.com
```

creates a "Forma Demo" workspace and a 14-element "Product discovery (demo)"
board for that user.

## Screenshots

This environment has no browser to capture real screenshots. After running
`pnpm dev` (or the deployed URL), capture: landing page, sign-in, dashboard,
canvas with selection toolbar and collaborator cursors, share dialog. Place
them in `docs/screenshots/` and reference them here; the post-release
checklist in the specification expects README screenshots and a demo video.

## Architecture and decisions

- [`docs/architecture.md`](docs/architecture.md): components, data flow,
  rendering/subscription strategy, canvas interaction model, auth, testing.
- [`docs/collaboration.md`](docs/collaboration.md): Yjs document model, undo
  semantics, WebSocket auth, read-only enforcement, revalidation, persistence
  protocol (Hocuspocus v4 guarantees, advisory lock + merge-before-write,
  snapshots, failure handling), awareness, connection lifecycle.
- [`docs/database.md`](docs/database.md): tables, constraints, indexes,
  authorisation model, deletion policy, migrations, local Postgres.
- [`docs/performance.md`](docs/performance.md): benchmark conditions, results
  for 100/300/500 elements, interpretation, what to profile next.
- ADRs in [`docs/decisions/`](docs/decisions/): Better Auth + collab tokens,
  Yjs model + undo, persistence strategy, explicit board sharing.

Key engineering points worth knowing:

1. **Elements are nested Y.Maps** so concurrent edits to different properties
   of the same object merge; z-order is a fractional-index field, not a
   contended array.
2. **Undo tracks only local origins** and consumes superseded steps as no-ops
   so a single undo press can never cascade into deleting an element a
   collaborator has since edited.
3. **Persistence merges the stored state into the live document before
   writing**, under a per-board advisory lock, with versioning, snapshots and
   retries; "Saved" is shown only after the server's persistence ack.
4. **The WebSocket handshake re-checks the database**; tokens carry no role,
   viewers get read-only connections that Hocuspocus blocks from mutating,
   access changes publish Postgres `NOTIFY` events for immediate invalidation,
   and open connections are also revalidated every 15 s.
5. **Rendering avoids full-document React updates**: each element subscribes
   to its own Y.Map, drags update Konva imperatively with throttled commits,
   and cursors are a DOM overlay fed by awareness.

## Security notes

- Sessions are httpOnly cookies validated server-side; route handlers resolve
  the user from the session only.
- Authorisation is enforced in services on every operation (404 vs 403, role
  hierarchy) and re-enforced by the collaboration server.
- Request bodies and query params are validated with Zod; errors never expose
  stack traces or internal messages.
- Rate limits: shared fixed-window limiter backed by the `rate_limits`
  Postgres table (atomic upsert), applied to token minting (60/min per
  user+board), invites and invite links (30/min per user) and asset uploads
  (60/min per user); Better Auth rules on auth routes. Holds across multiple
  web instances; expired rows are cleaned up opportunistically.
- Image uploads are validated by real bytes/dimensions with `sharp`, capped at
  10 MB, stored privately and served only to users with board viewer access.
- Secrets live only in environment variables; `.env.example` has placeholders.
- WebSocket payloads are capped (`COLLAB_MAX_PAYLOAD_BYTES`, default 1.5 MB).

## Known limitations and next steps

- **Single collaboration instance** assumed for awareness fan-out (DB writes
  are already multi-instance safe); horizontal scaling needs a Hocuspocus
  Redis extension.
- **Crash window:** a hard crash may lose up to the debounce window (≤ 1.5 s)
  of edits for active boards; an append-only update log would narrow it.
- **Text** is a per-element string (not `Y.Text`): concurrent typing in the
  same element is last-write-wins; collaborative rich text is future work.
- **Invites**: email invites require an existing account (no pending email
  invitations or email delivery), while shareable invite links let new users
  join after signing up. Workspace members can be managed from the workspace
  page (Members dialog), but there are no per-member workspace roles beyond
  owner/member.
- **Snapshots** are automatic and unlabelled (no manual "save version" or
  naming), and offline single-device edits are cached per browser profile
  (no cross-device offline state).
- **Images**: uploads use Vercel Blob (private) on Vercel or local disk in
  development; the Hobby plan has a hard 1 GB storage / 2,000 advanced
  operations monthly cap. Deleting an individual image element does not
  immediately delete its asset (board/workspace deletion cleans up objects).
- **Browser FPS** for very large boards was not profiled on-device (no
  Chromium on Termux); core-engine numbers are in `docs/performance.md`.
- Still open from the post-MVP list: comments/threads, presentation/follow
  mode, per-element `Y.Text` rich text, pending email invitations, append-only
  update log, and Hocuspocus Redis scaling.
