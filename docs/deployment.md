# Deployment Guide

Forma has three deployable pieces:

1. **Web app** (`apps/web`) — Next.js 16 on Vercel (or any Node 22 host).
2. **Collaboration server** (`apps/collaboration`) — Hocuspocus WebSockets; the
   recommended production setup is a second Vercel project using the Node
   Function WebSocket support in this repo, or a long-lived container from
   `Dockerfile.collaboration`.
3. **Backing services** — PostgreSQL (Neon/Supabase/Railway), Vercel Blob for
   private images, and optionally Resend for invitation emails.

![System architecture](diagrams/system-architecture.svg)

```mermaid
flowchart LR
  Users["Users"] -->|"HTTPS"| Web["Vercel project forma<br/>apps/web"]
  Users -->|"WSS /api/collab"| Collab["Vercel project forma-collab<br/>apps/collaboration"]
  Web -->|"POST /collab-token"| Web
  Web -->|SQL pooled| DB[("Neon PostgreSQL")]
  Collab -->|SQL pooled + direct LISTEN| DB
  Web -->|"private uploads"| Blob[("Vercel Blob forma-uploads")]
  Web -->|"emails (optional)"| Resend["Resend"]
  Web -.->|"pg_notify invalidation"| DB
  DB -.->|"notify sync + invalidation"| Collab
  GitHub["GitHub master"] -->|"auto deploy"| Web
  GitHub -->|"auto deploy"| Collab
```

## 1. Environment variables

Copy `.env.example` for local development. Production variables:

| Variable | Used by | Required | Notes |
| --- | --- | --- | --- |
| `DATABASE_URL` | web, collab, DB CLI | ✅ | Pooled PostgreSQL URL (Neon pooler works). Used by REST/collab queries. |
| `DATABASE_URL_UNPOOLED` | collab relay | recommended | Direct/non-pooler URL used for `LISTEN`/`NOTIFY` session; falls back to `DATABASE_URL` if unset. |
| `TEST_DATABASE_URL` | integration tests | tests only | Separate DB/branch; tests migrate/truncate it. |
| `BETTER_AUTH_SECRET` | web | ✅ | Long random secret for Better Auth sessions/tokens. |
| `BETTER_AUTH_URL` | web | ✅ | Public web URL, e.g. `https://forma-delta-six.vercel.app`. |
| `NEXT_PUBLIC_APP_URL` | web | ✅ | Public app URL (used in metadata/client links). |
| `NEXT_PUBLIC_COLLAB_URL` | web build/runtime | ✅ | Browser WebSocket URL, e.g. `wss://forma-collab.vercel.app/api/collab`. Inlined at build time; redeploy after changing. |
| `COLLAB_JWT_SECRET` | web + collab | ✅ | Shared HS256 secret ≥ 16 chars. Must be **identical** in both projects. Also signs guest-session cookies. |
| `COLLAB_PORT` / `COLLAB_HOST` | container collab | optional | Defaults `1234` / `0.0.0.0` (not used by Vercel Function). |
| `COLLAB_REVALIDATE_INTERVAL_MS` | collab | optional | Default `15000`. |
| `COLLAB_PERSIST_DEBOUNCE_MS` / `COLLAB_PERSIST_MAX_DEBOUNCE_MS` | collab | optional | Defaults `1500` / `8000`. |
| `COLLAB_SNAPSHOT_EVERY` / `COLLAB_SNAPSHOT_INTERVAL_MS` / `COLLAB_SNAPSHOT_RETENTION` | collab | optional | Defaults `25` / `300000` / `20`. |
| `COLLAB_MAX_PAYLOAD_BYTES` | collab | optional | Default `1500000`. |
| `COLLAB_RETRY_FAILED_STORES_MS` | collab | optional | Default `5000`. |
| `COLLAB_CONNECTION_TIMEOUT_MS` | collab | optional | Default `30000`. |
| `BLOB_READ_WRITE_TOKEN` | web | production uploads | Added automatically when a Vercel Blob store is connected; enables `vercel-blob` driver and private direct uploads. |
| `ASSET_STORAGE_DRIVER` | web | optional | `local` or `vercel-blob`; defaults to blob when token present, else local. Must be `vercel-blob` (or unset with token) on serverless production. |
| `ASSET_LOCAL_DIR` | web | local only | Default `.data/uploads`; not writable on Vercel serverless. |
| `RESEND_API_KEY` | web | optional | When set, invitation/password-reset/verification emails are sent through Resend; otherwise logged/recorded in `email_notifications`. |
| `EMAIL_FROM` | web | optional | From header for Resend; default `Forma <onboarding@resend.dev>`. |
| `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` | web | optional | Enables “Continue with GitHub” when both are set. Callback: `<BETTER_AUTH_URL>/api/auth/callback/github`. |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | web | optional | Enables “Continue with Google” when both are set. Callback: `<BETTER_AUTH_URL>/api/auth/callback/google`. |
| `FORMA_ERROR_REPORT_URL` / `FORMA_ERROR_REPORT_TOKEN` | web + collab | optional | POST structured errors as JSON to an external collector (Bearer token optional). |
| `FORMA_DISABLE_AUTH_RATE_LIMIT` | web | test only | Set to `1` only in test environments if needed. |

