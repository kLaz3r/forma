# Forma: Collaborative Infinite Canvas

Forma is a real-time collaborative whiteboard: create workspaces and boards,
sketch with shapes, sticky notes, text, connectors, frames, freehand drawings
and images on an infinite canvas, invite collaborators with editor or viewer
roles, share guest links, and watch every change, cursor, comment and selection
sync live. Documents persist automatically to PostgreSQL.

Built as a focused full-stack project: **Next.js 16 + React 19 + TypeScript
(strict) + Tailwind CSS v4 + React-Konva** on the frontend, **Yjs + Hocuspocus
v4** for collaboration, **PostgreSQL + Drizzle ORM** and **Better Auth** on the
backend, organised as a **pnpm monorepo**.

![Forma system architecture](docs/diagrams/system-architecture.svg)

## Documentation

Start at the [documentation index](docs/README.md). For a non-technical tour see
the [user guide](docs/user-guide.md) and [user journey diagram](docs/diagrams/user-journey.svg).

| Guide | What's inside |
| --- | --- |
| [User guide](docs/user-guide.md) | Accounts, guest boards, templates, canvas tools, text-in-shape, comments, components, images, sharing/permissions, history, exports, offline, shortcuts, FAQ |
| [Features](docs/features.md) | Feature-by-feature engineering reference (code locations, storage, permissions) |
| [Architecture](docs/architecture.md) | System/package architecture, routing, principals, auth/guest/invitation/asset flows, rendering, state ownership, deployment topology |
| [Collaboration](docs/collaboration.md) | Yjs document model, collaborative text/comments, undo, WebSocket auth, guest tokens, read-only enforcement, revalidation, Postgres sync relay, persistence, snapshots, offline/reconnect |
| [Database](docs/database.md) | Full ERD, every table/enum/constraint/index, authorisation model, cascades, migrations, local/production DB notes |
| [API reference](docs/api.md) | REST conventions, error codes, auth modes, rate limits, every endpoint and curl examples, WebSocket overview |
| [Deployment](docs/deployment.md) | Vercel web + Vercel function collaboration server (or container), Neon, private Blob, Resend, OAuth, env vars, migrations, smoke checks, troubleshooting |
| [Operations](docs/operations.md) | Health/metrics endpoints, structured logs/error reporting, backups/restore, migration rollback, orphan asset cleanup, audit log, quotas, rate-limit fallback, security headers |
| [Development](docs/development.md) | Local setup, scripts, repo tour, conventions, contributor workflows, debugging, seeding/benchmarking |
| [Security](docs/security.md) | Trust boundaries, authn/authz matrix, guest/token/invite/upload security, offline cache privacy, hardening notes |
| [Testing](docs/testing.md) | Test pyramid, suites/counts, helpers, CI, writing tests, coverage gaps |
| [Performance](docs/performance.md) | Benchmarks, rendering/persistence/relay/Blob performance notes, profiling checklist |
| [Decisions](docs/decisions/) | ADRs 0001–0006: auth/tokens, Yjs model/undo, persistence, sharing, guest links, Vercel WebSocket collab + relay |

## Highlights

- **Infinite canvas engine** (`packages/canvas-core`, pure TypeScript):
  world/screen coordinates, cursor-centred zoom (10%–400%), pan, fit-to-content;
  rectangles, ellipses, diamonds, text, sticky notes, frames, connectors,
  freehand and images; selection/marquee, move, resize, rotate, grouping,
  layers/rename/lock/hide, align/distribute, smart guides, snap-to-grid, text
  formatting, connector routing/labels/markers, copy/cut/paste, duplicate,
  undo/redo, SVG/PNG export.
- **Text inside shapes**: clicking inside a rectangle, ellipse or diamond with
  the Text tool creates centered, grouped text bound to its host shape
  (`containerId` + shared `groupId`), automatically re-centring as it grows or
  the shape transforms.
- **Real-time collaboration**: one Yjs CRDT document per board, Hocuspocus
  WebSocket server, live cursors/presence/selection/remote text carets via
  awareness, save acknowledgements, connection status, automatic reconnect,
  read-only viewer enforcement, and immediate access revocation across open
  connections. Supports both a Vercel Function WebSocket deployment (with
  Postgres LISTEN/NOTIFY relay across instances) and a standalone container.
