# Testing Guide

Forma uses a layered test strategy: fast pure unit tests for the canvas engine
and UI, real-database integration tests for HTTP/DB/WebSocket behaviour, and
browser end-to-end tests for multi-context collaboration and workflow
regression.

```mermaid
flowchart TD
  E2E["E2E — Playwright Chromium<br/>14 tests across 9 specs (workflow, collab, access, reconnect, guest/templates, comments/components, perf, axe, visual)"]
  Integration["Integration — Vitest + real PostgreSQL<br/>web APIs/DB (55) + collab WS server (21)"]
  Unit["Unit — Vitest + RTL<br/>shared (12) + canvas-core (129) + collaboration (14) + web (56)"]
  E2E --> Integration --> Unit
```

## 1. Suites at a glance

| Suite | Location | Runner | Count | Database/WS? |
| --- | --- | --- | ---: | --- |
| Shared | `packages/shared/tests` | Vitest | 12 | No |
| Canvas core | `packages/canvas-core/tests` (20 files) | Vitest | 129 | No |
| Collaboration helpers | `packages/collaboration/tests` (2 files) | Vitest | 14 | No |
| Web unit | `apps/web/tests/unit` (15 files) | Vitest + jsdom + Testing Library | 56 | No |
| Web integration | `apps/web/tests/integration` (7 files) | Vitest | 55 | Real Postgres (`TEST_DATABASE_URL`) |
| Collab integration | `apps/collaboration/tests/integration` (2 files) | Vitest | 21 | Real Postgres + real Hocuspocus over WebSockets |
| E2E | `apps/web/e2e` (9 specs) | Playwright Chromium | 14 tests | Postgres + web + collab servers |
| Perf budget | `apps/web/scripts/bench-budget.ts` | tsx | 7 checks | In CI `quality` job |
| **Total** | | | **211 unit + 76 integration + 14 E2E tests** | |

Counts reflect the current repository; run commands to confirm on your branch.

## 2. Running tests

```bash
# Unit: no database needed
pnpm test:unit

# Integration: requires TEST_DATABASE_URL (migrations applied/truncated by tests)
pnpm test:integration

# E2E: requires Chromium; starts collab + web servers unless E2E_BASE_URL is set
pnpm --filter @forma/web exec playwright install chromium
pnpm test:e2e
```

Individual packages:

```bash
pnpm --filter @forma/canvas-core test
pnpm --filter @forma/shared test
pnpm --filter @forma/collaboration test
pnpm --filter @forma/web test:unit
pnpm --filter @forma/web test:integration
pnpm --filter @forma/collaboration-server test:integration
pnpm --filter @forma/web test:e2e
```

Environment requirements:

- Integration tests read `DATABASE_URL`/`TEST_DATABASE_URL` from root `.env` or
  the environment; the web integration suite migrates and truncates the test
  database between tests and resets rate-limit rows. Never point
  `TEST_DATABASE_URL` at production.
- Collab integration starts its own Hocuspocus server on a free local port with
  `TEST_DATABASE_URL`; it uses real `@hocuspocus/provider` + `ws` clients and
  waits for sync/persistence assertions with polling helpers.
- E2E `playwright.config.ts` loads `.env`, starts
  `pnpm --filter @forma/collaboration-server start` and `pnpm dev` (or
  `E2E_WEB_COMMAND=pnpm start` in CI), runs Chromium desktop viewport
  1440×900, workers 1, retries 1 in CI, traces on first retry, screenshot on
  failure.

### CI pipeline

`.github/workflows/ci.yml`:

```mermaid
flowchart LR
  A["checkout"] --> B["pnpm install --frozen-lockfile"]
  B --> C["pnpm lint"]
  C --> D["pnpm typecheck"]
  D --> E["pnpm test:unit"]
  E --> F["pnpm db:migrate"]
  F --> G["pnpm test:integration"]
  G --> H["pnpm build"]
  H --> I["E2E job: migrate + build + Playwright install + pnpm test:e2e"]
  I --> J["upload Playwright report on failure"]
```

Postgres 16 service container provides `forma_test`; CI sets auth/collab
secrets and `NEXT_PUBLIC_COLLAB_URL=ws://127.0.0.1:1234`.

## 3. What each suite covers

### `@forma/shared` (12)
- Role helpers (`boardRoleAtLeast`, `canEditBoard`, `canManageBoard`,
  `highestBoardRole`) and validation schemas (register/sign-in/board/workspace/
  invite/guest/template/pagination etc).

