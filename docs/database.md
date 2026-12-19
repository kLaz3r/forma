# Database Design

PostgreSQL is the single relational store, accessed through Drizzle ORM. All
schema changes live in committed SQL migrations under
`packages/db/src/migrations/` and are applied with `pnpm db:migrate` (and
automatically during Vercel builds; see [Deployment](deployment.md)).

`packages/db/src/access.ts` (`resolveBoardAccess`,
`resolvePrincipalBoardAccess`, `resolveGuestBoardAccess`,
`resolveWorkspaceAccess`) is the single authorisation source of truth used by
both HTTP routes and the collaboration server.

## 1. Entity–relationship diagram

```mermaid
erDiagram
  users ||--o{ sessions : owns
  users ||--o{ accounts : owns
  users ||--o{ workspaces : owns
  users ||--o{ workspace_members : joins
  users ||--o{ boards : creates
  users ||--o{ board_members : joins
  users ||--o{ board_favorites : stars
  users ||--o{ board_invite_links : creates
  users ||--o{ assets : uploads
  users ||--o{ components : saves
  users ||--o{ invitations : invites
  users ||--o{ email_notifications : receives

  workspaces ||--o{ workspace_members : contains
  workspaces ||--o{ boards : contains
  workspaces ||--o{ invitations : scoped_to

  boards ||--o{ board_members : has
  boards ||--o{ board_favorites : starred_by
  boards ||--o{ board_invite_links : shared_via
  boards ||--o{ assets : owns
  boards ||--|| board_documents : persists
  boards ||--o{ board_snapshots : snapshots
  boards ||--o{ collab_sync_events : relays
  boards ||--o{ invitations : scoped_to

  invitations ||--o{ email_notifications : generates

  users {
    varchar id PK
    varchar name
    varchar email UK
    boolean email_verified
    varchar avatar_url
    timestamptz created_at
    timestamptz updated_at
  }
  sessions {
    varchar id PK
    varchar token UK
    timestamptz expires_at
    varchar user_id FK
    text ip_address
    text user_agent
  }
  accounts {
    varchar id PK
    text account_id
    text provider_id
    varchar user_id FK
    text password
    timestamptz created_at
    timestamptz updated_at
  }
  verifications {
    varchar id PK
    text identifier
    text value
    timestamptz expires_at
  }
  workspaces {
    uuid id PK
    varchar name
    varchar owner_id FK
    timestamptz created_at
    timestamptz updated_at
  }
  workspace_members {
    uuid id PK
    uuid workspace_id FK
    varchar user_id FK
    workspace_role role
    timestamptz joined_at
  }
  boards {
    uuid id PK
    uuid workspace_id FK
    varchar created_by FK
    varchar title
    timestamptz archived_at
    timestamptz created_at
    timestamptz updated_at
  }
  board_members {
    uuid id PK
    uuid board_id FK
    varchar user_id FK
    board_role role
    timestamptz created_at
  }
  board_favorites {
    uuid board_id PK,FK
    varchar user_id PK,FK
    timestamptz created_at
  }
  board_invite_links {
    uuid id PK
    uuid board_id FK
    varchar token UK
    board_role role
    board_invite_link_kind kind
    varchar created_by FK
    timestamptz expires_at
    timestamptz created_at
  }
  assets {
    uuid id PK
    uuid board_id FK
    varchar created_by FK
    varchar pathname UK
    varchar mime_type
    integer size_bytes
    integer width
    integer height
    timestamptz created_at
  }
  board_documents {
    uuid board_id PK,FK
    bytea state
    integer version
    timestamptz updated_at
  }
  board_snapshots {
    uuid id PK
    uuid board_id FK
    bytea state
    integer version
    timestamptz created_at
  }
  collab_sync_events {
    uuid id PK
    uuid board_id FK
    varchar kind
    bytea payload
    timestamptz created_at
  }
  invitations {
    uuid id PK
    invitation_scope scope
    uuid board_id FK
    uuid workspace_id FK
    varchar email
    varchar role
    varchar invited_by FK
    varchar token_hash UK
    timestamptz expires_at
    invitation_status status
    varchar responded_by FK
    timestamptz responded_at
    integer resend_count
    timestamptz last_sent_at
    timestamptz created_at
    timestamptz updated_at
  }
  email_notifications {
    uuid id PK
    uuid invitation_id FK
    varchar recipient
    varchar subject
    text body
    varchar template
    varchar provider
    varchar status
    text error
    timestamptz created_at
    timestamptz sent_at
  }
  components {
    uuid id PK
    varchar user_id FK
    varchar name
    varchar description
    jsonb elements
    timestamptz created_at
    timestamptz updated_at
  }
  rate_limits {
    varchar key PK
    integer count
    timestamptz reset_at
  }
```

