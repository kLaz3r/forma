# ADR 0004: Explicit board sharing, immediate membership invites

## Status
Accepted (MVP)

## Context
The specification includes workspaces, workspace members, boards and board
members, and requires that boards cannot be opened without authorisation and
that users only see accessible workspaces/boards. It leaves open whether
workspace membership implies access to every board in the workspace, and
whether invitations can target unregistered emails.

## Decision
- **Explicit board sharing.** Workspace membership lets a user see the
  workspace and create boards inside it, but a board is only accessible to
  people with a `board_members` row, plus the workspace owner who has implicit
  `owner` access to every board in their workspace. Creating a board inserts an
  explicit `owner` membership row for its creator.
- Roles: board `owner` > `editor` > `viewer`. Only owners invite members,
  change roles or delete the board; editors can edit the canvas and rename the
  board; viewers can open the board, receive updates, export and view the
  member list. Workspace owners cannot be demoted or removed through board
  member APIs.
- **Invites target registered users by email.** The email is looked up in
  `users`; membership takes effect immediately. Unknown emails return a clear
  404; existing members and workspace owners return 409.
- Lists only include accessible resources: dashboards list boards the user
  owns or was invited to; workspace board lists require workspace access and
  only show boards the user can open. Board counts follow the same rule.
- Deletion is hard delete with explicit cascade rules (see
  `docs/database.md`). Deleting a user who created boards is restricted.

## Consequences
- Every board has an explicit, auditable membership list; the invite flow and
  the access-control E2E test are meaningful without special cases.
- Workspace members need an explicit invite to open each other's boards,
  matching the "private by default" product stance.
- ~~There is no pending-invitation state or email delivery; inviting someone
  who has not signed up requires them to register first.~~
  **Update (post-MVP):** pending email invitations (`invitations` table,
  hashed tokens, accept/reject/resend/revoke, Resend or dev-log delivery) and
  member/guest invite links were added later. Board/workspace owners can invite
  unknown emails; membership still only takes effect after acceptance (or for
  invite links, after the signed-in user accepts). See
  [Features](../features.md#sharing-invitations-and-guest-access) and
  [Database](../database.md).
- Workspace membership is managed from the workspace Members dialog (owner
  only); workspace owners already see all boards.
