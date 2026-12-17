# Database design

PostgreSQL, accessed through Drizzle ORM. All schema changes are committed SQL
migrations in `packages/db/src/migrations/`.

## Tables

### Better Auth tables

Better Auth owns the auth flow; its tables live next to the application
tables and are mapped in `apps/web/src/lib/server/auth.ts`.

| Table | Key columns | Notes |
| --- | --- | --- |
| `users` | `id` (varchar PK), `name`, `email` (unique), `email_verified`, `avatar_url`, `created_at`, `updated_at` | JS property `image` maps to `avatar_url` for Better Auth compatibility |
| `sessions` | `id`, `token` (unique), `expires_at`, `user_id` → users (cascade), `ip_address`, `user_agent`, timestamps | index on `user_id` |
| `accounts` | `id`, `account_id`, `provider_id`, `user_id` → users (cascade), `password` (hashed credential), OAuth token columns, timestamps | index on `user_id` |
| `verifications` | `id`, `identifier`, `value`, `expires_at`, timestamps | index on `identifier` |

### Application tables

| Table | Columns | Constraints & indexes |
| --- | --- | --- |
| `workspaces` | `id` uuid PK (default `gen_random_uuid()`), `name` varchar(60), `owner_id` → users (cascade), `created_at`, `updated_at` | index `(owner_id)` |
| `workspace_members` | `id` uuid PK, `workspace_id` → workspaces (cascade), `user_id` → users (cascade), `role` `workspace_role`, `joined_at` | enum `('owner','member')`; unique `(workspace_id, user_id)`; index `(user_id)` |
| `boards` | `id` uuid PK, `workspace_id` → workspaces (cascade), `created_by` → users (restrict), `title` varchar(80), `created_at`, `updated_at` | indexes `(workspace_id, updated_at)`, `(updated_at)`, `(created_by)` |
| `board_members` | `id` uuid PK, `board_id` → boards (cascade), `user_id` → users (cascade), `role` `board_role`, `created_at` | enum `('owner','editor','viewer')`; unique `(board_id, user_id)`; index `(user_id)` |
| `board_documents` | `board_id` uuid PK → boards (cascade), `state` bytea, `version` integer default 0, `updated_at` | one current document per board (PK) |
| `board_snapshots` | `id` uuid PK, `board_id` → boards (cascade), `state` bytea, `version` integer, `created_at` | index `(board_id, created_at)` |
| `rate_limits` | `key` varchar(255) PK, `count` integer, `reset_at` timestamptz | index `(reset_at)`; shared fixed-window counters for token minting and invites |

Valid role values are enforced by Postgres enums (`board_role`,
`workspace_role`), not only by application code. IDs and foreign keys are
declared at the database level and exercised in
`apps/web/tests/integration/db.test.ts`.

## Authorisation model (explicit board sharing)

- **Workspace owner** (`workspaces.owner_id`) has implicit `owner` access to
  every board in the workspace and is the only role that can rename/delete the
  workspace.
- **Workspace members** (`workspace_members`, role `member`) can see the
  workspace and create boards in it. They **cannot open boards they are not
  board members of**. The workspace owner adds and removes members by email
  from the Members dialog (`/api/workspaces/:id/members`); removing someone
  from the workspace does not remove explicit board memberships they hold.
- **Board access** is explicit. The effective role is:
  1. `owner` if the caller owns the workspace containing the board;
  2. otherwise, the caller's `board_members.role` (`owner` | `editor` |
     `viewer`);
  3. otherwise no access.
- The board creator receives an explicit `owner` membership row when the board
  is created (transactionally, together with the empty Yjs document).
- Role capabilities:
  - `viewer`: open the board, receive live updates, export, view members.
  - `editor`: everything a viewer can do plus all canvas edits and board
    rename.
  - `owner`: everything an editor can do plus invite/remove members, change
    roles and delete the board.
- Workspace owners cannot be demoted or removed through the board member APIs
  (409 Conflict): their owner access is derived from workspace ownership. The
  member list shows them once, flagged `implicit: true`; if they have no
  explicit membership row a synthetic entry is included.