## 2. Tables

### Better Auth tables

Better Auth owns the auth flow; tables are mapped in
`apps/web/src/lib/server/auth.ts`. `users.image` maps to the `avatar_url`
column for compatibility.

| Table | Key columns | Notes |
| --- | --- | --- |
| `users` | `id` varchar PK, `name`, `email` unique, `email_verified`, `avatar_url`, `created_at`, `updated_at` | Accounts plus synthetic non-login rows (`guest-<uuid>@guests.forma.local`) used as owners for guest-started boards. |
| `sessions` | `id`, `token` unique, `expires_at`, `user_id` → users cascade, `ip_address`, `user_agent`, timestamps | Sessions last 7 days, refreshed when older than 24 h; index on `user_id`. |
| `accounts` | `id`, `account_id`, `provider_id`, `user_id` → users cascade, OAuth columns, `password` hashed credential, timestamps | Email/password credentials; index on `user_id`. |
| `verifications` | `id`, `identifier`, `value`, `expires_at`, timestamps | Better Auth verification storage; index on `identifier`. |

### Application tables

| Table | Columns | Constraints & indexes |
| --- | --- | --- |
| `workspaces` | `id` uuid PK default `gen_random_uuid()`, `name` varchar(60), `owner_id` → users cascade, `created_at`, `updated_at` | index `(owner_id)` |
| `workspace_members` | `id` uuid PK, `workspace_id` → workspaces cascade, `user_id` → users cascade, `role` `workspace_role`, `joined_at` | enum `('owner','member')`; unique `(workspace_id, user_id)`; index `(user_id)` |
| `boards` | `id` uuid PK, `workspace_id` → workspaces cascade, `created_by` → users restrict, `title` varchar(80), `archived_at` timestamptz nullable, `created_at`, `updated_at` | indexes `(workspace_id, updated_at)`, `(updated_at)`, `(created_by)` |
| `board_members` | `id` uuid PK, `board_id` → boards cascade, `user_id` → users cascade, `role` `board_role`, `created_at` | enum `('owner','editor','viewer')`; unique `(board_id, user_id)`; index `(user_id)` |
| `board_favorites` | `board_id` → boards cascade, `user_id` → users cascade, `created_at` | composite PK `(board_id, user_id)`; index `(user_id)`; per-user starred boards |
| `board_invite_links` | `id` uuid PK, `board_id` → boards cascade, `token` varchar(64) unique, `role` `board_role` (editor/viewer; owner only for private guest-owner session links), `kind` `board_invite_link_kind` (`member`/`guest`, default `member`), `created_by` → users cascade, `expires_at` nullable, `created_at` | index `(board_id)`; shareable member/guest links; raw token only stored here (bearer link) |
| `assets` | `id` uuid PK, `board_id` → boards cascade, `created_by` → users cascade nullable (guest uploads), `pathname` varchar(1024) unique, `mime_type`, `size_bytes`, `width`, `height`, `created_at` | index `(board_id)`; image metadata in Postgres, bytes in Vercel Blob or local disk |
| `board_documents` | `board_id` uuid PK → boards cascade, `state` bytea, `version` integer default 0, `updated_at` | one current encoded Yjs document per board |
| `board_snapshots` | `id` uuid PK, `board_id` → boards cascade, `state` bytea, `version` integer, `created_at` | index `(board_id, created_at)`; bounded retention (default 20) |
| `collab_sync_events` | `id` uuid PK, `board_id` → boards cascade, `kind` varchar(16), `payload` bytea, `created_at` | index `(created_at)`; fallback relay transport for updates >5 KB; pruned after ~5 min |
| `invitations` | `id` uuid PK, `scope` `invitation_scope`, `board_id` → boards cascade nullable, `workspace_id` → workspaces cascade nullable, `email` varchar(320), `role` varchar(32), `invited_by` → users cascade, `token_hash` varchar(128) unique, `expires_at`, `status` `invitation_status`, `responded_by` → users set null, `responded_at`, `resend_count`, `last_sent_at`, `created_at`, `updated_at` | enums `invitation_scope(('board','workspace'))`, `invitation_status(('pending','accepted','rejected','revoked','expired'))`; indexes on `(email,status)`, `board_id`, `workspace_id`, `invited_by` |
| `email_notifications` | `id` uuid PK, `invitation_id` → invitations set null, `recipient`, `subject`, `body`, `template`, `provider`, `status`, `error`, `created_at`, `sent_at` | indexes on `invitation_id`, `recipient`; outbox/audit log for sent/logged/failed emails (invitations, password reset, email verification, password changed) |
| `workspace_activity` | `id` uuid PK, `workspace_id` → workspaces cascade, `board_id` → boards set null, `actor_id` → users set null, `actor_name`, `action`, `target_type`, `target_id`, `target_label`, `metadata` jsonb, `created_at` | indexes `(workspace_id, created_at)` and `board_id`; owner-visible security audit log (migration 0009) |
| `components` | `id` uuid PK, `user_id` → users cascade, `name` varchar(120), `description` varchar(300), `elements` jsonb, `created_at`, `updated_at` | index `(user_id, updated_at)`; personal reusable component library |
| `rate_limits` | `key` varchar(255) PK, `count` integer, `reset_at` timestamptz | index `(reset_at)`; shared fixed-window limiters across instances |

