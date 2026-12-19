# Development Guide

This guide gets a contributor from a fresh clone to running, testing and
extending Forma. For production operations see [Deployment](deployment.md).

## 1. Prerequisites

- **Node.js ≥ 22** (repo pins `pnpm@12.29.0` via `packageManager`).
- **pnpm v12** (`corepack enable` or install globally).
- **PostgreSQL 16+** (local package, Docker, or a hosted dev branch).
- Optional: Chromium for Playwright E2E tests (`pnpm --filter @forma/web exec playwright install chromium`).

```bash
node --version   # v22+
pnpm --version
```

## 2. Quick local setup

```bash
# 1. Install workspace dependencies
pnpm install

# 2. Environment
cp .env.example .env
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"  # run twice for secrets
# edit .env with generated BETTER_AUTH_SECRET and COLLAB_JWT_SECRET

# 3. PostgreSQL (Docker example)
docker run --name forma-pg -e POSTGRES_PASSWORD=postgres -p 5432:5432 -d postgres:16
# or local psql/Termux: see below; create forma_dev and forma_test

# 4. Apps read root .env through symlinks
ln -sf ../../.env apps/web/.env
ln -sf ../../.env apps/collaboration/.env

# 5. Apply migrations
pnpm db:migrate

# 6. Start web (http://localhost:3000) + collaboration server (ws://localhost:1234)
pnpm dev
```

### Local PostgreSQL options

**Docker:**

```bash
docker run --name forma-pg -e POSTGRES_PASSWORD=postgres -p 5432:5432 -d postgres:16
docker exec forma-pg createdb -U postgres forma_dev
docker exec forma-pg createdb -U postgres forma_test
# DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/forma_dev
# TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/forma_test
```

**Termux / Android** (used by the original dev environment):

```bash
pkg install postgresql
initdb -D "$HOME/.local/share/forma-pg/data" -U postgres -A trust --locale=C -E UTF8
scripts/pg.sh start
createdb -h 127.0.0.1 -U postgres forma_dev
createdb -h 127.0.0.1 -U postgres forma_test
```

`scripts/pg.sh start|stop|status|logs` manages the local cluster using
`FORMA_PGROOT` (default `~/.local/share/forma-pg`) and `FORMA_PGPORT` (5432).

### Environment variables (development)

`.env.example` documents every variable. Minimum for local dev:

```bash
DATABASE_URL=postgresql://postgres@127.0.0.1:5432/forma_dev
TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:5432/forma_test
BETTER_AUTH_SECRET=<random>
BETTER_AUTH_URL=http://localhost:3000
NEXT_PUBLIC_APP_URL=http://localhost:3000
NEXT_PUBLIC_COLLAB_URL=ws://localhost:1234
COLLAB_JWT_SECRET=<random, >=16 chars>
```

No Blob token locally → images use `.data/uploads` (gitignored). No Resend key
→ invitation emails are logged and stored in `email_notifications`.

## 3. Repository tour

