# Security

This document describes Forma's trust boundaries, authentication and
authorisation design, token/cookie security, guest access, invitation security,
upload handling, privacy of local caches, secrets management and known
limitations.

## 1. Trust boundaries

```mermaid
flowchart TD
  Browser["Untrusted browser<br/>cookies, tokens, Yjs updates"] -->|"HTTPS REST + session/guest cookie"| Web["Next.js web server<br/>validates identity + permissions"]
  Browser -->|"WSS + short-lived JWT"| Collab["Collaboration server<br/>validates token + re-reads DB"]
  Web -->|"server-only SQL"| DB[("PostgreSQL<br/>source of truth")]
  Collab -->|"server-only SQL"| DB
  Web -->|"server-only credentials"| Blob[("Private Vercel Blob")]
  Web -->|"server-only API key"| Mail["Resend"]
  Browser -->|"private asset request"| Web
  Browser -->|"IndexedDB local cache"| Local[("Browser storage")]
```

- **Client input is never trusted** for identity, role, board id or guest
  status. Cookies/JWTs are signed; DB rows are re-read for permissions.
- **Only server code has database/service credentials**: web and collaboration
  servers use their own env; the browser never imports `@forma/db` server code
  or receives secrets.
- **Images are private**: elements contain only `assetId`; bytes are served
  through an access-checked API (Vercel Blob private store in production).
- **Access to the WebSocket server** goes through short-lived signed tokens; it
  does not rely on the web session cookie being forwarded.

## 2. Identity and session security

### Accounts (Better Auth)

- Email/password sign-up/sign-in, sessions stored in Postgres, httpOnly cookie
  validation server-side via `auth.api.getSession`.
- Passwords 8–128 characters, hashed by Better Auth (Better Auth accounts
  table). Password change requires the current password and revokes other
  sessions.
- Session lifetime 7 days with update age 24h.
- Better Auth limits auth endpoints (custom rules: 20/min for sign-in/up).
- `requireUser(request)` resolves identity only from the validated session
  cookie; routes never accept a user id from the body.
- Server Components (`getServerSessionUser`) and client pages are guarded
  server-side (`(app)/layout.tsx`, board page).

### Guest sessions

- A guest link (`board_invite_links.kind='guest'`) is exchanged at
  `/api/guests/join` or created with a guest board for a signed JWT stored in an
  **httpOnly**, `SameSite=Lax`, `Secure` (production) cookie named
  `forma_guest_<boardId>`.
- Cookie claims: `sub` (random guest UUID), `boardId`, `linkId`, `name`, `iss`,
  `aud`, `iat`, `exp`. Lifetime 30 days (`LIMITS.guestSessionTtlSeconds`).
- Signed with `COLLAB_JWT_SECRET` (shared with web/collab); JWT verification
  rejects tampering/wrong audience/issuer/expiry. Changing the secret
  invalidates all existing guest sessions and collab tokens.
- **No account/membership rows** are created for ordinary guests. Guest boards
  create one synthetic non-login user row solely to satisfy owner FKs; it has a
  random `guest-*` id and `guest-*@guests.forma.local` email and no password.
- **Re-derived authorisation:** on every HTTP request `resolveGuestBoardAccess`
  checks the link row exists, has `kind='guest'`, matches board, is not expired,
  and returns its role (`editor`/`viewer`; `owner` only for the private owner
  link created with the guest board). The cookie never contains a trusted role.
- **Private owner links:** guest-started boards receive an owner-scoped guest
  link whose token is only carried in the creator's session cookie; it is
  excluded from invite-link listings, rejects public join redemption (404), and
  cannot be revoked through the normal revoke endpoint. Guest owners can manage
  ordinary editor/viewer guest/member links.
- **Revocation/expiry:** deleting a guest link publishes
  `forma_collab_invalidation`; live guest connections close and reconnect is
  rejected. Expiry is enforced on HTTP access and periodic collab revalidation.

## 3. Authorisation

