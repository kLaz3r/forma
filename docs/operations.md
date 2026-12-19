# Operations Runbook

This guide covers day-to-day operation of Forma in production: health checks,
metrics, error reporting, backups/restores, migrations and rollback, asset
cleanup, audit logs and quotas.

## Health & readiness

### Web app

`GET /api/health` returns `200` when the database is reachable and `503` when
degraded. The response includes uptime, release, database latency and error
counters:

```bash
curl -fsS https://<web-host>/api/health | jq .
```

```json
{
  "status": "ok",
  "service": "forma-web",
  "checks": { "database": { "ok": true, "latencyMs": 4 } },
  "errors": { "apiErrors": 0, "reportedErrors": 0 }
}
```

Use this endpoint for uptime probes and post-deploy smoke checks.

### Collaboration server

- `GET /health` (container) or `GET /api/collab/health` (Vercel Function)
  returns `200`/`503` with database latency, active connection/document counts
  and in-process metric counters.
- `GET /metrics` (container) or `/api/collab/metrics` returns Prometheus text
  format with counters/gauges such as `forma_collab_connections_total`,
  `forma_collab_active_connections`, `forma_collab_auth_failures`,
  `forma_collab_store_failures`, `forma_collab_relay_published`,
  `forma_collab_relay_received` and `forma_collab_document_limits_enforced`.
- The root HTTP path still returns `Welcome to Hocuspocus!` for compatibility.

## Structured logging and error reporting

Both services emit one JSON object per line: `{ ts, level, event, ...fields }`.
The web app assigns an `x-request-id` header to every request (returned on the
response) and logs API access lines and unhandled server errors with that id.

To forward errors to an external collector (Sentry webhook, OpenTelemetry
collector, log pipeline), set:

| Variable | Purpose |
| --- | --- |
| `FORMA_ERROR_REPORT_URL` | HTTPS endpoint that receives `{ timestamp, service, environment, release, error, context }` JSON |
| `FORMA_ERROR_REPORT_TOKEN` | Optional `Authorization: Bearer <token>` header value |

Reporting failures are logged as warnings and never affect requests. Unhandled
API errors increment `apiErrors`; web server errors also flow through
`instrumentation.ts` (`onRequestError`).

## Backups and restore

### What must be backed up

1. **PostgreSQL** — source of truth for accounts, workspaces, boards, Yjs
   documents (`board_documents`), snapshots (`board_snapshots`), invitations,
   audit log (`workspace_activity`) and asset metadata.
2. **Asset storage** — private Vercel Blob store (or `ASSET_LOCAL_DIR` for
   self-hosted local driver).
3. **Secrets** — `BETTER_AUTH_SECRET`, `COLLAB_JWT_SECRET`, database URLs,
   `BLOB_READ_WRITE_TOKEN`, `RESEND_API_KEY`, OAuth client secrets and error
   reporting tokens in your secret manager.

### Recommended schedule

- Enable the database provider's automated daily backups + point-in-time
  recovery (PITR). Verify restore at least quarterly.
- Keep versioned/snapshotted Blob storage or replicate uploaded assets to a
  backup bucket according to your retention policy.
- Per-board snapshots (`board_snapshots`, last 20 by default) are content-level
  recovery points, not a substitute for database backups.

### Restore procedure

1. Pause writes where possible: put the web app in maintenance/read-only or
   pause Vercel deployments, and stop collaboration server instances.
2. Restore PostgreSQL to a new instance/branch from the backup/PITR timestamp.
3. Restore the asset store (or point `ASSET_STORAGE_DRIVER`/token at the backup
   store).
4. Point `DATABASE_URL` and `DATABASE_URL_UNPOOLED` at the restored database,
   keep the same `COLLAB_JWT_SECRET` if you want existing sessions/guest
   cookies to remain valid (rotating it invalidates them), and redeploy web +
   collaboration server.
5. Run `pnpm db:migrate` if the restored backup predates the current schema
   version (migrations are forward-only and idempotent).