- **Guest access**: visitors can start a board as a guest from the landing page
  (choosing a template) without creating an account, or join existing boards via
  board-scoped guest links (editor/viewer with expiry). Guests appear in
  presence, edit live, upload images, comment, use history/export; guest owners
  manage guest links. All guest access is revoked immediately when a link is
  revoked or expires.
- **Social sharing**: workspaces and explicit board roles (`owner`/`editor`/
  `viewer`), direct member invites for existing users, pending email invitations
  with accept/reject/resend/revoke tracked in an outbox (Resend or dev log),
  member invite links (`/invite/:token`), guest links (`/guest/:token`),
  immediate access invalidation.
- **Templates**: Blank, Brainstorm, Kanban, Retrospective and Flowchart seed
  real Yjs documents; available in the signed-in New Board dialog, guest start
  form and clickable landing-page template cards.
- **Canvas productivity**: comments with replies/resolve anchored to elements
  or canvas points, reusable component library, board search, minimap, command
  palette, layers panel, context toolbar/menu, keyboard shortcuts, touch pinch
  zoom/two-finger pan, trackpad panning, theme toggle.
- **Reliable persistence & version history**: debounced full-state persistence
  with a per-board advisory lock, merge-before-write across writers, version
  counter, snapshots with retention, retry of failed stores, save acks.
  Snapshots are browsable/restorable with SVG previews and a safety snapshot;
  restores apply as one undoable CRDT transaction.
- **Offline resilience**: latest board cached in IndexedDB per user (debounced,
  flushed on hide/unload, LRU 50 boards / 20 MB), offline edits merge on
  reconnect; cache cleared on sign-out/revocation; retry/flush UI and sync
  error banners.
- **Images**: upload via toolbar, drag-drop or paste; browser resize/compress to
  WebP (GIF preserved); server validates real bytes/dimensions with `sharp`;
  private Vercel Blob in production or local disk in development; Yjs stores
  only `assetId` + geometry; PNG/SVG exports embed images.
- **Accounts & access**: email/password with password reset, email verification
  (Resend or logged outbox), optional GitHub/Google OAuth, account deletion
  (owned workspaces removed, boards in other workspaces transferred), and a
  workspace **Activity log** audit trail for owners.
- **Security**: Better Auth sessions validated server-side, explicit board
  membership, guest link re-validation, short-lived board-scoped WebSocket
  tokens (no role claim), read-only enforcement, server-side role checks at
  connect and during revalidation, Postgres invalidation notifications, Zod
  validation, consistent error envelopes, shared Postgres rate limits with
  bounded in-process fallback, CSP/HSTS/security headers, server-side Yjs
  document schema/limit enforcement, per-workspace/board quotas, private
  validated assets, no secrets in the repo.
- **Operations**: `/api/health` and collab `/health` + `/metrics`, structured
  JSON logs with request ids, optional `FORMA_ERROR_REPORT_URL` forwarding,
  orphan asset cleanup script, backup/restore and migration rollback runbook.
- **Polished, responsive UI**: engaging animated landing page with product
  preview and template cards, auth forms, dashboard with URL-synced filters and
  SVG thumbnails, workspace/board dialogs, share/history/member dialogs, layers/
  components/toolbars, read-only experience, route error boundaries and loading
  skeletons, light/dark themes, reduced-motion support.

## Repository layout

