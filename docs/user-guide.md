# Forma User Guide

Forma is a collaborative infinite canvas for thinking together: sketch
diagrams, collect sticky notes, write text, connect ideas, drop images, and
comment on a shared board that updates live for everyone.

This guide walks through every part of the product, from your first visit to
advanced sharing and export.

![Forma user journey](diagrams/user-journey.svg)

## 1. Ways to get started

### Create an account

1. Open the landing page and choose **Get started**.
2. Sign up with your name, email and a password (8–128 characters). If
   GitHub/Google sign-in is configured, use **Continue with GitHub/Google**.
3. You land on the dashboard. Create a workspace, then create a board.
4. We send a verification email (when email delivery is configured, it is
   logged to the outbox locally); confirm your address from the link or resend
   it from **Settings**.
5. Forgot your password? Use **Forgot password?** on the sign-in page to
   receive a one-hour reset link.

Accounts can manage workspaces, invite people by email, send member/guest
links, star and archive boards, view a workspace **Activity log** (owners),
change account settings, delete their account from **Settings**, and receive
board invitations in the dashboard.

### Start as a guest (no account)

1. On the landing page choose **Start a board as guest**, or pick one of the
   **template cards** under *Skip the blank canvas*.
2. Enter a display name and board title, optionally choose a template
   (Blank, Brainstorm, Kanban, Retrospective, Flowchart), and click
   **Start board**.
3. You enter the board as its guest owner. Your name appears on cursors and in
   the presence list. You can edit, rename, upload images, open history,
   export, and share by creating guest links.
4. The **Leave** button clears your board-scoped guest cookie and returns to
   the landing page.

Guest sessions are board-scoped and stored in a signed, httpOnly cookie for
30 days. Revoking or expiring the guest link ends access immediately.

### Join a board with a guest link

A board owner can create a **Guest link** from **Share → Invite links**.
Recipients open `/guest/<token>`, enter a display name, and join the board with
the link's editor or viewer role:

- **Editor**: can draw, edit, upload images, comment, and restore snapshots.
- **Viewer**: sees live updates and presence but is read-only.

The token can be revoked at any time from the Share dialog. Expired links stop
working at the expiry date.

### Join with a member invite link

Member links are created the same way with **Member link** selected. Opening
`/invite/<token>` while signed out asks you to sign in first; after sign-in you
can accept and become an editor or viewer on that board.

### Accept an email invitation

If a board/workspace owner invites your email address directly:

- Existing users can be added immediately from the Share/Workspace Members
  dialog.
- Other addresses receive a pending **email invitation** link:
  `/invitation/<token>`.
- Pending invitations also appear in the dashboard. You can **accept** or
  **reject** them, and owners can **resend** or **revoke** invitations.
- In local/self-hosted development without an email provider, invitation
  emails are logged and stored in the database instead of sent.

## 2. The landing page

The landing page introduces the product, shows a live animated canvas preview,
explains the core features and how it works, and links to the four templates
(Brainstorm, Kanban, Retro, Flowchart). Clicking a template starts that
template directly:

- Signed out → `/guest/new?template=<id>` with the template preselected.
- Signed in → `/dashboard?newBoard=<id>` with the New board dialog open and
  the template selected.

Themes can be switched from the header sun/moon button; all pages support
light and dark themes.

## 3. Workspaces and boards

### Workspaces

A workspace groups related boards. The workspace owner can:

- Create, rename and delete the workspace.
- Add registered users by email and remove workspace members.
- See all boards inside the workspace (implicit board **owner** access).
- Send workspace invitations by email.
- Open **Workspace actions → Activity log** to review who created, renamed,
  shared, joined, left, archived, moved or restored boards and snapshots, and
  invited or revoked links. Workspaces are limited to 100 boards; boards have
  per-board image quotas (200 images / 250 MB).

Workspace members can see the workspace and create boards inside it, but they
cannot open a board in that workspace unless they are explicitly a member of
that board (or the workspace owner). Removing someone from a workspace does not
remove their explicit board memberships.

### Dashboard

The dashboard shows boards you can open across your workspaces.

- Toggle between **All boards** and each workspace in the sidebar.
- Search by title, sort by **Recent activity**, **Name A–Z**, or **Newest
  first**, filter by **Favourites** or **Archived**, and paginate.
- Filters are reflected in the URL so views can be shared or reloaded.
- **New board** opens a dialog to choose workspace, title, and template.
- Board cards show a rendered SVG thumbnail, role/access badges, favourite
  star, and a menu for rename, duplicate, archive/restore, move to workspace,
  or delete (respecting permissions).
- Empty states explain how to create a workspace or board.

### Board templates

| Template | What you get |
| --- | --- |
| **Blank board** | Empty canvas. |
| **Brainstorm** | Prompt sticky notes and idea stickies in a grid. |
| **Kanban** | To do / In progress / Done columns with starter cards. |
| **Retrospective** | What went well / What to improve / Action items columns with note stickies. |
| **Flowchart** | Connected Start → Decision → Done shapes and connectors. |

Templates can be chosen when creating a board (dashboard or guest start),
including by clicking a template card on the landing page.

