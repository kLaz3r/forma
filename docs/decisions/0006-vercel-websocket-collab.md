# ADR 0006: Vercel Function WebSocket collaboration server with Postgres sync relay

## Status
Accepted

## Context
The web app deploys to Vercel, while the Hocuspocus collaboration server was
originally designed as a single long-lived Node process on a container host.
Production needed a complete Vercel-hosted setup without adding a separate
Redis service, while still supporting multiple clients/boards and multiple
Function instances. Vercel Functions now support native WebSocket upgrades on
Fluid compute, but each connection lives on one instance and closes at the
function maximum duration. Persistence already used an advisory lock +
merge-before-write to avoid lost writes across writers, but live Yjs updates
and awareness would not cross instance boundaries.

## Decision
- Add a Vercel Node Function entrypoint at `apps/collaboration/vercel/collab.ts`
  that exports Hocuspocus's `http.Server`; esbuild bundles it (including
  workspace packages) to `api/collab.js` via `pnpm run vercel-build`. A small
  committed `api/collab.js` placeholder ensures Vercel detects the function path
  before the build runs.
- Run the collaboration server as a second Vercel project (`forma-collab`) with
  Root Directory `apps/collaboration`, Node 22, Fluid compute, max duration
  300s, and env `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, and the same
  `COLLAB_JWT_SECRET` as the web project.
- Keep the standalone Node process/`Dockerfile.collaboration` as an alternative
  container deployment; both entrypoints use the same `createCollabServer`.
- Implement `PostgresSyncRelay` in `apps/collaboration/src/rooms/syncRelay.ts`:
  - Listen on a direct Postgres connection for `forma_collab_sync` and
    `forma_collab_invalidation`.
  - Publish live document updates and awareness updates from connection
    origins; small payloads inline (≤5 KB raw base64 in a JSON notification),
    larger payloads stored in `new table collab_sync_events` and notified by
    event id; prune events after 5 minutes.
  - Ignore own origin id; apply remote document updates with Hocuspocus's
    `{ source: "redis" }` origin and awareness via
    `applyAwarenessUpdate(..., { source: "redis" })`, so updates broadcast to
    local connections, skip persistence hooks on the receiving instance, and
    never re-publish.
  - Reuse the same listener for immediate access invalidation.
- On Vercel, run the web app's committed migrations before `next build` via
  `VERCEL=1 node apps/web/scripts/vercel-migrate.mjs` so schema changes (e.g.
  guest link kind, sync events table) apply automatically with deployments.
- Store private board images in a connected Vercel Blob store with static
  `BLOB_READ_WRITE_TOKEN`; local disk remains dev-only.

## Consequences
- One Vercel account hosts both apps; `NEXT_PUBLIC_COLLAB_URL` points to
  `wss://<collab-project>.vercel.app/api/collab`, and both projects auto-deploy
  from `master`.
- Clients on different Function instances receive each other's live edits and
  awareness; persistence merge-before-write remains the source of truth.
- WebSocket connections close when the Function hits max duration; the existing
  automatic reconnect with a fresh collab token handles this transparently.
- Relay traffic uses Postgres notifications (no Redis dependency); large updates
  cause one extra DB insert/select and temporary `collab_sync_events` rows.
- Deployments require both Vercel projects to share `COLLAB_JWT_SECRET` and the
  same database; rotating the secret requires redeploy/restarting both (and
  invalidates short-lived tokens/guest cookies).
- Production migrations are coupled to Vercel web builds; if deploying the web
  app elsewhere, run `pnpm db:migrate` explicitly.