```text
forma/
├── apps/
│   ├── web/                        Next.js 16 App Router UI + REST API
│   │   ├── src/app/                routes: /, auth, dashboard, workspaces, boards, guest, invite, invitation, settings, /api/*
│   │   ├── src/components/         design system primitives + dialogs/tooltips/theme
│   │   ├── src/features/
│   │   │   ├── auth/               sign-in/up forms, guest start/join, invite/invitation UI
│   │   │   ├── canvas/             BoardWorkspace, React-Konva stage, store, actions, hooks, export, uploads
│   │   │   ├── dashboard/          dashboard/sidebar/board cards/dialogs/member dialog
│   │   │   ├── boards/server/      board service, templates, snapshots, preview, filters, assets
│   │   │   ├── members/server/     board/workspace members, invite links, guest boards
│   │   │   ├── invitations/server/ pending/historical email invitations + responses
│   │   │   ├── components/server/  personal reusable component library
│   │   │   ├── workspaces/server/  workspace CRUD + access
│   │   │   ├── shell/              app header/user menu
│   │   │   ├── settings/           account profile/password UI
│   │   │   ├── command-palette/    Ctrl/⌘K command palette
│   │   │   └── access/             access denied UI
│   │   ├── src/lib/
│   │   │   ├── server/             auth, guest, board-access, api errors, rate limit, db, env, assets, email, notify
│   │   │   ├── api-client.ts       browser fetch wrapper/error normalization
│   │   │   ├── auth-client.ts      Better Auth client
│   │   │   ├── board-cache.ts      IndexedDB offline cache
│   │   │   └── utils.ts            cn/misc helpers
│   │   ├── scripts/                vercel-migrate.mjs, seed-demo.ts, bench-core.ts, bench-budget.ts, cleanup-assets.ts
│   │   ├── tests/                  unit (Vitest/RTL) + integration (real Postgres)
│   │   ├── e2e/                    Playwright specs + persistence DB helpers
│   │   └── vercel.json? (no) / next.config.ts / vitest configs
│   └── collaboration/              Hocuspocus v4 server
│       ├── src/
│       │   ├── server.ts           standalone container/local entrypoint
│       │   ├── env.ts              env loading/defaults
│       │   ├── auth/authenticate.ts token verify + user/guest DB access
│       │   ├── persistence/        load/store, advisory lock, snapshots
│       │   └── rooms/              collabServer hooks, revalidation registry, Postgres sync relay
│       ├── vercel/collab.ts        Vercel Node function entrypoint
│       ├── scripts/build-vercel.mjs esbuild bundler for api/collab.js
│       ├── api/collab.js           placeholder overwritten by Vercel build
│       ├── vercel.json             outputDirectory "." + maxDuration
│       └── tests/integration/      real Postgres + WebSocket tests
├── packages/
│   ├── shared/                     roles/limits/colours/templates constants, DTOs, Zod schemas
│   ├── canvas-core/                pure engine (geometry, schemas, commands, comments, text, undo, exports)
│   ├── collaboration/              token/auth helpers, provider wrapper, awareness, protocol
│   └── db/                         Drizzle schema, migrations, access queries, clients, CLI
├── docs/                           documentation + diagrams
├── scripts/pg.sh                   local PostgreSQL helper
├── Dockerfile.collaboration        container image for collaboration server
├── .github/workflows/ci.yml        lint/typecheck/unit/integration/build + Playwright E2E
└── .env.example
```

