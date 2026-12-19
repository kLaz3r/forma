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
| `boards` | `id` uuid PK, `workspace_id` → workspaces (cascade), `created_by` → users (restrict), `title` varchar(80), `archived_at` timestamptz nullable, `created_at`, `updated_at` | indexes `(workspace_id, updated_at)`, `(updated_at)`, `(created_by)` |
| `board_members` | `id` uuid PK, `board_id` → boards (cascade), `user_id` → users (cascade), `role` `board_role`, `created_at` | enum `('owner','editor','viewer')`; unique `(board_id, user_id)`; index `(user_id)` |
| `board_favorites` | `board_id` → boards (cascade), `user_id` → users (cascade), `created_at` | composite PK `(board_id, user_id)`; index `(user_id)`; per-user starred boards |
| `board_invite_links` | `id` uuid PK, `board_id` → boards (cascade), `token` varchar(64) unique, `role` `board_role` (editor/viewer), `kind` `board_invite_link_kind` (`member`/`guest`, default `member`), `created_by` → users (cascade), `expires_at` nullable, `created_at` | index `(board_id)`; shareable member and guest links |
| `assets` | `id` uuid PK, `board_id` → boards (cascade), `created_by` → users (cascade, nullable for guest uploads), `pathname` varchar(1024) unique, `mime_type`, `size_bytes`, `width`, `height`, `created_at` | index `(board_id)`; image metadata in Postgres, bytes in Vercel Blob or local storage |
| `board_documents` | `board_id` uuid PK → boards (cascade), `state` bytea, `version` integer default 0, `updated_at` | one current document per board (PK) |
| `board_snapshots` | `id` uuid PK, `board_id` → boards (cascade), `state` bytea, `version` integer, `created_at` | index `(board_id, created_at)` |
| `rate_limits` | `key` varchar(255) PK, `count` integer, `reset_at` timestamptz | index `(reset_at)`; shared fixed-window counters for token minting, invites/invite links and asset uploads |

Valid role values and invite-link kinds are enforced by Postgres enums
(`board_role`, `workspace_role`, `board_invite_link_kind`), not only by
application code. IDs and foreign keys are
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
  is created (transactionally, together with an empty or template-seeded Yjs
  document).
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
- Direct invitations target **existing registered users by email** (normalised
  to lower case). Membership is created immediately; there is no pending email
  invitation state. Unknown emails return 404; existing members return 409.
- **Invite links** (`board_invite_links`) grant editor or viewer access when a
  signed-in user accepts `/invite/:token`. Links have 1/7/30-day expiry, can be
  revoked by board owners, and never downgrade existing access (an owner).
- **Guest links** are invite links with `kind = 'guest'`. They are redeemed at
  `/guest/:token` without an account: the guest chooses a display name and
  receives a signed, httpOnly, board-scoped guest session cookie containing a
  guest id and link id. Every guest request re-checks that the link still
  exists, is unexpired and grants `editor` or `viewer` access; guests never
  become `board_members` rows. Revoking a guest link publishes a realtime
  invalidation so connected guests are disconnected immediately.
- **Guest-started boards** (`POST /api/guests/boards`) create a board in an
  anonymous workspace under a synthetic non-login `users` row (with a normal
  owner `board_members` row), snapshotted just like account boards. The creator
  receives a private `role = 'owner'` guest link bound to their session cookie;
  owner links are excluded from invite-link listings and public guest joins.
  Guest owners can rename the board and create/revoke ordinary guest or member
  links. The board is not listed on any account dashboard unless a real user is
  explicitly added.
- **Assets** are board-scoped; reading an asset checks effective board viewer
  access, uploads require editor access. **Favourites** are per-user;
  **archive** is a board-level `archived_at` set by board owners and hides the
  board from default listings.
- **Realtime invalidation:** board/member/role/workspace mutations publish the
  affected board id(s) on the `forma_collab_invalidation` Postgres channel so
  open collaboration connections close immediately; the 15 s revalidation sweep
  remains as a fallback.