`packages/db/src/access.ts` is the single source of truth:

| Principal | Access derivation |
| --- | --- |
| Signed-in user | Workspace owner → `owner` on every board in workspace; else explicit `board_members.role` |
| Workspace member | Sees workspace, can create boards; no implicit board access |
| Guest | Active guest link by `linkId` + `boardId` + `kind='guest'`, unexpired; role from link row |
| Invitation recipient | Accepting creates/upgrades board or workspace membership |

- **Roles**:
  - `viewer`: read/receive live updates/export/view members/snapshots.
  - `editor`: viewer + canvas edits, image uploads, rename, snapshot restore.
  - `owner`: editor + membership/role management, invite/guest-link management,
    archive/delete.
- **Implicit workspace owner** cannot be demoted/removed via board APIs (409);
  board/member lists flag them `implicit: true`.
- **404 vs 403:** missing/invalid UUID/board returns 404; existing board without
  permission returns 403. Services enforce minimum roles server-side; UI hiding
  is not security.
- **Guest UI restrictions:** account-only features (member management/email
  invitations, component library, command palette) are hidden/only callable by
  accounts; guest owners get a guest/member-link-focused Share dialog. Backend
  still enforces account-only routes with `requireUser`.
- **Ownership/invite semantics:** member invite links accept signed-in users and
  only upgrade (never downgrade) existing access; workspace owner access is
  preserved.
- **Realtime enforcement:** WebSocket permissions are resolved from DB at
  connect; viewers are read-only connections (`connectionConfig.readOnly`),
  Hocuspocus rejects mutations; every connection revalidates every 15 s and on
  invalidation notifications; role/access changes close the session and force
  fresh-token reconnect.
- **Sensitive changes notify collab:** member/role/board/link/workspace
  mutations call `notifyBoardAccessChanged`, which emits `pg_notify` on
  `forma_collab_invalidation`; failures are logged and periodic revalidation
  remains the fallback.

### Authorisation matrix (board actions)

| Action | Viewer | Editor | Owner | Guest editor | Guest viewer | Guest owner |
| --- | :---: | :---: | :---: | :---: | :---: | :---: |
| Open board / receive updates | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Export / view history & snapshots | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Edit canvas / comments | — | ✅ | ✅ | ✅ | — | ✅ |
| Upload images / create elements | — | ✅ | ✅ | ✅ | — | ✅ |
| Rename board / restore snapshot | — | ✅ | ✅ | ✅ | — | ✅ |
| Manage guest/member links | — | — | ✅ | — | — | ✅ |
| Manage members/emails, archive/delete | — | — | ✅ | — | — | — (guest mode hides) |
| Reusable components | account | account | account | — | — | — |

## 4. Collaboration tokens

- Minted by `POST /api/boards/:id/collab-token` after resolving the request
  principal and re-checking board access.
- HS256 JWT signed with `COLLAB_JWT_SECRET`; issuer `forma-web`, audience
  `forma-collab`, TTL 60 s (`LIMITS.collabTokenTtlSeconds`).
- Claims: `sub`, `boardId`, `name`, `email`, `avatarUrl`, optional
  `kind:"guest"` + `guestLinkId`, `iss/aud/iat/exp`. **No role**.
- Collaboration server verifies signature/issuer/audience/expiry/algorithms and
  board id match, then re-reads DB access for `sub` or guest link. Invalid
  tokens get `invalid-token`; expired get `token-expired`; wrong board
  `board-mismatch`; no access `forbidden`.