### Enums

| Enum | Values |
| --- | --- |
| `board_role` | `owner`, `editor`, `viewer` |
| `workspace_role` | `owner`, `member` |
| `board_invite_link_kind` | `member`, `guest` |
| `invitation_scope` | `board`, `workspace` |
| `invitation_status` | `pending`, `accepted`, `rejected`, `revoked`, `expired` |

Valid enum values are enforced at the database level, exercised by
`apps/web/tests/integration/db.test.ts`.

## 3. Authorisation model

```mermaid
flowchart TD
  A["Caller"] --> B{"Principal type"}
  B -- "User" --> C{"Workspace owner?"}
  C -- Yes --> Owner["Board role = owner"]
  C -- No --> D{"board_members row?"}
  D -- Yes --> Role["Board role from row"]
  D -- No --> None["No board access -> 403"]
  B -- "Guest" --> E["Look up guest link by linkId + boardId + kind='guest'"]
  E -- "Missing/revoked" --> None
  E -- "Expired" --> None
  E -- "Active" --> GRole["Board role from link:<br/>viewer/editor, or owner for private guest-owner link"]
  Workspace["Workspace access"] --> W["owner or workspace_members.member"]
```

- **Workspace owner** (`workspaces.owner_id`) has implicit `owner` access to
  every board in the workspace and is the only role that can rename/delete the
  workspace.
- **Workspace members** (`workspace_members`, role `member`) can see the
  workspace and create boards in it. They **cannot open boards they are not
  board members of**. The workspace owner adds/removes workspace members by
  email; removing workspace membership does not remove explicit board
  memberships.
- **Board access**:
  1. `owner` if caller owns the board's workspace;
  2. otherwise the caller's `board_members.role` (`owner`/`editor`/`viewer`);
  3. otherwise no access.
- **Roles/capabilities**:
  - `viewer`: open board, receive live updates, export, view members and
    snapshots, comment (UI actions restricted by scope).
  - `editor`: everything a viewer can do plus canvas edits, image uploads,
    board rename, snapshot restore.
  - `owner`: everything an editor can do plus invite/remove members, change
    roles, manage invite/guest links, archive/delete board.
