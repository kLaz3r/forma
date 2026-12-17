# ADR 0001 — Better Auth with short-lived board-scoped collaboration tokens

## Status
Accepted (MVP)

## Context
Forma needs email/password authentication with server-validated sessions, and
a separate WebSocket collaboration server that must authenticate and authorise
each connection. The collaboration server may run on a different host than the
web app, so the web app's session cookie cannot be relied on there. Client
supplied ids must never be trusted.

## Decision
- Use **Better Auth** with its Drizzle adapter: `users`, `sessions`, `accounts`
  and `verifications` tables in the same PostgreSQL database. Sessions are
  httpOnly cookies validated server-side by `auth.api.getSession`.
- The web app mints a **short-lived (60 s), board-scoped HS256 JWT** from
  `POST /api/boards/:id/collab-token` after verifying the session and board
  access. The token contains `sub`, `boardId`, name/email/avatar — **not the
  role**.
- The collaboration server verifies the JWT, checks the token's board matches
  the requested document, then re-reads membership/role from Postgres to decide
  read-write vs read-only.
- The browser uses a token *function* so every reconnect gets a fresh token.
- Roles are re-validated every 15 s for open connections; changes/revocations
  close the session and force re-authentication.
- Invite/mint endpoints are rate limited; Better Auth limits auth endpoints.

## Consequences
- No shared session store is needed between services; rotating
  `COLLAB_JWT_SECRET` invalidates outstanding connection attempts only.
- Authorisation always reflects the database, even for tokens issued moments
  before a role change at connect time; mid-session changes take effect within
  one revalidation interval (15 s by default).
- A user-facing reconnect happens after a role change; the provider wrapper
  handles the Hocuspocus CLOSE message by reconnecting with a fresh token.
- Better Auth's default 3-per-10s sign-in/up rule was too strict for shared-IP
  test runs and teams behind one NAT; custom rules (20/min) are configured.