- Browser gets a fresh token for every (re)connect via `getToken` function.
- **Secret mismatch** between web and collab projects manifests as
  `invalid-token` in the UI; see [Deployment troubleshooting](deployment.md#troubleshooting).
- The token is sent in Hocuspocus auth messages; it is short-lived and
  board-scoped, and contains no database/API secrets.

## 5. Invitations and share links

- **Invite links** (`board_invite_links`): random 24-byte base64url bearer
  tokens (192 bits of entropy), optional expiry (1–90 days), owner-created and
  revocable, listing/creation rate-limited (30/min). They are bearer URLs: anyone
  with the link can join (guest links require just a display name). Treat them
  like passwords; revoke if exposed.
- **Guest sessions** never expose the raw link token in API responses after
  join; the cookie contains link id, not the link secret? (The cookie is signed
  and maps to linkId; the link row itself is validated by id.) The guest link
  token is only in the invite URL and in link listings for owners.
- **Email invitations**:
  - Token is random and delivered only in the email/returned `inviteUrl` once;
    DB stores a SHA-256 **hash** (`token_hash` unique), status, expiry,
    inviter/recipient, resend count and response metadata.
  - Accept/reject requires a signed-in user whose email matches the invitation
    and a pending/valid status; token preview endpoint returns safe metadata
    before authentication and does not expose invitee secrets.
  - Resending rotates the token hash and extends expiry; revoking marks status
    revoked; expired invitations cannot be accepted.
  - Email HTML escapes user-provided names/titles; Resend API key is server-only.
- **Member links** are redeemed only by signed-in users; guest links cannot be
  redeemed as member links (404), and owner guest links are blocked from public
  join.

## 6. API hardening

- **Zod validation** for all JSON bodies/query params (`parseJsonBody`,
  `parseQuery`) and UUID path params (404 for malformed resource ids).
- **Consistent error envelope** returns `code`/safe `message` (+ validation
  details); unexpected errors log server-side and return generic
  `INTERNAL_ERROR` 500, never SQL/stack traces.
- **Rate limiting** shared in Postgres (`rate_limits`, atomic upsert) keyed by
  user/principal/token/IP as appropriate: collab tokens 60/min, invites/links
  30/min, uploads 60/min, guest joins 30/min/token, guest board creation
  10/min/IP, plus Better Auth auth rules. If the shared DB store is
  unavailable, a bounded per-instance in-memory fixed window with the same
  limit/key takes over and the error is logged.
- **CSRF/same-site**: session and guest cookies are `SameSite=Lax`, httpOnly,
  `Secure` in production; mutations are same-origin JSON/multipart from the app.
  No cross-site CORS is enabled for API routes.
- **Next.js hardening**: `poweredByHeader: false`; security headers include
  `X-Content-Type-Options: nosniff` on asset/preview responses; no arbitrary
  server-side URL fetching from user input except validated avatar URL stored as
  text and rendered as `<img>` (browser-side).
- **Open redirects**: auth `next` redirects are sanitized via `safeNextPath`.
- **Input limits**: text/element sizes bounded by Zod schemas; component
  elements capped at 200; comment/text char limits; payload size caps for
  WebSockets/HTTP uploads.

## 7. Image upload security

- Client-side validation/preprocessing is convenience only; **server re-validates
  real bytes**:
  - size ≤ 10 MB (`ASSET_MAX_BYTES`), non-empty;
  - `sharp` metadata parse must succeed; format must be JPEG/PNG/WebP/GIF/AVIF;
  - dimensions valid and ≤ 50M pixels;
  - pathnames must start with `boards/<boardId>/`, contain no `..`, allowed
    chars, ≤ 512 chars.
- Uploads require editor/owner access (signed-in or guest); reading assets
  requires viewer access to the asset's board (including guest sessions matched
  by board cookie). Asset rows are board-scoped; IDs are UUIDs.
- Storage is private: local files under `.data/uploads` (dev) are not publicly
  served; production uses private Vercel Blob objects read server-side via
  `@vercel/blob` and streamed with `Content-Disposition: inline` +
  `X-Content-Type-Options: nosniff` and `Cache-Control: private`.
- Image bytes never enter Yjs; deleting boards/assets cleans stored objects
  best-effort; board duplication copies objects with new pathnames and validates
  remapped asset ids.
- Local storage path resolution guards against path traversal.

## 8. Client-side data and privacy