- **Workspace owner protection:** workspace owners cannot be demoted or removed
  through board member APIs (409). Member lists include them once with
  `implicit: true` if they lack an explicit row.
- **Direct member invites** add an existing registered user by email
  immediately; unknown emails return 404 (UI falls back to pending email
  invitations).
- **Email invitations** are single-use token invitations (hashed in DB, 1–90
  day expiry, default 7) for board or workspace scope; status transitions
  `pending → accepted/rejected/revoked/expired`. Accepting adds board/workspace
  membership; resending rotates token and extends expiry; revoke is owner-only.
- **Invite links** (`board_invite_links`):
  - `kind='member'`: accepted by signed-in users at `/invite/:token`; adds or
    upgrades membership without downgrading owners.
  - `kind='guest'`: redeemed at `/guest/:token` without an account; guest
    session cookie bound to guest id + link id. Access is re-derived from the
    link row every request/revalidation; guests never become `board_members`.
  - Owner-scoped guest links are private session links for guest-started boards;
    they are excluded from listings/public joins.
- **Guest-started boards** create a synthetic non-login user + workspace +
  board/member/document + private owner guest link in a transaction. Guest
  owners can rename and manage guest links; their boards are not listed on any
  account dashboard unless real users are added.
- **Assets** are board-scoped; reading checks viewer access (user or guest),
  uploads require editor access; `assets.created_by` is nullable for guests.
- **Favourites** are per-user; **archive** is a board-level `archived_at` set by
  owners and hides the board from default dashboard/workspace listings (archived
  boards remain accessible by id and can be restored).
- **Realtime invalidation:** board/member/role/link/workspace mutations publish
  affected board ids on `forma_collab_invalidation` so open collaboration
  connections close immediately; the 15 s revalidation sweep is the fallback.

## 4. Deletion policy

Deletion is **hard delete** with cascading foreign keys:

```mermaid
flowchart LR
  WS["Delete workspace"] --> B["boards cascade"]
  B --> BM["board_members"]
  B --> BF["board_favorites"]
  B --> IL["board_invite_links"]
  B --> AS["assets (metadata)"]
  B --> BD["board_documents"]
  B --> BS["board_snapshots"]
  B --> CSE["collab_sync_events"]
  B --> INV["invitations (board scope)"]
  INV --> EN["email_notifications.invitation_id set null"]
  WS --> WM["workspace_members"]
  WS --> WSI["invitations (workspace scope)"]
  U["Delete user"] -->|cascade| S["sessions/accounts/workspace memberships/board memberships/etc."]
  U -.->|"restrict if boards.created_by"| BLOCK["Blocked (restrict)"]
```

- Deleting a board removes its members, favourites, invite links, asset rows,
  document, snapshots, sync events and board-scoped invitations; stored image
  objects are deleted best-effort. Open collaboration connections close via
  invalidation; persistence writes for missing board become no-ops.
- Deleting a workspace cascades boards and everything above plus
  `workspace_members` and workspace invitations; image objects removed
  best-effort.
- Deleting a user cascades owned workspaces/memberships, but users who created
  boards are protected by `ON DELETE RESTRICT` on `boards.created_by` (no
  account-deletion feature in the app).

## 5. Snapshots and board documents

- `board_documents` stores latest encoded Yjs state (`Y.encodeStateAsUpdate`)
  and monotonically increasing `version` per board (row seeded on board
  creation/template or first store).