```text
forma/
├── apps/
│   ├── web/                  Next.js app (UI + REST API + Better Auth)
│   │   ├── src/app/          routes: landing, auth, dashboard, workspaces, boards, guest, invite, invitation, settings, /api/*
│   │   ├── src/components/   design system (Button, Dialog, Dropdown, Tooltip, Avatar, …)
│   │   ├── src/features/     auth, shell, dashboard, access, canvas, boards, members, invitations, components, settings, workspaces
│   │   ├── src/lib/          API client, board cache, auth-client, server auth/guest/db/guard/board-access/rate-limit/assets/email/notify
│   │   ├── scripts/          vercel-migrate.mjs, seed-demo.ts, bench-core.ts
│   │   ├── e2e/              Playwright specs + Postgres persistence helpers
│   │   └── tests/            Vitest unit (RTL) and integration suites
│   │
│   └── collaboration/        Hocuspocus collaboration server
│       ├── src/
│       │   ├── auth/         token verification + DB role/guest access resolution
│       │   ├── persistence/  load/store protocol, snapshots
│       │   ├── rooms/        Hocuspocus wiring, revalidation registry, Postgres sync relay
│       │   ├── env.ts
│       │   └── server.ts     standalone container/local entrypoint
│       ├── vercel/           Vercel Node Function entrypoint (collab.ts)
│       ├── scripts/          esbuild Vercel bundle script
│       ├── api/collab.js     placeholder overwritten by Vercel build
│       ├── vercel.json       function config (output ., maxDuration 300)
│       └── tests/integration/
│
├── packages/
│   ├── canvas-core/          pure canvas engine (geometry, objects, engine, history, selection, export)
│   ├── collaboration/        token helpers, protocol, awareness, provider wrapper
│   ├── db/                   Drizzle schema, committed migrations, access queries, CLI
│   └── shared/               roles, limits, colours, templates, DTOs, validation schemas
│
├── docs/                     comprehensive guides + diagrams (SVG + Mermaid)
├── .github/workflows/ci.yml  lint, typecheck, unit, integration, build, Playwright E2E
├── Dockerfile.collaboration  container image for the collaboration server
├── scripts/pg.sh             helper for the local Termux PostgreSQL cluster
├── .env.example
├── pnpm-workspace.yaml
└── tsconfig.base.json
```

## Quick start

**Prerequisites:** Node.js ≥ 22, pnpm (v12 pinned via `packageManager`),
PostgreSQL 16+ (18 used locally).

```bash
pnpm install
cp .env.example .env          # fill secrets; generate:
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"

# 1. Database: create forma_dev and forma_test, point DATABASE_URL / TEST_DATABASE_URL at them
pnpm db:migrate

# 2. Apps read root .env through symlinks in each app folder
ln -sf ../../.env apps/web/.env
ln -sf ../../.env apps/collaboration/.env

# 3. Run web (http://localhost:3000) and collaboration server (ws://localhost:1234)
pnpm dev
```

Open <http://localhost:3000>, create an account or **Start a board as guest**,
pick a template and start drawing. Image uploads work without extra setup in
development (`.data/uploads`); production uses a private Vercel Blob store.
See [Development guide](docs/development.md) for local PostgreSQL (Docker or
Termux), scripts, workflows and debugging.

### Environment variables (summary)

| Variable | Used by | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | web, collaboration, db CLI | Pooled PostgreSQL connection string |
| `DATABASE_URL_UNPOOLED` | collaboration relay | Direct/non-pooler URL for `LISTEN`/`NOTIFY` (falls back to `DATABASE_URL`) |
| `TEST_DATABASE_URL` | integration tests | Separate test DB (migrated/truncated by tests) |
| `BETTER_AUTH_SECRET` | web | Better Auth secret |
| `BETTER_AUTH_URL` | web | Public web URL |
| `NEXT_PUBLIC_APP_URL` | web | Public app URL |
| `NEXT_PUBLIC_COLLAB_URL` | web (inlined at build) | Browser WebSocket URL (`ws://localhost:1234` local; `wss://<collab>/api/collab` production) |
| `COLLAB_JWT_SECRET` | web + collab | Shared HS256 secret ≥16 chars (same value in both; also signs guest cookies) |
| `COLLAB_PORT`, `COLLAB_HOST` | container collab | Listen address defaults `1234` / `0.0.0.0` |
| `COLLAB_*` tuning | collab | Revalidation, persistence debounce/snapshots, payload max, retry/timeout (see `.env.example`) |
| `BLOB_READ_WRITE_TOKEN` | web | Private Vercel Blob token for image uploads (auto-added when a store is connected; use static token mode for current driver detection) |
| `ASSET_STORAGE_DRIVER` | web | `local` or `vercel-blob`; defaults to blob with token else local |
| `ASSET_LOCAL_DIR` | web | Local upload directory (default `.data/uploads`) |
| `RESEND_API_KEY`, `EMAIL_FROM` | web | Optional email delivery for invitations, password resets and verification; without key emails are logged/outboxed |
| `GITHUB_CLIENT_ID`/`SECRET`, `GOOGLE_CLIENT_ID`/`SECRET` | web | Optional social sign-in providers (buttons appear only when configured) |
| `FORMA_ERROR_REPORT_URL`, `FORMA_ERROR_REPORT_TOKEN` | web + collab | Optional structured error forwarding to an external collector |