6. Verify:
   - `GET /api/health` and collab `/health` return `200`.
   - Sign in, open a board, confirm live editing syncs and saves.
   - Upload an image and confirm `/api/assets/:id` streams it.
   - Check `pnpm --filter @forma/web cleanup:assets --dry-run` reports no
     unexpected orphans.

## Database migrations and rollback

- Migrations live in `packages/db/src/migrations` and are generated with
  `pnpm db:generate`. They run automatically during Vercel web builds
  (`apps/web/scripts/vercel-migrate.mjs`) and manually with `pnpm db:migrate`.
- Migrations are **forward-only**. Before deploying a risky migration:
  1. Take a manual database backup/snapshot.
  2. Prefer additive changes (new nullable columns/tables) so the previous
     application version can keep running during a rolling deploy.
  3. Test the migration on a restored copy of production data.
- **Application rollback:** promote the previous web/collab deployment in
  Vercel (or redeploy the previous container image). If the previous version
  is compatible with the additive schema, no database change is needed.
- **Schema rollback:** if a migration must be undone, restore the pre-migration
  database backup/PITR snapshot rather than running ad-hoc `DROP` statements,
  unless you have written and tested a specific down migration. Never delete
  rows from `drizzle.__drizzle_migrations` without restoring matching schema
  state.

## Orphaned asset cleanup

Deleting image elements from a board leaves the stored object until cleanup.
Run the cleanup script on a schedule (e.g. nightly cron / scheduled job) with a
grace window so in-flight uploads are not removed:

```bash
# Preview candidates older than 24h (default)
pnpm --filter @forma/web cleanup:assets --dry-run

# Delete unreferenced assets older than 24h
pnpm --filter @forma/web cleanup:assets --grace-hours=24

# Restrict to one board
pnpm --filter @forma/web cleanup:assets --board=<uuid>
```

The script decodes each board's persisted Yjs document, collects referenced
`assetId`s from image elements, deletes unreferenced metadata rows and
best-effort removes the stored Blob/local files. It prints a JSON summary; wire
it to your scheduler and alert on failures. Unreadable documents are treated
as referencing all assets (never deleted).

## Audit log

Workspace owners can open **Workspace actions → Activity log**
(`GET /api/workspaces/:id/activity`) to see security-relevant events:
workspace creation/rename, member add/remove, invitations sent/revoked, board
create/rename/delete/archive/move/duplicate, board member/role changes,
invite-link create/revoke, snapshot restores and image uploads. Each entry
stores actor id + name snapshot, target, metadata and timestamp; entries
survive board deletion (`board_id` set null) and actor deletion (`actor_id` set
null, `actor_name` retained). Deleting a workspace cascades its activity log.

## Quotas and limits

Defaults live in `packages/shared/src/constants/limits.ts`:

| Limit | Default | Enforced in |
| --- | --- | --- |
| Boards per workspace | 100 | board create / duplicate / move APIs (`409 CONFLICT`) |
| Images per board | 200 | upload + Blob finalize |
| Image storage per board | 250 MB | upload + Blob finalize |
| Elements per board | 10,000 | collaboration server before load/store (invalid/extra elements removed) |
| Comment threads per board | 5,000 | collaboration server before load/store |

Server-side Yjs enforcement removes schema-invalid element maps and strips
excess elements (highest z-order first) / newest comment threads, logs a
`document_limits_enforced` warning and increments the collab metric. Client
Zod validation still prevents rendering invalid data.

## Rate limiting

Rate limits are shared in Postgres (`rate_limits`). If the database is
unreachable, each web instance falls back to a bounded in-process fixed-window
limiter (10,000 keys) instead of failing fully open. Fallback counters are
per-instance and reset on restart; restore database health promptly.

## Security headers

`apps/web/next.config.ts` sets `Content-Security-Policy` (allowing the app's
own scripts/styles, images from `self`/data/blob/https, and WebSocket
connections), `Strict-Transport-Security`, `X-Frame-Options: DENY`,
`X-Content-Type-Options: nosniff`, `Referrer-Policy`,
`Permissions-Policy` and `Cross-Origin-Opener-Policy` on all routes.