- **Offline cache** (IndexedDB `forma-board-cache`) stores encoded Yjs state
  scoped per user+board (`userId:boardId`), bounded to 50 boards / 20 MB LRU.
  It contains no image bytes, comments are part of the doc, failed/revoked
  access clears the board entry, and sign-out clears the cache store. Shared
  devices should sign out to clear cached data.
- **Guest caches** are keyed by random guest id; leaving clears the guest cookie
  (cache entry remains until LRU/clear; use browser site-data clear to remove
  all offline data on a shared device).
- **Awareness** (names, cursors, selections, text carets, avatar URLs) is
  ephemeral and only shared with people connected to the same board.
- **Local storage** holds theme preference and guest display name convenience.
- **No analytics/telemetry** is enabled (Next telemetry disabled in build env
  examples; Better Auth telemetry disabled).

## 9. Secrets and configuration

- Secrets only in environment variables: `BETTER_AUTH_SECRET`,
  `COLLAB_JWT_SECRET`, `DATABASE_URL`/`DATABASE_URL_UNPOOLED` (credentials),
  `BLOB_READ_WRITE_TOKEN`, `RESEND_API_KEY`. Never commit `.env*` (only
  `.env.example` with placeholders).
- Web and collaboration server must share identical `COLLAB_JWT_SECRET` in the
  same environment; rotate by updating both and redeploying (invalidates
  outstanding tokens/guest cookies).
- Database credentials differ by environment; preview/production should not
  share production data unless intentional.
- Vercel Blob store should be **private**; don't use public blob URLs for board
  images.

## 10. Hardening implemented and remaining limitations

- **Security headers**: `next.config.ts` sets a strict CSP (`default-src
  'self'`, `object-src 'none'`, `frame-ancestors 'none'`, WebSocket connect
  sources, `upgrade-insecure-requests` in production), HSTS, `X-Frame-Options:
  DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy` and
  `Cross-Origin-Opener-Policy`. Inline styles/scripts are still allowed
  (`'unsafe-inline'`) because of Next.js hydration and the theme bootstrap;
  moving to nonce-based CSP is future work.
- **Rate limiter fallback**: when Postgres is unavailable, a bounded
  per-instance in-memory fixed-window limiter enforces the same key/limit
  instead of failing open across all requests. Fallback state is per-instance
  and resets on restart.
- **Server-side document validation**: the collaboration server removes
  schema-invalid element maps and enforces element/comment limits before load
  and before every store (invalid entries and excess over-limit entries are
  deleted from the CRDT, logged and counted in metrics). WebSocket payloads
  remain binary Yjs, so this is limit/schema enforcement rather than semantic
  business validation; clients still validate before rendering.
- **Multi-factor auth** is still not implemented (email/password, password
  reset, optional email verification, optional GitHub/Google OAuth and account
  deletion are implemented).
- Email verification is available and sent on sign-up, but `requireEmail
  Verification` is intentionally not enforced so existing accounts and guests
  keep working; the settings page shows verification status and resend action.
- OAuth providers are opt-in via environment variables; without them only
  email/password and guest flows are shown.
- **Account deletion** removes owned workspaces/boards and transfers boards
  created in other workspaces to the workspace owner; stored assets are
  deleted best-effort.
- **Guest display names** are self-chosen and unverified; duplicate display
  names are disambiguated in presence/cursors with a short stable id suffix,
  and presence colours are WCAG AA contrast-checked.
- **Audit log**: workspace owners can view security-relevant activity in
  `workspace_activity` via **Activity log** / `GET /api/workspaces/:id/activity`.
  It covers membership, invitations, links, board lifecycle and snapshot
  restores, not every canvas edit.
- **Quotas** limit boards per workspace (100), assets per board (200 / 250 MB),
  elements per board (10,000) and comment threads (5,000).
- Invitation/share links are bearer tokens; anyone with the URL can use an
  active guest link. Use expiry/revocation and avoid sharing public channels.
- Guest-started boards create synthetic user rows for FK ownership; these have
  no credentials and are hidden from account flows.