Full production setup: [Deployment guide](docs/deployment.md).

## Scripts

| Command | Description |
| --- | --- |
| `pnpm dev` | Run web + collaboration server together |
| `pnpm dev:web` / `pnpm dev:collab` | Run one app |
| `pnpm build` | Build web (production) and typecheck collaboration server; Vercel builds also run migrations |
| `pnpm start` | Start both production builds |
| `pnpm lint` / `pnpm typecheck` | ESLint and strict TypeScript across the monorepo |
| `pnpm test:unit` | Vitest unit tests (no database needed) |
| `pnpm test:integration` | Real-DB web API/DB tests + collaboration WebSocket tests (needs `TEST_DATABASE_URL`) |
| `pnpm test:e2e` | Playwright E2E tests (needs Chromium; see below) |
| `pnpm db:generate` / `db:migrate` / `db:reset` | Drizzle migrations |
| `pnpm --filter @forma/web demo:seed you@example.com` | Seed demo workspace + board for an existing user |
| `pnpm --filter @forma/web bench` | Run canvas-core benchmark |
| `pnpm --filter @forma/web bench:budget` | CI performance budget (500-element operations) |
| `pnpm --filter @forma/web cleanup:assets [--dry-run]` | Delete unreferenced stored images older than the grace window |

> **Termux note:** Next.js runs in webpack mode (`next dev --webpack`,
> `next build --webpack`) because Turbopack has no native Android/Termux
> bindings. Webpack also works on Linux/macOS/Vercel.

## Testing

| Suite | Tool | Approx. tests | Covers |
| --- | --- | ---: | --- |
| `packages/shared` | Vitest | 12 | Role helpers, limits, validation schemas, presence colour helpers |
| `packages/canvas-core` | Vitest | 129 | Geometry/viewport, schemas/factories, connectors/images/text, hierarchy/text-in-shape, comments, layers, arrange, commands, undo/redo, clipboard, SVG export, 500-element scale, viewport culling |
| `packages/collaboration` | Vitest | 14 | Token sign/verify incl. guest claims, stateless messages, awareness guards |
| `apps/web` unit | Vitest + RTL | 56 | Auth forms, tool palette, cursors, canvas logic, store, offline cache, templates, filters, context toolbar/menus, comments, command palette, route errors, rate-limit fallback |
| `apps/web` integration | Vitest + real PostgreSQL | 55 | Auth, workspaces, boards, permissions, member/guest invite links, guest boards/templates, email invitations, components, snapshots, previews, asset uploads, rate limits, migrations/constraints, health, audit log, quotas, password reset/verification/account deletion |
| `apps/collaboration` integration | Vitest + real Hocuspocus/WebSockets/Postgres | 21 | Auth matrix incl. guests/revocation/expiry, live sync, read-only, awareness, persistence/snapshots, merge-before-write, revalidation, reconnect, two-instance relay, health/metrics, document limits |
| `apps/web/e2e` | Playwright (Chromium) | 14 tests (9 specs) | Register→board workflow/exports, live collaboration, access control, reconnect, guest/template flows, comments/components, 500-element performance budget, axe accessibility, visual regression |
| `bench:budget` | tsx (CI) | 7 checks | 500-element canvas-core performance budgets |

```bash
pnpm test:unit
pnpm test:integration      # requires TEST_DATABASE_URL
pnpm test:e2e              # requires Chromium (`pnpm --filter @forma/web exec playwright install chromium`)
```

**Playwright on Android/Termux:** Chromium binaries are unavailable, so E2E runs
in GitHub Actions (`.github/workflows/ci.yml`), which builds apps, starts
collaboration + web and runs specs against Postgres. See [Testing guide](docs/testing.md).

## Deployment

Three pieces: **web app on Vercel**, **collaboration server on Vercel Functions
(or container host)**, and **PostgreSQL (Neon/Supabase/Railway)** with optional
**private Vercel Blob** and **Resend**.

- **Web**: Vercel project Root Directory `apps/web`, build `pnpm build`.
  `apps/web/scripts/vercel-migrate.mjs` runs migrations automatically during
  Vercel builds (`VERCEL=1`) before `next build`.