See the [Operations runbook](operations.md) for health/metrics endpoints,
backup/restore, migration rollback, orphan asset cleanup and audit logs.

Never commit `.env` files or secrets. Generate secrets with:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

## 2. Database setup (Neon / Supabase / Railway)

1. Create a PostgreSQL project/database (PostgreSQL 16+).
2. Create/copy two connection strings:
   - **Pooled** URL for `DATABASE_URL` (web + collab query traffic/sync relay
     publish).
   - **Unpooled/direct** URL for `DATABASE_URL_UNPOOLED` (collab relay
     `LISTEN` connection).
3. Apply migrations:
   ```bash
   DATABASE_URL="<pooled-url>" pnpm db:migrate
   ```
   On Vercel, migrations run automatically during web builds (see §3) using
   `DATABASE_URL`; manual runs are still supported.
4. Verify tables (`\dt` or the SQL in `apps/web/tests/integration/db.test.ts`).
   Migration `0007` adds guest link kind + nullable asset creator; `0008` adds
   `collab_sync_events`; `0009` adds the `workspace_activity` audit log.

### Backup/recovery tips

- Use your provider's automated backups/PITR; the full restore procedure,
  migration rollback policy and orphan asset cleanup schedule are in the
  [Operations runbook](operations.md).
- Snapshots in `board_snapshots` are per-board content recovery points; they
  are not a replacement for database backups.
- Verify a restore with `GET /api/health`, the collab `/health` endpoint,
  sign-in, live editing and an image upload.

## 3. Web app on Vercel

### Setup

1. Import the repository into Vercel.
2. Project settings:
   - **Root Directory**: `apps/web`
   - **Framework Preset**: Next.js
   - **Build Command**: `pnpm build` (or default; both `build` and
     `vercel-build` run the migration script and `next build --webpack`)
   - **Node.js Version**: 22.x
   - **Install Command**: pnpm workspace install (detected automatically)
3. Configure environment variables for Production, Preview and Development:
   `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`,
   `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_COLLAB_URL`, `COLLAB_JWT_SECRET`,
   optional Resend variables.
4. Connect a **private Vercel Blob store** to the project:
   ```bash
   vercel storage create forma-uploads --type blob --access private --region fra1
   vercel storage connect forma-uploads --project forma --environment production \
     --environment preview --environment development --auth token --add-rw-token --yes
   ```
   This adds `BLOB_READ_WRITE_TOKEN`. If you use OIDC only, current app code
   checks `BLOB_READ_WRITE_TOKEN` to select the blob driver, so use static token
   mode (`--auth token --add-rw-token`).
5. Deploy:
   ```bash
   vercel --prod
   ```
   or push to `master` if Git is connected.

### Automatic migrations on Vercel builds

`apps/web/scripts/vercel-migrate.mjs` runs before `next build` when `VERCEL=1`:

```json
"build": "node scripts/vercel-migrate.mjs && next build --webpack",
"vercel-build": "node scripts/vercel-migrate.mjs && next build --webpack"
```

The script invokes `pnpm --filter @forma/db db:migrate` from the repo root, so
schema changes in commits are applied in the same deployment. If the migration
fails, the build fails rather than serving mismatched code. Local builds
without `VERCEL=1` skip this step.

## 4. Collaboration server on Vercel Functions (recommended)

Vercel Functions support WebSocket upgrades (Fluid compute). This repo exposes
Hocuspocus through a Node Function.

### Files

- `apps/collaboration/vercel/collab.ts` — creates DB pool + `createCollabServer`,
  starts registry/relay/retry timer, exports `handle.server.httpServer` (Vercel
  routes HTTP and WebSocket upgrades to an exported `http.Server`).
- `apps/collaboration/scripts/build-vercel.mjs` — bundles the entrypoint and
  workspace packages with esbuild into `api/collab.js` (externalizing optional
  native modules only).
- `apps/collaboration/api/collab.js` — committed placeholder file so Vercel
  detects the function path during upload; Vercel build overwrites it with the
  bundle.
- `apps/collaboration/vercel.json` — output directory `.` and function config
  (`maxDuration: 300`).

### Create and configure the project