### Package dependency graph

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
```

Internal packages export TypeScript source directly (`exports: "./src/index.ts"`).
Next transpiles them (`transpilePackages`), collaboration runs through `tsx` or
the Vercel esbuild bundle. There is no separate package build step.

## 4. Scripts

| Command | What it runs |
| --- | --- |
| `pnpm dev` | Web (`next dev --webpack -p 3000`) + collaboration (`tsx watch src/server.ts`) in parallel |
| `pnpm dev:web` / `pnpm dev:collab` | One app |
| `pnpm build` | Web production build (runs migrations if `VERCEL=1`) + collab typecheck |
| `pnpm start` | Start both production builds |
| `pnpm lint` / `pnpm typecheck` | ESLint + strict TypeScript monorepo |
| `pnpm test:unit` | shared + canvas-core + collaboration + web unit Vitest suites |
| `pnpm test:integration` | Web integration (real Postgres) then collab integration (real WS/DB) |
| `pnpm test:e2e` | Playwright specs (starts collab + web via `playwright.config.ts`) |
| `pnpm db:generate` | Drizzle Kit migration generation |
| `pnpm db:migrate` | Apply committed migrations (loads root `.env`) |
| `pnpm db:reset` | Drop/recreate schemas + migrate (dev only, refuses production) |
| `pnpm --filter @forma/web demo:seed <email>` | Seed demo workspace + 14-element board for an existing user |
| `pnpm --filter @forma/web bench` | Run canvas-core benchmark (see performance.md) |
| `pnpm --filter @forma/web bench:budget` | CI 500-element performance budgets |
| `pnpm --filter @forma/web cleanup:assets [--dry-run]` | Remove unreferenced stored images older than the grace window |

`apps/web/package.json` also has `vercel-build` (migration script + Next build)
used by Vercel.

## 5. Conventions

### Server code

- Route handlers in `app/api/**/route.ts` stay thin: auth/principal resolution,
  validation, call service, return `jsonOk` / `NextResponse`. Wrap handlers in
  `route(async () => { ... })` so `ApiError`/Zod become consistent responses.
- Domain logic lives in `features/*/server/*.ts`; services validate access via
  `requireBoardAccess` / `requireBoardAccessForActor` / `requireUser`.
- Never trust user ids, roles, board ids or guest identities from request
  bodies; resolve identity server-side.
- Input schemas live in `packages/shared/src/validation/schemas.ts`; export
  inferred `*Input` types.
- Database writes that change access/board/roles call
  `notifyBoardAccessChanged(db, boardId)` so collab instances revalidate.
- Use transactions for multi-table invariants (board create/duplicate/guest
  start, persistence store, restore safety snapshot).
- Error messages should be safe for clients; log internal details server-side.

### Database changes

1. Edit Drizzle schema in `packages/db/src/schema/*`.
2. Run `pnpm db:generate` → new SQL + snapshot/journal entries in
   `packages/db/src/migrations/` (commit them).
3. Run `pnpm db:migrate` locally.
4. Update `apps/web/tests/integration/db.test.ts` table/enum expectations if
   needed and add constraint tests.
5. Update [Database docs](database.md) ERD/table list.

### Canvas logic

- Pure logic goes in `packages/canvas-core` (no React/DOM/global state) and gets
  unit tests. UI layers in `apps/web/src/features/canvas` should call commands
  rather than mutating Yjs directly.
- Every element mutation goes through typed commands using `LOCAL_ORIGIN` and
  Zod validation; add new optional fields to both schema and `ElementPatch`
  with `null` support for clearing where relevant.
- Keep rendering subscriptions per-element (`useElement`/`useSyncExternalStore`);
  avoid selecting whole document into one large component.
- Keep gestures in local origin/stopCapturing boundaries so undo groups work.
- Update clipboard/components/frame/container remapping when adding relation
  ids.

### UI

- Use design tokens/Tailwind classes and existing primitives (`Button`, `Dialog`,
  `DropdownMenu`, `Input`, `Badge`, `Avatar`, `Spinner`, `SimpleTooltip`) and
  `apiFetch`/`errorMessage` for API calls.
- Add `data-testid` attrs for E2E-relevant controls; keep accessible
  labels/roles (`aria-label`, `role="alert"` etc.).
- Support light/dark via tokens; respect `prefers-reduced-motion` for new
  animations.
- Add loading/error/empty states matching surrounding components.

## 6. Common contributor workflows

### Add an API endpoint

1. Define Zod input/DTO in `packages/shared` if needed.
2. Add/extend service in `apps/web/src/features/<domain>/server/`.
3. Add `app/api/**/route.ts` with `route()` wrapper, param validation, auth and
   rate limit where appropriate.
4. Add integration tests using `call(handler, { cookie, params, body })` from
   `apps/web/tests/integration/helpers.ts`.
5. Update [API docs](api.md).

### Add a canvas element type or field

1. Add/extend schema in `packages/canvas-core/src/objects/types.ts`; add factory
   defaults in `factories.ts` if new type.
2. Add command handling in `engine/commands.ts` and clipboard/component
   normalization in `engine/clipboard.ts`/`components.ts` if needed.
3. Render in `apps/web/src/features/canvas/components/ElementContent.tsx`; add
   hit-test/bounds/export support (`objects/bounds.ts`, `export/svg.ts`).
4. Update selection/transform logic (`CanvasStage.tsx`, `node-transform.ts`)
   and context toolbar controls.
5. Add unit tests in `packages/canvas-core/tests` and UI/unit tests.

### Add a board template

1. Add ID/name/description in `packages/shared/src/constants/templates.ts`.
2. Build its Yjs state in `apps/web/src/features/boards/server/templates.ts`
   and add the switch case.
3. Add landing template card (`apps/web/src/app/page.tsx`) and verify guest
   start/dashboard dialog pick it up via `BOARD_TEMPLATES`.
4. Add decode/validation in `apps/web/tests/unit/templates.test.ts`.

### Add a migration

See [Database changes](#database-changes). Vercel production applies new
migrations automatically via `scripts/vercel-migrate.mjs` during build.

### Add a test

- **Canvas/shared logic**: add `*.test.ts` under `packages/<pkg>/tests`.
- **Web unit**: `apps/web/tests/unit/*.test.tsx`; use Testing Library + jsdom;
  mock `next/navigation` and API as existing tests do.
- **Web integration**: `apps/web/tests/integration/*.test.ts`; uses real
  Postgres (`TEST_DATABASE_URL`), imports route handlers directly via `call()`;
  `resetDatabase()` truncates tables/migrations; `signUp()` creates a real
  Better Auth account and returns session cookie.
- **Collab integration**: `apps/collaboration/tests/integration/collab.test.ts`;
  starts a real Hocuspocus server, connects `@hocuspocus/provider` over `ws`
  using `createBoardConnection`, asserts DB persistence/state.
- **E2E**: `apps/web/e2e/*.spec.ts`; helpers in `e2e/helpers.ts`, direct DB
  assertions in `e2e/db.ts`; two browser contexts for collaboration/access tests.

## 7. Seeding and benchmarking

```bash
# Seed demo data for an existing signed-up user
pnpm --filter @forma/web demo:seed you@example.com

# Benchmark canvas-core on 100/300/500 elements
pnpm --filter @forma/web bench
```

The seed script writes a valid encoded Yjs document directly (workspace, board,
membership, 14-element board). The benchmark writes results to the console; see
`docs/performance.md` for recorded numbers and methodology.

## 8. Debugging

- **Web logs**: terminal running `pnpm dev`; production via Vercel logs.
- **Collab logs**: terminal running `pnpm dev:collab` (quiet Hocuspocus, custom
  `[collab]` logs); production via collaboration host logs.
- **Database inspection**:
  ```bash
  psql "$DATABASE_URL" -c '\dt'
  psql "$DATABASE_URL" -c 'select id,title,updated_at from boards order by updated_at desc limit 5'
  psql "$DATABASE_URL" -c 'select board_id,version,updated_at from board_documents limit 5'
  ```
  Or use Drizzle Studio/provider console.
- **Reset dev DB**: `pnpm db:reset` (only when `NODE_ENV !== production`).
- **Clear rate limits**: delete from `rate_limits` or restart tests (they reset
  limits); on DB errors a bounded per-instance in-memory limiter takes over.
- **Offline cache issues**: DevTools → Application → IndexedDB →
  `forma-board-cache`; clear site data or delete entries; sign-out clears cache.
- **Guest cookies**: named `forma_guest_<boardId>`; inspect in DevTools cookies
  or clear to leave a board. Changing `COLLAB_JWT_SECRET` invalidates old guest
  cookies and collab tokens.
- **Collab token debugging**: call `POST /api/boards/:id/collab-token` with
  cookie; paste token into jwt.io or verify with `verifyCollabToken` locally;
  confirm same `COLLAB_JWT_SECRET` on web/collab.
- **Stuck sync/persistence**: check collaboration logs for failed stores; inspect
  `board_documents.version/updated_at`; confirm `board_snapshots`; retry via UI
  or restart collab. The retry timer runs every 5 s.
- **Playwright failures**: `pnpm --filter @forma/web exec playwright test --ui`
  or inspect `playwright-report/`; E2E starts collab + web itself unless
  `E2E_BASE_URL` is set.
- **Vercel build issues**: `vercel logs --project <name>` / `vercel inspect
  <deployment> --logs`; ensure env vars are set for the target environment
  (Production vs Preview) and `NEXT_PUBLIC_*` changes trigger a rebuild.

## 9. Local limitations

- Next runs in webpack mode for cross-platform support; don't switch to
  Turbopack without verifying native bindings on all dev platforms.
- Chromium/Playwright is unavailable on Android/Termux; E2E runs in CI.
- The local collaboration server is a single node process; multi-instance relay
  is active too and can be tested by running two servers with the same DB,
  `COLLAB_JWT_SECRET`, and different `COLLAB_PORT`s.
- Vercel Node Function `api/collab.js` is a small committed placeholder that is
  overwritten during Vercel builds; don't commit the 1.6 MB bundle locally.