### `@forma/canvas-core` (129 across 20 files)
- Geometry: rects, points rotation, bounds/rotation, viewport zoom-at-cursor,
  pan, fit bounds, snapping.
- Objects: element schemas/factories, palettes/theme, text metrics/wrapping,
  connector routing/anchors/labels, image crop.
- Engine: create/patch/move/delete elements, z-order fractional indexing,
  arrange align/distribute, clipboard/copy/paste, hierarchy (groups, frames,
  text-in-shape `containerId`), components normalization.
- Text/comments: collaborative text helpers, comment threads/replies/resolve.
- History: local undo/redo across replicas, gesture grouping, superseded steps
  protection, remote edits surviving undo.
- Selection/spatial: hit testing (including ellipse/diamond), marquee, culling,
  spatial index, bounds.
- Export/scale: SVG serialization (opacity, hidden exclusion, images, labels),
  500-element scaling scenarios, benchmark helpers.

### `@forma/collaboration` (14)
- Token signing/verification (claims, guest claims/link id, expiry, tamper,
  wrong secret, weak secret, malformed tokens).
- Stateless persisted message encode/decode guards.
- Awareness create/parse/collect/color helpers and malformed state rejection.

### `apps/web` unit (56 across 15 files)
- Auth form validation/error handling and redirects; guest/invite/invitation
  UI helpers.
- Canvas: tool palette permissions, node geometry conversion, freehand
  simplification, canvas UI interactions, collaborative text component,
  comments, minimap, offline status, sketch toggle, command palette.
- State/cache: Zustand store logic, IndexedDB board cache restore/debounce/
  clear/failure, dashboard URL filters, board templates decode checks, route
  error fallback, theme.

### Web integration (55 across 7 files)
- `api.test.ts`: auth requirements/forged cookies/sign-in validation; workspace
  isolation/CRUD; board CRUD/permissions; member invites/role changes/removal;
  collab token minting/guest claims; implicit workspace owner; cascades;
  pagination; version history list/preview/restore; deletion.
- `features.test.ts`: templates, dashboard discovery filters/favorites/archive/
  duplicate/move, previews/SVG, local image upload/validation/serving, member &
  guest invite links, guest join/leave/upload/revocation/expiry, guest-started
  boards with templates and owner permissions, link management.
- `invitations.test.ts`: board/workspace email invitations, tokens, resend,
  revoke, accept/reject, email notification log/outbox, access effects.
- `components.test.ts`: reusable component CRUD/normalization/permissions.
- `rate-limit.test.ts`: shared limiter behaviour/429 + Retry-After.
- `db.test.ts`: clean-schema migration creates all 18 tables/enums; idempotent
  re-apply; constraints/uniqueness/enums; cascades/restrict; guest/asset
  constraints.

### Collab integration (21 across 2 files)
- Auth matrix: editor/owner read-write, viewer read-only, forged/expired/wrong
  secret/board mismatch/outsider/workspace-only/missing board; guest links with
  link role, revocation and expiry; mismatched guest board.
- Live sync: creation/move/style across clients, concurrent different-field
  merges, viewer mutations rejected, guest-editor ↔ owner bidirectional sync.
- Awareness: presence/cursor propagation and cleanup.
- Persistence: debounced acks, reload, snapshot policy/pruning, merge-before-
  write across writers, deleted-board no-op, reconnect with offline edits.
- Permission changes: demotion/removal revalidation, closes/rejects reconnect,
  owner reopen/document safety.

### E2E Playwright (14 tests across 9 specs)
1. `workflow.spec.ts`: sign up → workspace → template/blank board → create
   shapes/sticky/text/connector, edit text, tool retention, reload persistence,
   PNG/SVG export, rename.
2. `collaboration.spec.ts`: two browser contexts; invite by email; presence
   avatars, live remote cursors, live rectangle creation/move, saved state.
3. `access-control.spec.ts`: outsider denied → viewer read-only → editor
   promoted → removed/denied on reload.
4. `reconnection.spec.ts`: disconnect/reconnect convergence with persisted
   elements asserted directly in Postgres.

## 4. Test infrastructure

### Web integration helpers (`apps/web/tests/integration/helpers.ts`)
- `resetDatabase()`: drains pool, runs migrations, truncates tables cascade,
  resets rate limits.
- `signUp(name)`: invokes Better Auth sign-up handler with real HTTP request,
  returns user `{id,name,email,cookie}`.