```bash
vercel project create forma-collab
vercel link --project forma-collab --scope <team>   # from apps/collaboration
vercel project update forma-collab \
  --root-directory apps/collaboration \
  --node-version 22.x --fluid-compute --framework other

# Same values as web; DATABASE_URL_UNPOOLED is used by the LISTEN relay
vercel env add DATABASE_URL --environment production,preview,development \
  --value "<pooled-db-url>" --sensitive --yes --project forma-collab
vercel env add DATABASE_URL_UNPOOLED --environment production,preview,development \
  --value "<direct-db-url>" --sensitive --yes --project forma-collab
vercel env add COLLAB_JWT_SECRET --environment production,preview,development \
  --value "<shared-secret>" --sensitive --yes --project forma-collab

vercel deploy --prod --yes --project forma-collab
# or connect Git so pushes to master auto-deploy:
vercel git connect https://github.com/<owner>/forma.git   # from apps/collaboration
```

Then set the web project's URL and redeploy web (because `NEXT_PUBLIC_*` is
inlined at build time):

```bash
vercel env add NEXT_PUBLIC_COLLAB_URL --environment production,preview,development \
  --value "wss://forma-collab.vercel.app/api/collab" --no-sensitive --yes --project forma
vercel deploy --prod --yes --project forma
```

Verify the endpoint:

```bash
curl -sS https://forma-collab.vercel.app/api/collab
# -> Welcome to Hocuspocus!
```

### How multi-instance sync works

Vercel may run multiple Function instances for one board. `createCollabServer`
starts `PostgresSyncRelay`:

- Each instance listens on the direct Postgres connection for
  `forma_collab_sync` and `forma_collab_invalidation`.
- Yjs document updates/awareness from a connection are published via
  `pg_notify`; small updates inline (≤5 KB), larger ones stored in
  `collab_sync_events` and notified by id. Other instances apply updates with
  Hocuspocus's cross-instance origin so local clients receive them without
  scheduling persistence hooks or echo loops.
- Persistence still runs merge-before-write under an advisory lock, so
  concurrent writers never lose updates.
- Web access mutations send `forma_collab_invalidation`, closing affected
  connections immediately; periodic revalidation (15 s) is the fallback.

### Function duration behaviour

A WebSocket lives only as long as the Function instance (configured max duration
300 s in `vercel.json`). When it closes, the browser provider auto-reconnects
with a fresh 60 s collab token and reloads state from PostgreSQL. Persistence is
debounced (1.5 s / max 8 s) and flushed as connections close. Plan/tier limits
may change this value; adjust `vercel.json` if your plan supports longer runs.

## 5. Collaboration server as a container (alternative)

Use `Dockerfile.collaboration` (build context: repo root) for Railway, Render,
Fly.io, or any container host:

```bash
docker build -f Dockerfile.collaboration -t forma-collab .
docker run -p 1234:1234 \
  -e DATABASE_URL="postgresql://..." \
  -e COLLAB_JWT_SECRET="<same-secret-as-web>" \
  -e COLLAB_PORT=1234 -e COLLAB_HOST=0.0.0.0 \
  forma-collab
```

Or run directly on Node 22:

```bash
pnpm install --frozen-lockfile
pnpm --filter @forma/collaboration-server start
```

Expose port `1234` publicly behind TLS so browsers can use
`wss://<host>/`; set `NEXT_PUBLIC_COLLAB_URL` on the web project accordingly
and keep `COLLAB_JWT_SECRET` identical. The server handles SIGINT/SIGTERM by
flushing pending document stores before exiting. Postgres relay runs in this
mode too (useful if you ever run more than one container).

## 6. Email invitations (optional)

Without configuration, invitation emails are logged and stored in
`email_notifications` with status `logged`, and the invite URL is returned by
the API for copying. For real deliveries:

```bash
vercel env add RESEND_API_KEY --environment production,preview,development \
  --value "<resend-key>" --sensitive --yes --project forma
vercel env add EMAIL_FROM --environment production,preview,development \
  --value "Forma <invites@your-domain.com>" --no-sensitive --yes --project forma
```

`BETTER_AUTH_URL` / `NEXT_PUBLIC_APP_URL` are used to build invitation links
(`<base>/invitation/<token>`), so set them to the public production URL.

## 7. CI/CD

`.github/workflows/ci.yml` runs on push to `main` and PRs:

```mermaid
flowchart LR
  Push["Push / PR"] --> Quality["quality job<br/>Postgres 16 service"]
  Quality --> Install["pnpm install"]
  Install --> Lint["pnpm lint"]
  Lint --> Types["pnpm typecheck"]
  Types --> Unit["pnpm test:unit"]
  Unit --> Migrate["pnpm db:migrate"]
  Migrate --> Integration["pnpm test:integration"]
  Integration --> Build["pnpm build"]
  Build --> E2E["e2e job<br/>migrate, build, Playwright Chromium"]
  E2E --> Report["Upload Playwright report on failure"]
```

GitHub pushes to `master` also trigger Vercel production deploys for both
`forma` (web) and `forma-collab` (collaboration) once connected.

