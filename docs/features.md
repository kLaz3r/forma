# Feature Reference

This page maps every product feature to its implementation, data location and
access rules. For a non-technical walkthrough see the [User guide](user-guide.md);
for system design see [Architecture](architecture.md).

![Forma user journey](diagrams/user-journey.svg)

## Feature matrix

| Area | Feature | Stored in | Who can use it | Primary code |
| --- | --- | --- | --- | --- |
| Entry | Landing page, animated preview, template cards, theme toggle | Static/RSC | Everyone | `apps/web/src/app/page.tsx`, `globals.css` |
| Auth | Email/password sign-up/sign-in/sign-out, sessions, password reset, email verification, optional GitHub/Google OAuth, account deletion | `users`, `sessions`, `accounts`, `verifications`, `email_notifications` | Everyone / signed-in users | `lib/server/auth.ts`, `features/auth`, `features/settings` |
| Auth | Profile name/avatar, password change | `users`, `accounts` | Signed-in users | `features/settings` |
| Security | CSP/HSTS/security headers, structured logs + request ids, error reporting hook, shared rate limits with local fallback, audit log | `workspace_activity`, `rate_limits` | System-wide / workspace owner reads audit log | `next.config.ts`, `proxy.ts`, `instrumentation.ts`, `lib/server/logger.ts`, `lib/server/rate-limit.ts`, `features/activity` |
| Ops | Health/metrics endpoints, orphan image cleanup script, quotas | `assets`, `board_documents`, `workspace_activity` | Operators | `app/api/health`, `apps/collaboration/src/observability.ts`, `features/boards/server/asset-cleanup.ts`, `packages/shared/src/constants/limits.ts` |
| Guest | Start board as guest, guest link join, leave session | `board_invite_links`, synthetic `users` | Everyone | `app/api/guests/*`, `features/members/server/guest-boards.ts`, `lib/server/guest.ts` |
| Workspaces | Create/rename/delete, sidebar/navigation | `workspaces`, `workspace_members` | Owner / members | `features/workspaces/server/service.ts` |
| Workspace members | Add/remove members, list | `workspace_members` | Owner mutates; members view | `features/members/server/workspace-service.ts` |
| Boards | Create/rename/archive/restore/delete, move, duplicate | `boards`, `board_members`, `board_favorites`, `board_documents`, `assets` | Role-dependent | `features/boards/server/service.ts` |
| Board discovery | Search, sort, favourites, archived filter, pagination, URL state | `boards`, `board_favorites` | Signed-in members | `features/dashboard`, `features/boards/server/filters.ts` |
| Templates | Blank, brainstorm, kanban, retro, flowchart seed documents | `board_documents` (Yjs) | Board creators / guests | `features/boards/server/templates.ts`, `features/dashboard/components/dialogs.tsx`, `features/auth/components/guest-start.tsx` |
| Sharing | Board member invitations by email (existing users), role changes, removal | `board_members` | Board owners | `features/members/server/service.ts` |
| Sharing | Pending email invitations (board & workspace), accept/reject/resend/revoke, email outbox | `invitations`, `email_notifications` | Owners create; recipients respond | `features/invitations/server/service.ts`, `lib/server/email.ts` |
| Sharing | Member invite links (`/invite/:token`) and guest links (`/guest/:token`) | `board_invite_links` | Owners manage; anyone with active link joins | `features/members/server/invite-links.ts` |
| Canvas | Infinite canvas, pan/zoom, grid, minimap, search | Client UI state / Yjs | Board members/guests | `features/canvas`, `packages/canvas-core` |
| Canvas | Elements: rectangle, ellipse, diamond, sticky, text, frame, connector, freehand, image | Yjs `elements` map | Editors/owners + guest editors | `packages/canvas-core/src/objects`, `engine/commands.ts` |
| Canvas | Selection, marquee, move, resize, rotate, grouping, layers, lock/hide, align/distribute, snapping | Yjs fields + UI state | Editors/owners + guest editors | `features/canvas/actions.ts`, `CanvasStage.tsx`, `hierarchy.ts` |
| Canvas | Collaborative text editing + text inside shapes (centered, grouped, `containerId`) | Yjs `Y.Text` + geometry/group/container fields | Editors/owners + guest editors | `engine/collaborative-text.ts`, `engine/factories.ts`, `TextEditorOverlay.tsx` |
| Canvas | Comments/threads with replies and resolve, attached to elements or canvas | Yjs `comments` map | All board participants (can edit) | `engine/comments.ts`, `features/canvas/hooks/use-comments.ts`, `CommentLayer.tsx` |
| Canvas | Reusable component library (save/insert/rename/delete) | `components` (jsonb elements) | Signed-in users only | `features/components/server/service.ts`, `ComponentsPanel.tsx` |
| Canvas | Images: upload toolbar/drop/paste, client compression, server validation, crop, render | `assets` + Blob/local disk; Yjs stores assetId + geometry | Editor+ (signed-in or guest) | `lib/server/asset-storage.ts`, `features/boards/server/assets.ts`, `features/canvas/lib/upload-asset.ts` |
| Canvas | Export PNG and SVG | Client-side generation | All board participants | `features/canvas/export/*`, `packages/canvas-core/src/export/svg.ts` |
| Realtime | Live sync, presence, cursors, selections, remote text carets, reconnect, save status | Yjs doc + Awareness + Postgres documents | All board participants | `packages/collaboration`, `apps/collaboration`, `hooks/use-board-connection.ts` |
| Resilience | Offline cache in IndexedDB, retry overlay, error banners | Browser IndexedDB | All board participants | `lib/board-cache.ts`, `OfflineStatus.tsx` |
| History | Automatic snapshots, preview, restore with safety snapshot, retention | `board_snapshots`, `board_documents` | Everyone views; editor+ restores | `features/boards/server/snapshots.ts`, `HistoryDialog.tsx` |
| Security | Sessions, RBAC, guest link checks, JWT, rate limits, invalidation | Postgres + cookies | System-wide | `lib/server/*`, `packages/collaboration/auth`, `apps/collaboration/src/auth` |
| UI | Responsive layout, themes, dialogs, tooltips, toasts, route error/loading boundaries | Client/UI | Everyone | `components/*`, `app/**/error.tsx`, `loading.tsx` |

