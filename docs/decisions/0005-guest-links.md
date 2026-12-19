# ADR 0005: Account-free guest links with full multiplayer access

## Status
Accepted

## Context
People often need to collaborate on a whiteboard without first creating an
account. Requiring every participant to sign up adds friction and invites
links only work for registered users. Guests still need multiplayer features
(live Yjs sync, awareness cursors/presence) and should be subject to the same
board-scoped authorisation and immediate revocation as signed-in members.

## Decision
- Extend `board_invite_links` with `kind` (`member` | `guest`). Member links
  keep the existing `/invite/:token` sign-in/accept flow; guest links are
  redeemed at `/guest/:token` with only a display name.
- Visitors can also **start a new board as a guest** from the landing page
  (`/guest/new` → `POST /api/guests/boards`). This creates an anonymous board
  under a non-login synthetic owner row, plus a private owner-scoped guest link
  whose session cookie grants owner capabilities (rename and guest-link
  management). Owner links are never listed in the share dialog and cannot be
  redeemed through the public join flow; the created board is not visible in
  any account dashboard.
- `POST /api/guests/join` validates an active guest link and issues a signed,
  httpOnly, board-scoped session cookie (`forma_guest_<boardId>`) containing a
  random guest id, link id and name. No `users` or `board_members` row is
  created.
- Web routes resolve either a Better Auth session or the guest cookie through
  a shared `BoardPrincipal` abstraction. Guest access is always re-derived from
  the invite link row on every request, so revocation and expiry take effect
  immediately. Guest editors can use board APIs (including image uploads with
  nullable `assets.created_by`); guest viewers are read-only.
- Collaboration tokens carry `kind: "guest"` and `guestLinkId` instead of an
  account user id. The collaboration server resolves the role from the guest
  link on connect and on every revalidation, blocks updates from viewer links,
  and closes guest connections when the link is revoked or expires.
- Guest-aware UI hides account-only affordances (member management, email
  invitations, reusable component library, command palette) while keeping
  presence, cursors, canvas editing, comments, version history and export.
  Guest owners get a guest/member-link-focused Share dialog; invited guest
  editors/viewers do not see the Share dialog.
- Guest-started boards can choose any board template (blank, brainstorm,
  kanban, retro, flowchart) and the landing page template cards deep-link into
  guest or account board creation.

## Consequences
- Guests participate in the same live document, presence and reconnection
  behaviour as signed-in collaborators without polluting the user/member
  tables.
- Revoking or expiring a guest link invalidates both HTTP and WebSocket access;
  open connections are closed via the existing invalidation channel and
  periodic revalidation.
- Guests are identified by their session/guest id, not a verified account;
  their display name is self-chosen and shown in presence/cursors only.