## 8. Production smoke checks

1. **Web health**: open `/`; sign up/sign in; start a guest board; verify board
   loads and save pill turns **Saved**.
2. **Collab**: open the board in two browser contexts; see presence avatars,
   live cursors, create/move shapes sync in both directions.
3. **Guest link**: Share → create Guest link → open in a private window → enter
   name → verify live editing/viewing per role; revoke link → connection closes
   and refresh is denied.
4. **Images**: upload an image as editor/guest editor; verify it renders and
   `/api/assets/:id` returns 200; try uploading as viewer (should be hidden /
   rejected).
5. **Templates**: landing template card → guest start form preselected
   template → board contains seeded elements; signed-in landing card opens New
   board dialog with template selected.
6. **History**: make edits, wait for snapshot/save, open History, preview and
   restore; confirm collaborators converge and undo works.
7. **Invitations**: invite an unknown email; verify `email_notifications` row
   and invitation link; accept from a matching account.
8. **Mobile/tablet**: check toolbar, pinch zoom/two-finger pan (if device).

## 9. Troubleshooting

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| Guest board creation returns 500 "Something went wrong" | Production DB missing migrations (e.g. `board_invite_links.kind`) | Ensure Vercel build ran `vercel-migrate.mjs`; run `DATABASE_URL=... pnpm db:migrate`; redeploy. |
| Collab shows `Sync failed … invalid-token` | `COLLAB_JWT_SECRET` mismatch between web/collab projects, missing `NEXT_PUBLIC_COLLAB_URL` (falling back to `ws://localhost:1234`), or testing Preview with different env | Set identical secret in both projects/environments; add `NEXT_PUBLIC_COLLAB_URL=wss://<collab>/api/collab` to the same envs; redeploy web (inlined at build). |
| Browser tries `ws://localhost:1234` in production | `NEXT_PUBLIC_COLLAB_URL` not set at build time | Add env and redeploy web; confirm production deployment logs/build env. |
| Collab Function returns 500 `FUNCTION_INVOCATION_FAILED` | Workspace packages not bundled / node_modules missing; `api/collab.js` placeholder still served (build did not run) | Check build logs for `pnpm run vercel-build` and generated bundle; ensure project build command is `pnpm build`/`vercel-build` default and root is `apps/collaboration`; redeploy. |
| Image upload fails with `ENOENT: … /var/task/apps/web/.data` | No Blob token / local driver used on Vercel serverless | Connect a private Vercel Blob store (`vercel storage connect … --auth token --add-rw-token`) and redeploy web so `BLOB_READ_WRITE_TOKEN` exists. |
| Image upload fails with `Vercel Blob is not configured` | Driver forced to blob without token | Remove `ASSET_STORAGE_DRIVER=vercel-blob` or add blob token. |
| Blob upload finalize fails 401/403 | `@vercel/blob` token/access mismatch; store is public? | Use private store; verify `BLOB_READ_WRITE_TOKEN` belongs to connected store; redeploy. |
| `COLLAB_JWT_SECRET must be at least 16 characters long` | Secret missing/too short | Set a 32+ byte random secret in both web and collab. |
| Sync disconnects every few minutes | Vercel Function max duration reached (300 s configured) | Expected; provider auto-reconnects. Increase `maxDuration` if plan permits. |
| Two users don't see live edits in production | Relay not connected (wrong `DATABASE_URL_UNPOOLED`, listener blocked, DB SSL) | Check collab logs for sync relay errors; confirm direct DB URL allows `LISTEN`; verify migration `0008` exists. |
| `column "kind" of relation "board_invite_links" does not exist` | Migration 0007 not applied | Run migrations/redeploy web with migration script. |
| Emails not delivered | `RESEND_API_KEY` absent or provider error | Check `email_notifications.status/error`; configure Resend and `EMAIL_FROM`; verify domain. |
| `Yjs was already imported` warning | Multiple bundles of Yjs in dev/build (known warning) | Usually harmless; ensure duplicate workspace copies aren't installed (`pnpm install --frozen-lockfile`). |
| SSL mode warning from `pg` | `pg` deprecation warning for `sslmode=require/prefer` | Harmless; can switch URL to `sslmode=verify-full` or `uselibpqcompat=true&sslmode=require` per provider docs. |

Useful diagnostics:

```bash
# Web production env list (values hidden for secrets)
vercel env ls --project forma
# Pull non-secret production config (secrets become [SENSITIVE])
vercel env pull /tmp/prod.env --environment production --yes --project forma
# Recent runtime logs
vercel logs --environment production --limit 100 --non-interactive
# Inspect a deployment/build logs
vercel inspect https://forma-delta-six.vercel.app --logs
# Collab project logs
vercel logs --project forma-collab --since 30m --non-interactive
```