## 4. The board workspace

![Board workspace map](diagrams/board-workspace.svg)

### Top bar

| Control | What it does |
| --- | --- |
| Back arrow | Returns to the workspace (or home for guests). |
| Board title | Click to rename (editors/owners; guest editors/owners included). |
| Undo / Redo | Reverts/restores only your own changes. |
| Save status | `Saved`, `Saving…`, `Offline`, `Sync failed`, or `View only`. |
| Presence avatars | People currently on the board (signed-in and guests). |
| History | Browse, preview and restore snapshots. |
| Share | Manage members, invitations and member/guest links (owners, or guest owners for guest links). |
| Export | Download the board as PNG or SVG. |
| Command palette | Quick commands (hidden for guests). |
| Theme toggle | Light/dark appearance. |
| Account menu / Guest controls | Dashboard, settings, sign out; guests see their badge and **Leave**. |

### Tool palette

| Tool | Shortcut | Notes |
| --- | --- | --- |
| Select | `V` | Select, move, resize, rotate, edit text on double-click. |
| Hand / pan | `H` | Drag the canvas; Space+drag also pans. |
| Rectangle | `R` | Click for default size or drag for custom size; Shift constrains to a square. |
| Ellipse | `O` | Same as rectangle, constrained to a circle with Shift. |
| Diamond | `D` | Decision shape. |
| Sticky note | `S` | Coloured note with editable text. |
| Text | `T` | Click for text, drag for a fixed-width text box, or click inside a shape (see below). |
| Connector | `C` | Drag from a shape/boundary to another shape or empty space. |
| Pen / freehand | `P` | Draw freehand strokes; simplified on release. |
| Comment | tool button | Click on the canvas or an element to start a comment thread. |
| Image upload | toolbar button / drag-drop / paste | PNG, JPEG, WebP, GIF, AVIF up to 10 MB (downscaled/compressed in browser). |

The active drawing tool stays selected after creating an element; press `Esc`
or `V` to return to Select. Viewers cannot use editing tools.

### Text inside shapes

When the **Text** tool clicks inside a rectangle, ellipse, or diamond:

- A text element is created centred horizontally and vertically inside the
  shape, with `textAlign: center`, inherited rotation, and a narrower box for
  ellipses/diamonds.
- The text is automatically grouped with the shape (`groupId`) and remembers
  its host shape (`containerId`). Moving, resizing or rotating the group keeps
  the text centred inside the shape.
- Typing wraps the text and re-centres it vertically as it grows.
- Clicking existing shape-bound text with the Text tool edits that text
  instead of creating a duplicate.
- Deleting the host shape clears the text's container link so remaining text
  is not orphaned to a missing shape.

### Selecting, transforming and arranging

- Click to select; Shift/Ctrl/Cmd+click toggles multi-selection; drag on empty
  canvas for a marquee selection.
- Drag to move; selected elements show a transformer for resize and rotation
  (rotation in 15° steps with Shift; images/shapes/stickies support rotation).
- **Group** (`Ctrl/⌘ G`) and **Ungroup** (`Ctrl/⌘ Shift G`): grouped elements
  select and move together.
- **Align** and **Distribute** actions plus smart alignment guides appear
  while moving. **Snap to grid** toggles 24-unit snapping.
- **Layers panel**: topmost-first list with select, locate, reorder, rename,
  lock and hide.
- **Context toolbar**: fill/stroke/text colours, opacity, stroke width/style,
  text formatting (size, bold, italic, underline, alignment), connector
  routing (straight/elbow/curved), arrows/markers, labels, and layer actions.
- **Frame elements** can contain other elements; moving/resizing a frame moves
  its contents, and double-clicking a frame selects its contents.
- **Connectors** attach to elements and follow them; deleting an attached
  element removes its connectors. Routing and labels are editable.
- **Comments**: place comment threads on an element or free canvas point,
  reply, and resolve/reopen. Comment pins follow attached elements.
- **Images**: uploaded files are stored privately; the canvas element only
  stores the asset id + geometry. Images can be cropped, moved, resized and
  rotated, and are included in PNG/SVG exports.
- **Reusable components**: select elements and choose **Save to library**
  (context toolbar / context menu / command palette) to save a named reusable
  component. Open **Components** (top-right) to insert, rename or delete your
  saved components. Components are personal to the signed-in user and hidden
  for guests.
- **Search** (`Ctrl/⌘ F`): find elements by text or name and jump to them.
- **Minimap**: shows the viewport and board contents; click/drag to navigate.
- **Command palette** (`Ctrl/⌘ K`): create elements, switch tools, edit/arrange,
  zoom, retry sync, export, navigate, and open boards (signed-in users).

### Editing text

Double-click a text or sticky element, or create a new text/sticky, to open the
in-place collaborative text editor. Text edits are committed live (throttled)
and on blur/`Esc`/`Ctrl/⌘ Enter`. Remote text carets are shown for
collaborators editing the same text. Vertical centring is maintained for text
inside shapes as it grows.

## 5. Sharing and permissions

### Roles