- **Collab (Vercel)**: second project `forma-collab`, Root Directory
  `apps/collaboration`, Node 22 + Fluid compute, env `DATABASE_URL`,
  `DATABASE_URL_UNPOOLED`, same `COLLAB_JWT_SECRET`; serves
  `wss://forma-collab.vercel.app/api/collab`. Multi-instance sync uses the
  Postgres LISTEN/NOTIFY relay. Client reconnect handles Function max duration.
- **Collab (container alternative)**: `Dockerfile.collaboration` or
  `pnpm --filter @forma/collaboration-server start`, expose port 1234 behind TLS.
- Set web `NEXT_PUBLIC_COLLAB_URL` to the public `wss://.../api/collab` URL and
  redeploy web (inlined at build time). Keep `COLLAB_JWT_SECRET` identical in
  both projects; mismatches show `invalid-token` in the UI.
- **Images**: connect a private Vercel Blob store to the web project and ensure
  `BLOB_READ_WRITE_TOKEN` exists (otherwise serverless falls back to local disk
  and fails).

Complete instructions, environment table, verification checklist and
troubleshooting (missing migrations, `invalid-token`, Blob upload failures,
relay issues) are in [Deployment](docs/deployment.md).

## Architecture and decisions

- [Architecture](docs/architecture.md): packages, runtime topology, routes,
  principal/auth resolution, guest/invitation/asset flows, rendering/state,
  collaboration server, data ownership, limits.
- [Collaboration](docs/collaboration.md): Yjs model (elements, Y.Text, comments,
  hierarchy), undo, WebSocket auth (user/guest), read-only, revalidation,
  multi-instance Postgres relay, persistence/snapshots, offline cache, reconnects.
- [Database](docs/database.md): ERD, tables/enums/constraints/indexes,
  authorisation/deletion/cascades, migrations, local/Neon notes.
- [API reference](docs/api.md): all REST endpoints, auth modes, rate limits,
  error envelope, curl examples, WebSocket overview.
- [Security](docs/security.md), [Testing](docs/testing.md),
  [Performance](docs/performance.md), [Development](docs/development.md).
- ADRs in [`docs/decisions/`](docs/decisions/): auth + collab tokens, Yjs model +
  undo, persistence strategy, explicit board sharing, guest links, Vercel
  WebSocket collab + Postgres sync relay.

Key engineering points:

1. **Elements are nested Y.Maps** so concurrent edits to different properties
   merge; z-order is a fractional-index field, not a contended array.
2. **Undo tracks only local origins** and consumes superseded steps as no-ops
   so a single undo press never cascades into deleting a collaborator-edited
   element.
3. **Persistence merges stored state into live state before writing** under a
   per-board advisory lock, with versioning/snapshots/retries and stateless save
   acks.
4. **WebSocket auth re-checks the database**; tokens carry no role, viewers are
   read-only connections blocked from mutating, access/guest-link changes
   publish Postgres invalidation notifications, and connections revalidate every
   15 s.
5. **Multi-instance collaboration** relays Yjs updates/awareness via Postgres
   LISTEN/NOTIFY (inline small or `collab_sync_events` for large) so Vercel
   Function instances stay in sync without Redis; storage remains merge-safe.
6. **Rendering avoids full-document React updates**: per-element Y.Map
   subscriptions, imperative drag previews with throttled commits, DOM cursor/
   text overlays, and a React-Konva stage with grid/objects/overlay layers.
7. **Guest access is board-scoped and re-derived on every request** from active
   guest links; guest boards use synthetic non-login owners and private owner
   links, and hidden/blocked from account-only features.

## Security notes

- Sessions and guest cookies are httpOnly; guest cookies are signed, board-
  scoped and re-validated against DB on every request/revalidation.
- Authorisation is enforced in services on every operation (404 vs 403, role
  hierarchy) and re-enforced by the collaboration server; shared access helpers
  in `packages/db/src/access.ts` are the single source of truth.
- Request bodies/query params are validated with Zod; API errors never leak
  stack traces/SQL. Rate limits are shared in Postgres across instances.
- Images are validated from real bytes/dimensions with `sharp` (10 MB / 50M px),
  stored privately and served only after viewer access checks.
- Invitation tokens are stored hashed; invite/guest links are revocable/expiring
  bearer tokens; secrets live only in env vars.
- See [Security](docs/security.md) for the full model and hardening notes.