- Persistence runs in a transaction with `pg_advisory_xact_lock(hashtext(boardId))`
  and merge-before-write; see [Collaboration §5](collaboration.md#5-persistence-and-snapshots).
- `board_snapshots` stores point-in-time copies created on first store, every
  `COLLAB_SNAPSHOT_EVERY` versions (default 25) and when newest snapshot is
  older than `COLLAB_SNAPSHOT_INTERVAL_MS` (default 5 min); retention keeps
  newest `COLLAB_SNAPSHOT_RETENTION` (default 20).
- Restore via `/api/boards/:id/snapshots/:snapshotId/restore` requires editor+,
  takes the same advisory lock, saves current persisted state as a safety
  snapshot, and returns decoded elements for client-side CRDT replacement.

## 6. Relay events and cleanup

- `collab_sync_events` holds large relayed Yjs updates/awareness (>5 KB raw;
  inline NOTIFY used otherwise). Rows are pruned after 5 minutes by each relay
  instance's cleanup timer; small boards rarely create rows.
- `rate_limits` rows expire lazily: the limiter deletes expired rows
  opportunistically every ~200 calls.
- `email_notifications` is an outbox/audit log; failed sends record `status` and
  `error` and never block invitation creation.
- `board_favorites`/invite links/etc. are removed via cascades on board delete.

## 7. Indexes and query patterns

- Dashboard/workspace lists filter on workspace ownership or
  `board_members.user_id`, exclude archived by default (or show archived), search
  `boards.title ILIKE`, filter favourites, and sort recent/name/created; covered
  by `boards_updated_idx`, `boards_workspace_updated_idx`,
  `board_members_user_id_idx`, `board_favorites_user_id_idx`.
- Listings paginate in SQL (`limit`/`offset`, API max 50, default 12; dashboard
  uses 9) with total count; response includes `pagination`.
- Member/board counts use correlated subqueries respecting access (workspace
  owner counts all active boards; members count boards they can open).
- Asset lookups by board, invite links by board/token, invitations by
  email/status and scope ids, components by user+updated.
- `collab_sync_events.created_at` supports cheap cleanup deletes.

## 8. Migrations

```bash
pnpm db:generate   # Drizzle kit generate from packages/db/drizzle.config.ts
pnpm db:migrate    # tsx packages/db/src/cli/migrate.ts (loads .env, applies SQL)
pnpm db:reset      # dev only: drops/recreates public + drizzle schemas, re-applies
```

- Migration files are committed under `packages/db/src/migrations/` with
  Drizzle meta journal/snapshots. Recent migrations include `0007` (invite link
  kind + nullable asset creator) and `0008` (collab sync events table).
- Integration tests run committed migrations against a cleaned schema;
  `db.test.ts` verifies all tables/enums/constraints/cascades/restrict/idempotent
  re-application.
- **Vercel builds** run `apps/web/scripts/vercel-migrate.mjs` before
  `next build` when `VERCEL=1`, applying migrations automatically against
  production/Preview DBs. Manual `DATABASE_URL=... pnpm db:migrate` also works.
- Production never relies on manual schema edits beyond committed migrations.

## 9. Local and production database notes

### Local PostgreSQL (Termux / Android or any OS)

```bash
pkg install postgresql   # Termux; on Linux use package manager or Docker
initdb -D "$HOME/.local/share/forma-pg/data" -U postgres -A trust --locale=C -E UTF8
scripts/pg.sh start
createdb -h 127.0.0.1 -U postgres forma_dev
createdb -h 127.0.0.1 -U postgres forma_test
```

On other systems use Docker:

```bash
docker run --name forma-pg -e POSTGRES_PASSWORD=postgres -p 5432:5432 -d postgres:16
```

`DATABASE_URL` points at the dev DB; `TEST_DATABASE_URL` points at a separate
test DB/branch (integration tests migrate and truncate it). `.env` is loaded by
web, collaboration and DB CLI; app folders use symlinks to root `.env` in
development.

### Production (Neon/Supabase/Railway)

- Use a pooled connection for `DATABASE_URL` (web/collab queries; PgBouncer-style
  transaction pooling works because transactions stay on one client), and set
  `DATABASE_URL_UNPOOLED` for the collaboration relay's `LISTEN` connection
  (direct connection). The web app also uses `pg_notify` through `DATABASE_URL`.
- Connection pools: web `pg.Pool` max 8; collaboration server/function max 5;
  migrations/CLI max 1.
- Back up production DB and test restore procedures with your provider; run
  migrations before/with deploy (automatic on Vercel).