| Capability | Viewer | Editor | Owner |
| --- | :---: | :---: | :---: |
| Open board, see live updates/presence/comments | ✅ | ✅ | ✅ |
| Export PNG/SVG, browse history/snapshots | ✅ | ✅ | ✅ |
| Draw/edit/delete canvas elements, upload images, edit text | — | ✅ | ✅ |
| Rename board, restore snapshots, save components | — | ✅ | ✅ |
| Share dialog: members, invitations, invite/guest links | — | — | ✅ |
| Change roles, remove members, archive/delete board | — | — | ✅ |

The share dialog lists everyone with explicit access (workspace owner shown as
implicit owner with a locked badge). Owners can invite by email, change roles,
remove members, copy the board link, and create/revoke member and guest links
with 1/7/30-day expiry. Changes apply immediately to open connections.

### Guest board owners

A guest who starts a board is its owner for that board. Their Share dialog is
guest-focused: they can create/revoke guest links (and member links) but do not
get member email management or reusable components. A guest owner's private
owner link is never listed and cannot be redeemed through the public join page.

## 6. History, save and offline behaviour

- The board header pill shows sync/save state: **Saved**, **Saving N unsynced
  changes…**, **Offline**, **Sync failed**, or **View only**.
- Snapshots are created automatically on the first save, every 25 persisted
  versions, or when the newest snapshot is older than 5 minutes; up to 20 are
  retained per board.
- **History** lists snapshots newest first, shows a rendered preview and
  element breakdown, and lets editors/owners restore after confirmation. The
  current board is saved as a safety snapshot first. Restore applies as one
  undoable change and syncs live to all collaborators; viewers can preview but
  not restore.
- The latest board is cached in your browser's IndexedDB per user+board. If
  the network drops, you can keep sketching; edits sync back on reconnect. Up
  to 50 boards / 20 MB are cached. Access revocation removes the cached copy.
- If sync fails, an overlay explains the state and offers **Retry now**; the
  command palette also has **Retry sync connection**.

## 7. Export

From **Export** in the top bar:

- **PNG**: rendered offscreen from the same canvas components, content bounds
  plus padding, no UI chrome, up to 2× pixel ratio (capped at 8192 px); assets
  are preloaded. Empty boards export a clean image.
- **SVG**: vector export covering shapes, stickies, text (formatting and
  wrapping), connectors (routes/labels/arrows), freehand, frames, and embedded
  images as data URIs. Hidden elements are omitted.

## 8. Account settings

Open **Settings** from the account menu:

- Update display name and optional avatar URL (https/http, max 512 chars).
- Change password (current password required; other sessions are signed out).

## 9. Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `V` / `H` / `R` / `O` / `D` / `S` / `T` / `C` / `P` | Select / Hand / Rectangle / Ellipse / Diamond / Sticky / Text / Connector / Pen |
| `Space` + drag, middle mouse drag | Pan canvas |
| Mouse wheel / two-finger scroll | Pan canvas |
| `Ctrl/⌘` + wheel, pinch | Zoom around pointer |
| `Ctrl/⌘ Z` / `Ctrl/⌘ Shift Z` / `Ctrl Y` | Undo / Redo |
| `Delete` / `Backspace` | Delete selection |
| `Esc` | Exit editing/tool/deselect |
| `Ctrl/⌘ A` | Select all |
| `Ctrl/⌘ C` / `X` / `V` / `D` | Copy / Cut / Paste / Duplicate |
| `Ctrl/⌘ G` / `Ctrl/⌘ Shift G` | Group / Ungroup |
| `Ctrl/⌘ F` | Board search |
| `Ctrl/⌘ K` | Command palette |
| Arrow keys / `Shift`+arrows | Nudge 1 unit / 10 units |
| `Shift` while drawing/resizing/rotating | Constrain square/circle/aspect or 15° rotation |

## 10. FAQ and troubleshooting

**Do guests need an account?** No. They need either a guest link for an
existing board or can start their own guest board from the landing page.

**Why can't I edit?** You are probably a viewer or your guest link has viewer
role; the top bar shows **View only**, and editing tools are hidden. Ask an
owner for editor access.

**Why did I lose access while on a board?** An owner changed your role, removed
you, revoked your guest link, or the link expired. Forma reconnects and shows
an "Access changed" overlay. Open the board again or ask for a new link.

**Can I use Forma offline?** Boards you previously opened remain available
from the local cache; edits sync when the connection returns. Images and some
actions still need a network connection.

**What happens if I change my password?** Other sessions are signed out.

**Why did an invitation email not arrive?** Production uses Resend when
`RESEND_API_KEY` is set; otherwise invitation emails are logged and their links
can still be copied from the Share dialog or invitation list. Ask an owner to
open the Share dialog and resend/copy the invitation link.

**Are images public?** No. Assets are private and served through
`/api/assets/:id` only after checking board viewer access (Blob private storage
in production, local disk in development).

**Where are the production logs?** Web logs are in Vercel; collaboration
server logs are in the hosting platform (Vercel project or container host).
See [Deployment troubleshooting](deployment.md#troubleshooting).