## Detailed notes

### Accounts and authentication

- Better Auth email/password with database sessions and httpOnly cookies.
- Passwords are 8–128 characters; sessions last 7 days and slide at 24h
  intervals (`lib/server/auth.ts`).
- Password reset (`/forgot-password` → `/reset-password?token=…`) and email
  verification (`/verify-email?token=…`) use one-hour tokens and send email via
  Resend or the logged outbox; verification is sent on sign-up but not
  enforced so existing accounts keep working.
- Optional GitHub/Google OAuth buttons appear when the matching client id/secret
  env vars are configured.
- Account deletion removes owned workspaces/boards, transfers boards created in
  other workspaces to the workspace owner, invalidates open collab sessions and
  cleans up stored assets.
- Auth endpoints are rate-limited (Better Auth defaults plus custom rules for
  sign-in/up, password reset, verification resend and account deletion).
- Workspace owners can view the `workspace_activity` audit log from the
  workspace actions menu; legacy invitation/email outbox rows remain in
  `email_notifications`.
- `requireUser(request)` resolves identity only from the server-validated
  session; never from request bodies.
- Settings updates name/avatar via Better Auth `updateUser` and changes
  password with `changePassword` (revoking other sessions).

### Workspaces and boards

- Explicit board sharing: workspace membership allows creating boards but does
  not grant access to boards you were not invited to; workspace owners have
  implicit `owner` access to all boards in their workspace.
- Board lifecycle: create (with optional template), rename, favourite,
  archive/restore, duplicate (copies Yjs state and remaps/copies image assets),
  move between workspaces, delete (cascades memberships, links, assets,
  document, snapshots, sync events).
- Duplicate board copies stored assets into new paths and rewrites image
  `assetId` references inside a new Yjs document.
