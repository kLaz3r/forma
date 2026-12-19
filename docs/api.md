# API Reference

Forma exposes a REST API under `/api/*` (Next.js Route Handlers, Node runtime)
and a WebSocket collaboration endpoint (Hocuspocus) whose URL is configured by
`NEXT_PUBLIC_COLLAB_URL` (local default `ws://localhost:1234`, production
Vercel Function `wss://<collab-project>.vercel.app/api/collab`).

## Conventions

### Response envelope

Success responses are JSON objects with a `data` key (except `204 No Content`
and binary/image endpoints):

```json
{ "data": { "...": "..." } }
```

Paginated lists use:

```json
{
  "data": [],
  "pagination": { "page": 1, "limit": 12, "total": 0, "totalPages": 1 }
}
```

Errors always use:

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "You do not have permission to access this board.",
    "details": [{ "path": "role", "message": "Invalid role." }]
  }
}
```

### Error codes

| Code | Typical status | Meaning |
| --- | --- | --- |
| `BAD_REQUEST` | 400 | Malformed request/body |
| `VALIDATION_ERROR` | 422 | Zod validation failure (`details` has field issues) |
| `UNAUTHORIZED` | 401 | No valid session/guest cookie |
| `FORBIDDEN` | 403 | Valid identity, insufficient permission |
| `NOT_FOUND` | 404 | Resource missing or invalid UUID/resource |
| `CONFLICT` | 409 | Duplicate/immutable state (e.g. implicit workspace owner) |
| `RATE_LIMITED` | 429 | Shared limiter exceeded; `Retry-After` header |
| `PAYLOAD_TOO_LARGE` | 413 | Upload over limit |
| `INTERNAL_ERROR` | 500 | Unexpected error (logged server-side; generic message returned) |

`details` appears for validation failures or structured conflict data. Internal
errors never leak stack traces or SQL.

### Authentication modes

1. **Account session cookie** — created by Better Auth (`/api/auth/*`), httpOnly
   cookie, validated server-side with `getSessionUser`. Most management routes
   require an account (`requireUser`).
2. **Guest session cookie** — `forma_guest_<boardId>`, signed JWT issued by
   `/api/guests/join` or `/api/guests/boards`; accepted by board-scoped routes
   through `resolveRequestBoardActor` / `requireRequestBoardAccess`.
3. **Collaboration token** — short-lived HS256 JWT minted by
   `POST /api/boards/:id/collab-token`, sent by the browser to Hocuspocus (not
   as a REST `Authorization` header).
4. **Invite/invitation tokens** — opaque tokens in URLs (`/api/invites/:token`,
   `/api/invitation-tokens/:token`).

Board-scoped routes prefer a signed-in session when present, otherwise a valid
guest cookie for that board. Guest access is re-derived from the current
invite-link row on every request.

### Rate limits

| Scope | Key | Limit |
| --- | --- | --- |
| Better Auth sign-in/sign-up/auth | Better Auth IP rules | 20/min for sign-in/sign-up |
| Collab token minting | `collab-token:<principal>:<boardId>` | 60/min |
| Board/workspace invitations, invite links | `invite:<userId>` / `invite-link:<principal>` | 30/min |
| Asset uploads | `asset-upload:<principal>` | 60/min |
| Guest join | `guest-join:<token>` | 30/min |
| Guest board creation | `guest-board-create:<ip>` | 10/min |

Limits use shared Postgres counters; if the DB is temporarily unavailable the
limiter falls back to a bounded per-instance in-memory fixed window and logs.

### Validation and formats

- UUID path params: invalid UUIDs return `404 NOT_FOUND` (or 422 for body UUIDs).
- JSON bodies must be valid JSON (`400 BAD_REQUEST`) and pass Zod schemas
  (`422 VALIDATION_ERROR`).
- IDs are UUIDs except user/guest ids (strings). Dates are ISO-8601 strings in
  DTOs.
- Trailing slashes are not significant; Next normalizes route matching.

### Common DTOs

| DTO | Fields |
| --- | --- |
| `UserDto` | `id`, `name`, `email`, `avatarUrl` |
| `WorkspaceDto` | `id`, `name`, `ownerId`, `role`, `boardCount`, `memberCount`, `createdAt`, `updatedAt` |
| `BoardDto` | `id`, `workspaceId`, `workspaceName`, `title`, `role`, `createdById`, `createdByName`, `memberCount`, `isFavorite`, `archivedAt`, `createdAt`, `updatedAt` |
| `BoardMemberDto` | `userId`, `name`, `email`, `avatarUrl`, `role`, `createdAt`, optional `implicit` |
| `WorkspaceMemberDto` | `userId`, `name`, `email`, `avatarUrl`, `role`, `joinedAt`, optional `implicit` |
| `BoardInviteLinkDto` | `id`, `boardId`, `token`, `role`, `kind` (`member`/`guest`), `expiresAt`, `createdAt` |
| `BoardInvitePreviewDto` | `boardId`, `boardTitle`, `workspaceName`, `role`, `kind`, `expiresAt` |
| `InvitationDto` | `id`, `scope`, `boardId`, `workspaceId`, `targetName`, `email`, `role`, `status`, `invitedBy`, `invitedByName`, `expiresAt`, `createdAt`, `updatedAt`, `respondedAt`, `respondedByName`, `resendCount`, `lastSentAt` |
| `InvitationCreatedDto` | extends `InvitationDto` with `token`, `inviteUrl`, `emailStatus` (`sent`/`logged`/`failed`) |
| `AssetDto` | `id`, `boardId`, `url`, `width`, `height`, `mimeType`, `sizeBytes` |
| `BoardSnapshotDto` | `id`, `version`, `createdAt` |
| `ReusableComponentDto` | `id`, `name`, `description`, `elements`, `width`, `height`, `elementCount`, `createdAt`, `updatedAt` |
| `CollabTokenResponse` | `token`, `expiresIn`, `boardId`, `role`, `user` |
| `GuestSessionDto` | `guestId`, `name`, `boardId`, `role` |

## Auth endpoints (Better Auth)

Better Auth handles these under `/api/auth/[...all]` (exact paths follow
Better Auth's client):

- `POST /api/auth/sign-up/email` — `{ name, email, password }` → creates account
  and session cookie.
- `POST /api/auth/sign-in/email` — `{ email, password }` → session cookie.
- `POST /api/auth/sign-out` — clears session.
- `GET /api/auth/get-session` — resolves current session/user.
- `POST /api/auth/update-user` — update profile name/avatar (`authClient.updateUser`).
- `POST /api/auth/change-password` — `{ currentPassword, newPassword, revokeOtherSessions? }`.

Passwords: 8–128 chars; sessions last 7 days. Errors from Better Auth are
normalized by the auth client forms.

## Guests

| Method | Endpoint | Auth | Request | Response |
| --- | --- | --- | --- | --- |
| `POST` | `/api/guests/boards` | None (rate-limited) | `{ name, title?, template? }` (`template`: `blank`/`brainstorm`/`kanban`/`retro`/`flow`, default `blank`) | `201 { data: { board: BoardDto, guest: GuestSessionDto } }` + `Set-Cookie forma_guest_<boardId>` |
| `POST` | `/api/guests/join` | None (rate-limited) | `{ token, name }` | `200 { data: { board: BoardDto, guest: GuestSessionDto } }` + guest cookie |
| `POST` | `/api/guests/leave` | None | `{ boardId }` | `200 { data: { ok: true } }`; clears board guest cookie |

- Guest names: 2–60 chars after trimming; board titles 1–80 chars.
- `token` must be an active `kind='guest'` link with role `editor`/`viewer`;
  owner links and revoked/expired/member links return `404 NOT_FOUND`.
- Guest-started boards create an anonymous board+workspace+synthetic owner
  user+private owner guest link; the returned cookie gives owner capability for
  that board.

### Guest curl example

```bash
# Start a guest board from a template
curl -sS -c /tmp/guest.cookies -H 'content-type: application/json' \
  -d '{"name":"Alex","title":"Brainstorm","template":"brainstorm"}' \
  https://forma-delta-six.vercel.app/api/guests/boards

# Mint a collaboration token with the same cookie jar
curl -sS -b /tmp/guest.cookies -X POST \
  https://forma-delta-six.vercel.app/api/boards/<boardId>/collab-token
```

## Workspaces

| Method | Endpoint | Auth / role | Request | Response |
| --- | --- | --- | --- | --- |
| `GET` | `/api/workspaces` | Signed-in | — | `{ data: WorkspaceDto[] }` |
| `POST` | `/api/workspaces` | Signed-in | `{ name }` (1–60) | `201 { data: WorkspaceDto }` |
| `GET` | `/api/workspaces/:id` | Workspace member/owner | — | `{ data: WorkspaceDto }` |
| `PATCH` | `/api/workspaces/:id` | Workspace owner | `{ name }` | `{ data: WorkspaceDto }` |
| `DELETE` | `/api/workspaces/:id` | Workspace owner | — | `204` (cascades boards) |
| `GET` | `/api/workspaces/:id/members` | Workspace member/owner | — | `{ data: WorkspaceMemberDto[] }` |
| `POST` | `/api/workspaces/:id/members` | Workspace owner | `{ email }` | `201 { data: WorkspaceMemberDto }` (existing user) |
| `DELETE` | `/api/workspaces/:id/members/:userId` | Workspace owner | — | `204` (does not remove explicit board memberships) |
| `GET` | `/api/workspaces/:id/invitations` | Workspace owner | — | `{ data: InvitationDto[] }` |
| `POST` | `/api/workspaces/:id/invitations` | Workspace owner | `{ email, expiresInDays? }` (1–90, default 7) | `201 { data: InvitationCreatedDto }` |

## Boards

| Method | Endpoint | Auth / role | Request | Response |
| --- | --- | --- | --- | --- |
| `GET` | `/api/boards` | Signed-in | Query: `workspaceId?`, `q?`, `sort=recent|name|created`, `favorite=true|false`, `archived=true|false`, `page`, `limit` (≤50) | `Page<BoardDto>` |
| `POST` | `/api/boards` | Workspace member+ | `{ workspaceId, title, template? }` | `201 { data: BoardDto }` |
| `GET` | `/api/boards/:id` | User or guest viewer+ | — | `{ data: BoardDto }` |
| `PATCH` | `/api/boards/:id` | Editor+ (incl. guest editor) | `{ title }` | `{ data: BoardDto }` |
| `DELETE` | `/api/boards/:id` | Account owner | — | `204` |
| `POST` | `/api/boards/:id/favorite` | Account viewer+ | — | `204` |
| `DELETE` | `/api/boards/:id/favorite` | Account viewer+ | — | `204` |
| `POST` | `/api/boards/:id/archive` | Account owner | — | `{ data: BoardDto }` |
| `DELETE` | `/api/boards/:id/archive` | Account owner | — | `{ data: BoardDto }` (restore) |
| `POST` | `/api/boards/:id/duplicate` | Account editor+ | — | `201 { data: BoardDto }` (copies document + assets) |
| `POST` | `/api/boards/:id/move` | Account board owner + target workspace member | `{ workspaceId }` | `{ data: BoardDto }` |
| `GET` | `/api/boards/:id/preview` | User or guest viewer+ | — | SVG (`image/svg+xml`) |
| `POST` | `/api/boards/:id/collab-token` | User or guest viewer+ | — | `{ data: CollabTokenResponse }` |

- `BoardDto.role` is the caller's effective role (`owner`/`editor`/`viewer`).
- Board `GET`/`PATCH`/preview/snapshots/assets/collab-token accept either a
  signed-in session or guest cookie; management routes (favorite/archive/
  duplicate/move/delete/members) remain account-only.
- Deleted/unknown board ids return `404`; valid board without access returns
  `403`.
- `archived` boards are hidden from default listings but still accessible by id
  and restorable by owners.

## Sharing and membership

### Board members

| Method | Endpoint | Role | Request | Response |
| --- | --- | --- | --- | --- |
| `GET` | `/api/boards/:id/members` | Any board member (account) | — | `{ data: BoardMemberDto[] }` (owners first, implicit workspace owner included) |
| `POST` | `/api/boards/:id/members` | Owner | `{ email, role: editor|viewer }` | `201 { data: BoardMemberDto }` (existing registered user only; 404 if unknown, 409 if already member/implicit owner) |
| `PATCH` | `/api/boards/:id/members/:userId` | Owner | `{ role: owner|editor|viewer }` | `{ data: BoardMemberDto }` (409 for implicit workspace owner) |
| `DELETE` | `/api/boards/:id/members/:userId` | Owner | — | `204` (closes live connections via invalidation) |

### Invite links

| Method | Endpoint | Role | Request | Response |
| --- | --- | --- | --- | --- |
| `GET` | `/api/boards/:id/invite-links` | Owner (account or guest owner) | — | `{ data: BoardInviteLinkDto[] }` (owner session links excluded) |
| `POST` | `/api/boards/:id/invite-links` | Owner (account or guest owner) | `{ role: editor|viewer, kind?: member|guest, expiresInDays? }` | `201 { data: BoardInviteLinkDto }` |
| `DELETE` | `/api/boards/:id/invite-links/:linkId` | Owner | — | `204` (revokes link, sends realtime invalidation; owner links protected) |
| `POST` | `/api/invites/:token` | Signed-in account | — | `{ data: BoardDto }` (accepts member link; upgrades but never downgrades existing access; guest links rejected with 404) |

Invite link tokens are random 24-byte base64url strings. Guest links are opened
at `/guest/:token` in the browser (page), redeemed via `POST /api/guests/join`.

### Email invitations

| Method | Endpoint | Role | Request | Response |
| --- | --- | --- | --- | --- |
| `GET` | `/api/boards/:id/invitations` | Owner | — | `{ data: InvitationDto[] }` |
| `POST` | `/api/boards/:id/invitations` | Owner | `{ email, role: editor|viewer, expiresInDays? }` | `201 { data: InvitationCreatedDto }` (includes raw `token`, `inviteUrl`, `emailStatus`) |
| `GET` | `/api/workspaces/:id/invitations` | Workspace owner | — | `{ data: InvitationDto[] }` |
| `POST` | `/api/workspaces/:id/invitations` | Workspace owner | `{ email, expiresInDays? }` | `201 { data: InvitationCreatedDto }` |
| `GET` | `/api/invitations` | Signed-in (by session email) | — | `{ data: InvitationDto[] }` (received invitations) |
| `POST` | `/api/invitations/:id/accept` | Recipient signed in | — | `{ data: InvitationResponseDto }` |
| `POST` | `/api/invitations/:id/reject` | Recipient signed in | — | `{ data: InvitationResponseDto }` |
| `POST` | `/api/invitations/:id/resend` | Inviter/owner | `{ expiresInDays? }` | `{ data: InvitationCreatedDto }` (rotates token, extends expiry, resends) |
| `DELETE` | `/api/invitations/:id` | Inviter/owner | — | `{ data: InvitationDto }` (revoked) |
| `GET` | `/api/invitation-tokens/:token` | None (preview by token) | — | `{ data: InvitationPreviewDto }` |
| `POST` | `/api/invitation-tokens/:token` | Recipient signed in | `{ action: accept|reject }` | `{ data: InvitationResponseDto }` |

Email sending uses `RESEND_API_KEY` when configured; otherwise emails are logged
and recorded in `email_notifications` with status `logged`. The raw token is
never stored in the DB (only SHA-256 hash) and is included in the `/invitation/:token`
link.

## Canvas assets

| Method | Endpoint | Role | Request | Response |
| --- | --- | --- | --- | --- |
| `GET` | `/api/boards/:id/assets/config` | Editor+ | — | `{ data: { driver: "vercel-blob"|"local", maxBytes, allowedTypes } }` |
| `POST` | `/api/boards/:id/assets/upload` | Editor+ (Blob driver) | Vercel Blob `handleUpload` body (`clientPayload` contains `{boardId}`) | Blob client-upload token JSON |
| `POST` | `/api/boards/:id/assets/finalize` | Editor+ (Blob driver) | `{ pathname }` | `201 { data: AssetDto }` |
| `POST` | `/api/boards/:id/assets/upload-local` | Editor+ (local driver) | `multipart/form-data` with `file` | `201 { data: AssetDto }` |
| `GET` | `/api/assets/:id` | User or guest viewer+ | — | Binary image with `Content-Type`, `Content-Disposition: inline`, `X-Content-Type-Options: nosniff`; 403/404 otherwise |

- Allowed types: `image/jpeg`, `image/png`, `image/webp`, `image/gif`,
  `image/avif`; max 10 MB and 50M pixels, validated from real bytes with `sharp`.
- Asset pathnames must be under `boards/<boardId>/` without traversal.
- Guest editor uploads have `assets.created_by = NULL`.

## Version history / snapshots

| Method | Endpoint | Role | Request | Response |
| --- | --- | --- | --- | --- |
| `GET` | `/api/boards/:id/snapshots` | User or guest viewer+ | — | `{ data: BoardSnapshotDto[] }` newest first |
| `GET` | `/api/boards/:id/snapshots/:snapshotId` | User or guest viewer+ | — | `{ data: { snapshot: BoardSnapshotDto, elements: CanvasElement[] } }` |
| `POST` | `/api/boards/:id/snapshots/:snapshotId/restore` | User or guest editor+ | — | `{ data: { snapshot, elements } }`; saves safety snapshot first, returns elements for client CRDT replacement |

Snapshots are created automatically (first store, every 25 versions or 5 min)
and pruned to 20 per board.

## Reusable components

| Method | Endpoint | Auth | Request | Response |
| --- | --- | --- | --- | --- |
| `GET` | `/api/components` | Signed-in user | — | `{ data: ReusableComponentDto[] }` (own components) |
| `POST` | `/api/components` | Signed-in user | `{ name, description?, elements[] }` | `201 { data: ReusableComponentDto }` |
| `PATCH` | `/api/components/:id` | Signed-in owner | `{ name?, description? }` | `{ data: ReusableComponentDto }` |
| `DELETE` | `/api/components/:id` | Signed-in owner | — | `{ data: { id } }` |

Component elements are normalized on save (external links stripped, lock/hidden
cleared, bounds shifted to 0,0) and capped at 200 elements.

## Collaboration WebSocket

The WebSocket endpoint speaks Hocuspocus's Yjs protocol. Clients authenticate
by sending a short-lived token from `POST /api/boards/:id/collab-token` (see
[Collaboration](collaboration.md)). Token claims include `sub` (user or guest
id), `boardId`, profile (`name`, `email`, `avatarUrl`), optional `kind:"guest"`
and `guestLinkId`; no role is trusted from the token. The server re-resolves
DB access on connect and every 15 s/immediate invalidation, enforces read-only
for viewers, persists documents with debounced transactions, and sends
`{ type: "persisted", version, at }` stateless acks.

## Examples

### Account flow (curl)

```bash
# Create account (Better Auth)
curl -sS -c /tmp/forma.cookies -H 'content-type: application/json' \
  -d '{"name":"Alex","email":"alex@example.com","password":"correct-horse-battery"}' \
  http://localhost:3000/api/auth/sign-up/email

# Create workspace and template board
curl -sS -b /tmp/forma.cookies -H 'content-type: application/json' \
  -d '{"name":"Design"}' http://localhost:3000/api/workspaces

curl -sS -b /tmp/forma.cookies -H 'content-type: application/json' \
  -d '{"workspaceId":"<workspaceId>","title":"Sprint retro","template":"retro"}' \
  http://localhost:3000/api/boards

# Mint a collaboration token
curl -sS -b /tmp/forma.cookies -X POST \
  http://localhost:3000/api/boards/<boardId>/collab-token
```

### Create a guest link (owner)

```bash
curl -sS -b /tmp/forma.cookies -H 'content-type: application/json' \
  -d '{"role":"editor","kind":"guest","expiresInDays":7}' \
  http://localhost:3000/api/boards/<boardId>/invite-links
# share https://<web-host>/guest/<token>
```

### Error shape

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Board title is required.",
    "details": [{ "path": "title", "message": "Board title is required." }]
  }
}
```