- Invitations target **existing registered users by email** (normalised to
  lower case). Membership is created immediately — there is no pending
  invitation state. Unknown emails return 404 with a helpful message; existing
  members return 409.

`resolveBoardAccess` and `resolveWorkspaceAccess` in `packages/db/src/access.ts`
are the single source of truth used by HTTP routes and the collaboration
server.

## Deletion policy

Deletion is **hard delete** with cascading foreign keys:

- Delete board → `board_members`, `board_documents`, `board_snapshots` are
  removed. Open collaboration sessions are closed on the next revalidation
  (≤ 15 s) and persistence writes for the missing board become no-ops.
- Delete workspace → all boards in it cascade, which cascades memberships,
  documents and snapshots. `workspace_members` cascade as well.
- Delete user → owned workspaces and memberships cascade, but a user who
  created boards is protected by `ON DELETE RESTRICT` on `boards.created_by`
  (there is no account-deletion feature in the MVP).

No soft delete or archive exists; the UI confirmation dialogs state the
consequences explicitly.

## Snapshots

- `board_documents` stores the latest encoded Yjs state (`Y.encodeStateAsUpdate`)
  and a monotonically increasing `version` per board.
- `board_snapshots` stores point-in-time copies created on the first store,
  every `COLLAB_SNAPSHOT_EVERY` versions (default 25) and when the newest
  snapshot is older than `COLLAB_SNAPSHOT_INTERVAL_MS` (default 5 min).
- Retention keeps the newest `COLLAB_SNAPSHOT_RETENTION` (default 20)
  snapshots per board; older rows are pruned inside the same store transaction.
- Snapshots are listed, previewed and restored from the board's History
  dialog (`GET /api/boards/:id/snapshots`, `GET …/:snapshotId`,
  `POST …/:snapshotId/restore`). Restore requires editor or owner access,
  saves the current persisted state as a safety snapshot first (pruned to the
  same retention limit) and returns decoded elements for the client to apply
  to the live document as one CRDT transaction.
- See `docs/collaboration.md` §4 for the write protocol (advisory lock,
  merge-before-write, version increment, `boards.updated_at` touch).

## Indexes and query patterns

- Dashboard / workspace board lists filter on workspace ownership or
  `board_members.user_id` and sort by `boards.updated_at desc` — covered by
  `boards_updated_idx`, `boards_workspace_updated_idx` and
  `board_members_user_id_idx`.
- Board listings are paginated in SQL (`limit`/`offset`, max 50 per page,
  default 12) with a total count query; API returns
  `{ data, pagination: { page, limit, total, totalPages } }`.
- Member counts and workspace board counts are computed with correlated
  subqueries that respect access rules (the workspace owner counts all boards;
  members count only boards they can open).

## Migrations

- Generate: `pnpm db:generate` (`drizzle-kit generate` from
  `packages/db/drizzle.config.ts`, output `packages/db/src/migrations/`).
- Apply: `pnpm db:migrate` (`tsx packages/db/src/cli/migrate.ts`, Drizzle
  migrator using the committed SQL folder).
- Reset (development only, refuses `NODE_ENV=production`): `pnpm db:reset`
  drops and recreates the `public` and `drizzle` schemas, then applies all
  migrations.
- Integration tests apply the committed migrations to a clean schema before
  testing (`apps/web/tests/integration/db.test.ts` verifies tables, enums,
  idempotent re-application, uniqueness, enum validation, cascade and
  restrict rules).
- Production never relies on manual schema edits: run `pnpm db:migrate` in the
  deploy pipeline or from a workstation against the hosted database.

## Local database (Termux / Android)

The development environment used a real local PostgreSQL 18 cluster:

```bash
pkg install postgresql
initdb -D "$HOME/.local/share/forma-pg/data" -U postgres -A trust --locale=C -E UTF8
scripts/pg.sh start                      # wrapper around pg_ctl on port 5432
createdb -h 127.0.0.1 -U postgres forma_dev
createdb -h 127.0.0.1 -U postgres forma_test
```

`DATABASE_URL` points at `forma_dev`; `TEST_DATABASE_URL` at `forma_test`
(used by integration tests, which truncate tables between suites).