- `call(handler, {method,path,cookie,body,rawBody,params})`: invokes a Next
  route handler directly with a synthetic `Request`, parses JSON, returns
  `{status,json,response}` so tests can inspect Set-Cookie/headers.
- `expectErrorShape(result, status, code)` asserts status + error envelope.
- `guestCookieFrom(result, boardId)` extracts `forma_guest_<boardId>` cookie.
- Test env `setup-env.ts` loads `.env` and sets `FORMA_DISABLE_AUTH_RATE_LIMIT`
  for deterministic auth tests.

### Collab integration harness (`apps/collaboration/tests/integration/collab.test.ts`)
- Starts Hocuspocus via `createCollabServer` on a free port with test DB and
  secret; seeds users/workspace/board/members/guest links in `beforeEach`;
  truncates tables (cascade) between tests.
- `connectClient` wraps `createBoardConnection` with `ws` polyfill and records
  status/scopes/auth failures/persisted acks; `waitFor` polls with timeout.
- Direct DB helpers create/inspect persisted Yjs docs (`loadBoardDocument`,
  `storeBoardDocument`) and mutation assertions via `materialized` elements.
- `freePort`, `dropClient`, `seed` fixtures keep tests isolated.

### E2E helpers (`apps/web/e2e/helpers.ts`, `db.ts`)
- `signUp`, `createWorkspace`, `createBoard`, `waitForCanvas`, `clickCanvas`,
  `dragOnCanvas`, `moveCursorOnCanvas`, `inviteFromShareDialog`,
  `expectSelectable`.
- `db.ts` opens a `pg` Pool from `DATABASE_URL`, reads persisted Yjs state via
  `materializeElements`, and `waitForPersistedElements` polls Postgres directly
  so E2E tests verify real persistence, not just UI.

## 5. Writing good tests

- **Prefer pure tests** in `canvas-core` for engine changes; assert serialized
  output/geometry/undo rather than DOM.
- **Use route handlers directly** in integration tests; avoid mocking DB or
  auth—real Postgres catches migrations/constraints/transactions. Clean up via
  `resetDatabase()` or unique fixtures.
- **Use `waitFor`/polling** for async hub events (WebSockets, debounced saves);
  avoid arbitrary sleeps except where explicitly waiting for a negated condition
  (e.g. assert no update after viewer mutation).
- **Assert authorization** for every new route (401, 403, 404, guest paths)
  and rate-limit/cost-sensitive routes.
- **Add a template decode test** if adding templates; **add table/enum checks**
  in `db.test.ts` for migrations.
- **Use `data-testid`** from UI for E2E selectors; keep tests independent by
  creating unique accounts/boards.
- **Don't point tests at production**; `TEST_DATABASE_URL` is truncated.

## 6. Coverage notes and remaining gaps

Implemented in addition to the suites above:

- **Two-instance relay/health/limits integration test**
  (`apps/collaboration/tests/integration/relay-health.test.ts`): starts two
  `createCollabServer` instances against the test DB and asserts relayed Yjs
  updates, relayed awareness, health/metrics endpoints, schema-invalid element
  stripping and connection closure on board deletion.
- **E2E** (`apps/web/e2e/`): guest template deep link, signed-in template deep
  link, guest link creation/joining/live editing (`guest-templates.spec.ts`),
  comment thread create/reply/resolve/persist (`comments-components.spec.ts`),
  component library save/insert, 500-element board load/drag performance
  budget (`performance.spec.ts`), axe WCAG A/AA checks on public and
  signed-in pages (`accessibility.spec.ts`), and visual regression baselines
  for landing/sign-in (`visual.spec.ts` with committed snapshots).
- **CI performance budget**: `pnpm --filter @forma/web bench:budget` fails CI
  when 500-element canvas-core operations exceed generous thresholds.
- **Hardening integration tests** (`hardening.test.ts`) cover health, audit
  log, quota enforcement, verification/reset emails, password reset and
  account deletion; unit fallback test covers the in-process rate limiter.

Remaining gaps:

- Screenshot baselines are only for the landing and sign-in pages; add board
  workspace and dialog visual states as the UI evolves.
- No load/soak test for hundreds of concurrent WebSocket clients or a
  production multi-instance relay soak test.
- No automated accessibility audit inside the Konva canvas (DOM UI is covered
  by axe); canvas keyboard/screen-reader workflows would need custom checks.
- OAuth provider flows are not exercised in E2E without real provider
  credentials; email delivery uses the logged/outbox provider in tests.