- Dashboard list uses SQL filters/pagination (default 9 per page, API max 50)
  with `boards.updated_at` / workspace `updated_at` touched on canvas saves.

### Templates

- Templates are built as Yjs documents on the server with `createTemplateDocumentState`
  (`features/boards/server/templates.ts`) using the same element factories as
  normal boards.
- Template picker is available in the signed-in New Board dialog and in the
  guest start form. Landing template cards deep-link into both flows via
  `?template=` / `?newBoard=`.
- Invalid template query values fall back to `blank`.
- Board creation seeds `board_documents.state` with the template; guest boards
  do the same inside the guest board transaction.

### Sharing, invitations and guest access

- **Roles**: `owner` > `editor` > `viewer` (`packages/shared/src/constants/roles.ts`).
- **Direct member invites** (`POST /api/boards/:id/members`) add an existing
  account immediately; workspace owner implicit access cannot be removed.
- **Pending email invitations** create hashed single-use tokens, expire after
  1–90 days (default 7), track status (`pending|accepted|rejected|revoked|expired`),
  record resend count and email notifications. Recipients can accept/decline
  from `/invitation/:token` or `/api/invitations`.
- **Member invite links** (`kind=member`) are accepted by signed-in users and
  upgrade (never downgrade) membership.
- **Guest links** (`kind=guest`) are redeemed without an account; guest
  sessions are signed JWT cookies bound to a guest id + link id. Guest access is
  re-derived from the link row on each request and revalidation. Owner-scoped
  guest links created for guest-started boards are private and hidden from
  listings/public join.
- **Guest-started boards** use a synthetic non-login user + workspace +
  board/document + owner guest link in one transaction; the creator receives a
  board-scoped guest cookie.
- **Realtime invalidation**: any role/member/board/link/workspace mutation
  publishes on Postgres `forma_collab_invalidation`; collaboration instances
  close affected connections and re-authenticate.

### Canvas engine

- `@forma/canvas-core` is pure TypeScript (no React/DOM) and contains:
  - geometry math, viewport transforms, snapping, spatial index, bounds;
  - Zod element schemas and factories with defaults/limits;
  - element commands (`createElement`, `patchElement`, `moveElements`,
    `deleteElements`, `changeZOrder`, align/distribute, clipboard, frames,
    grouping, text helpers, consensus comments);
  - local undo (`createLocalHistory`) using `LOCAL_ORIGIN`;
  - SVG serializer and text metrics.
- Element types: `rectangle`, `ellipse`, `diamond`, `text`, `sticky`,
  `connector`, `freehand`, `image`, `frame`.
- Shared element fields: `id`, `x`, `y`, `width`, `height`, `rotation`, `z`,
  `style`, optional `name`, `locked`, `hidden`, `groupId`, `frameId`,
  `containerId`. Connectors have endpoints, routing, arrows/markers, label.
- Text/sticky/connector label are stored as collaborative `Y.Text`; geometry and
  style fields live as plain values in nested `Y.Map`s. Changes are validated
  with Zod on write and parse defensively on read.

### Text inside shapes

- `createTextElementInShape(shape, options)` centers text inside a shape with
  `textAlign: center`, rotation inherited from the shape, width reduced for
  ellipses/diamonds, and a `containerId` pointing to the host shape plus shared
  `groupId`.
- `CanvasStage` detects a text-tool click inside a shape (or on existing
  shape-bound text) and either edits existing text or creates centered text.
- `TextEditorOverlay` recomputes vertical position/height while typing;
  transform handling re-centres attached text after shape/group transforms.
- Copy/paste remaps or drops `containerId`; deleting the host clears the link;
  component normalization strips stale container links.

### Comments

- Comment threads live in a separate Yjs `comments` map (not in `elements`),
  with anchor (`elementId` + world point/offset), author, body, timestamps,
  resolved state/by/at and replies. Anchors follow attached elements.
- `use-comments` exposes CRUD actions; `CommentLayer` renders pins/popovers.
  Comment threads are validated/capped on read (body ≤ 2000 chars).
- Comments sync live, are stored with the document, and appear in snapshots.

### Components library