`resolveBoardAccess` and `resolveWorkspaceAccess` in `packages/db/src/access.ts`
are the single source of truth used by HTTP routes and the collaboration
server.

## Deletion policy

Deletion is **hard delete** with cascading foreign keys:

- Delete board → `board_members`, `board_favorites`, `board_invite_links`,
  `assets`, `board_documents` and `board_snapshots` are removed; stored image
  objects are deleted best-effort. Open collaboration sessions are closed
  immediately via a notification (and on the next revalidation sweep as a
  fallback); persistence writes for the missing board become no-ops.
- Delete workspace → all boards in it cascade, which cascades their
  memberships, favourites, invite links, assets, documents and snapshots; image
  objects are removed best-effort. `workspace_members` cascade as well.
- Delete user → owned workspaces and memberships cascade, but a user who
  created boards is protected by `ON DELETE RESTRICT` on `boards.created_by`
  (there is no account-deletion feature in the MVP).

Archive (`boards.archived_at`) is a reversible owner action that hides a board
from default dashboard/workspace listings and counts; it is not a soft delete —
archived boards remain accessible by id and can be restored by an owner.

## Snapshots

- `board_documents` stores the latest encoded Yjs state (`Y.encodeStateAsUpdate`)
  and a monotonically increasing `version` per board.
- `board_snapshots` stores point-in-time copies created on the first store,
  every `COLLAB_SNAPSHOT_EVERY` versions (default 25) and when the newest
  snapshot is older than `COLLAB_SNAPSHOT_INTERVAL_MS` (default 5 min).
- Retention keeps the newest `COLLAB_SNAPSHOT_RETENTION` (default 20)
  snapshots per board; older rows are pruned inside the same store transaction.
- Snapshots are listed, previewed (with a visual SVG preview) and restored
  from the board's History dialog (`GET /api/boards/:id/snapshots`,
  `GET …/:snapshotId`, `POST …/:snapshotId/restore`). Restore requires editor
  or owner access, takes the same per-board advisory lock as persistence
  writes, saves the current persisted state as a safety snapshot first (pruned
  to the same retention limit) and returns decoded elements for the client to
  apply to the live document as one CRDT transaction.
- See `docs/collaboration.md` §4 for the write protocol (advisory lock,
  merge-before-write, version increment, workspace activity touch).

## Indexes and query patterns

- Dashboard / workspace board lists filter on workspace ownership or
  `board_members.user_id`, exclude archived boards by default (or show only
  archived with `archived=true`), support title `ILIKE` search, favorite
  filtering and recent/name/created sorting. Covered by `boards_updated_idx`,
  `boards_workspace_updated_idx`, `board_members_user_id_idx` and
  `board_favorites_user_id_idx`.
- Board listings are paginated in SQL (`limit`/`offset`, max 50 per page,
  default 12; dashboard UI uses 9) with a total count query; API returns
  `{ data, pagination: { page, limit, total, totalPages } }`.
- Member counts and workspace board counts are computed with correlated
  subqueries that respect access rules (the workspace owner counts all active
  boards; members count only active boards they can open). Dedicated indexes
  cover asset board lookups and invite-link lookups.

## Migrations

- Generate: `pnpm db:generate` (`drizzle-kit generate` from
  `packages/db/drizzle.config.ts`, output `packages/db/src/migrations/`).
- Apply: `pnpm db:migrate` (`tsx packages/db/src/cli/migrate.ts`, Drizzle
  migrator using the committed SQL folder).
- Reset (development only, refuses `NODE_ENV=production`): `pnpm db:reset`
  drops and recreates the `public` and `drizzle` schemas, then applies all
  migrations.
- Integration tests apply the committed migrations to a clean schema before
  testing (`apps/web/tests/integration/db.test.ts` verifies every table
  including `assets`, `board_favorites` and `board_invite_links`, enums,
  idempotent re-application, uniqueness, enum validation, cascade and restrict
  rules).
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