- `POST /api/components` normalizes selected elements (drops external links,
  clears lock/hidden, translates bounds to 0,0) and stores them in `components`
  as JSONB with computed width/height.
- Users can list, rename/describe, insert (fresh ids/positions/z keys, centered
  at click or viewport center), and delete components. It is per-user and
  hidden for guest sessions.
- Inserted components still run through canvas schema validation and frame
  membership sync.

### Images and assets

- Browser pre-processes images: allowed MIME types PNG/JPEG/WebP/GIF/AVIF,
  source ≤ 25 MB, output ≤ 10 MB, non-GIF downscaled to max 2048 px and encoded
  as WebP quality 0.85 (GIF preserved).
- Server config endpoint reports storage driver and limits. With
  `BLOB_READ_WRITE_TOKEN` (`vercel-blob`), browser uploads directly to a private
  Vercel Blob via `/api/boards/:id/assets/upload` token route, then finalizes
  with `/assets/finalize`; validation reads Blob bytes and runs `sharp`.
  Otherwise local disk (`ASSET_LOCAL_DIR`, default `.data/uploads`) is used
  through multipart `/assets/upload-local`.
- `sharp` validates real image bytes, format, dimensions (≤ 50M pixels), and
  max 10 MB before inserting `assets` rows. Assets are board-scoped and served
  by `/api/assets/:id` after viewer access (including guest sessions).
- Yjs image elements store only `assetId`, natural size, geometry and crop;
  image bytes never enter Yjs. Deletion removes stored objects best-effort;
  board duplicate copies objects and remaps asset ids.

### Realtime collaboration, persistence and history

- Each board has one Yjs document; `elements` and `comments` are shared maps,
  metadata holds schema version. Collaboration server runs Hocuspocus v4 with
  auth, read-only enforcement, awareness, revalidation, persistence, snapshots
  and a Postgres sync relay for multi-instance deployments (see
  [Collaboration](collaboration.md)).
- Saves are debounced 1.5 s / max 8 s, serialised per board with an advisory
  lock, merge stored state into live state before writing (no lost updates),
  increment version, touch board/workspace activity, create/prune snapshots,
  and send a stateless persisted ack. Failed stores stay in memory and retry
  every 5 s.
- History snapshots: first store, every 25 versions, or after 5 minutes;
  retention 20. Restore requires editor+, takes the same lock, saves a safety
  snapshot, returns elements, and the client applies them with
  `replaceElements` in one undoable CRDT transaction.

### Offline cache and sync UX

- IndexedDB cache v2 stores per-user+board encoded Yjs state (no image bytes),
  debounced 400 ms, flushed on visibility change/pagehide/unmount, LRU eviction
  at 50 boards / 20 MB. Cache is cleared on sign-out or revoked/missing access.
- Cached state merges with non-local origin so it doesn't enter undo history.
- UI mirrors connection status, scope (`read-write`/`readonly`), unsynced
  change count, persisted version, last sync time, errors and presence.
- `OfflineStatus` overlay + top bar pill provide retry on demand.

### Exports

- PNG: offscreen React root renders `ElementContent` via Konva to a canvas sized
  to content bounds + 40 px padding, max pixel ratio 2, capped at 8192 px,
  preloads images; empty boards export 800×600.
- SVG: pure `serializeSvg` in canvas-core, handles every element type, text
  wrapping/formatting, connector routing/markers/labels, opacity, hidden
  filtering, images via data URI map; PNG/SVG downloads are client-side blobs.

### UI, theming and resilience

- Tailwind v4 design tokens for light/dark themes; `ThemeProvider` stores
  preference in localStorage and applies `.dark` before hydration.
- Sonner toasts, Radix-style dialogs/dropdowns/tooltips, accessible labels,
  data-testids for E2E, responsive layouts down to tablet.
- Route-level error boundaries (`error.tsx`, `global-error.tsx`) and loading
  skeletons; API client normalizes `{ error: { code, message, details } }`.
- Landing page uses lightweight CSS motion (float, cursor drift, pulse, dash,
  gradient pan) and disables animations under `prefers-reduced-motion`.
