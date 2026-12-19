# Forma Documentation

Forma is a real-time collaborative infinite canvas. This documentation covers
the product for end users, the architecture for engineers, the data model,
the HTTP/WebSocket APIs, production deployment, security, testing, and
performance.

![Forma system architecture](diagrams/system-architecture.svg)

## Start here

| If you are… | Read first |
| --- | --- |
| **Using Forma** (accounts, guests, boards, drawing, sharing) | [User guide](user-guide.md) |
| **New to the codebase** | [Development guide](development.md) → [Architecture](architecture.md) → [Features](features.md) |
| **Building an integration** | [API reference](api.md) → [Collaboration protocol](collaboration.md) |
| **Working on the database** | [Database design](database.md) |
| **Deploying or operating Forma** | [Deployment guide](deployment.md) → [Operations runbook](operations.md) |
| **Reviewing security** | [Security](security.md) |
| **Writing or running tests** | [Testing guide](testing.md) |
| **Looking for performance numbers** | [Performance notes](performance.md) |
| **Understanding why decisions were made** | [Architecture decision records](decisions/) |

## Documentation map

| Document | What it explains |
| --- | --- |
| [User guide](user-guide.md) | Every user-facing feature: account vs guest flow, workspaces, templates, canvas tools, comments, components, images, sharing, history, exports, offline mode, settings, shortcuts, FAQ. |
| [Features](features.md) | Feature-by-feature engineering reference: where each feature lives in code, where its data is stored, permissions, and edge cases. |
| [Architecture](architecture.md) | System design, packages, runtime topology, request/auth flows, frontend rendering layers, state ownership, email/invitation flow, asset pipeline, error handling, limitations. |
| [Collaboration](collaboration.md) | Yjs document model, collaborative text and comments, undo, WebSocket auth, guest tokens, read-only enforcement, permission revalidation, multi-instance Postgres relay, persistence, snapshots, offline cache and reconnects. |
| [Database](database.md) | Complete ER diagram, every table/column/enum/constraint/index, authorisation model, deletion cascades, migrations, local and production database notes. |
| [API reference](api.md) | Conventions, error codes, authentication modes, rate limits, and every REST endpoint with requests/responses/examples. |
| [Deployment](deployment.md) | Vercel web app, Vercel Functions WebSocket collaboration server (and container alternative), Neon PostgreSQL, Blob storage, email, OAuth, environment variables, migrations, verification and troubleshooting. |
| [Operations](operations.md) | Health/metrics endpoints, structured logs/error reporting, backups/restore, migration rollback, orphan asset cleanup, audit log, quotas, rate-limit fallback and security headers. |
| [Development](development.md) | Local setup, scripts, repository tour, conventions, common contributor workflows, debugging and seeding. |
| [Security](security.md) | Trust boundaries, authentication, authorisation matrix, guest-session security, token design, invitation security, upload safety, cache privacy, secrets and hardening notes. |
| [Testing](testing.md) | Unit/integration/E2E strategy, suites and counts, CI pipeline, fixtures/helpers, and how to add tests. |
| [Performance](performance.md) | Benchmark conditions/results, rendering design choices, persistence/WebSocket/offline costs and what to profile next. |
| [Decisions](decisions/) | ADRs: auth & collab tokens, Yjs model & undo, persistence strategy, explicit board sharing, guest links, Vercel WebSocket hosting + Postgres sync relay. |

## Visual index

| Visual | Where to see it |
| --- | --- |
| System architecture | Above, and in [Architecture](architecture.md) |
| User journey | [User guide](user-guide.md) and [Features](features.md) |
| Board workspace UI map | [User guide](user-guide.md) |
| Request/asset/invitation flows, connection state, relay, ER diagrams | Mermaid diagrams in [Architecture](architecture.md), [Database](database.md), [Collaboration](collaboration.md), [Security](security.md), [Testing](testing.md), [Deployment](deployment.md) |

> Diagrams use [Mermaid](https://mermaid.js.org/) (rendered natively by GitHub)
> and standalone SVG files under [`diagrams/`](diagrams/).

## Quick glossary

| Term | Meaning |
| --- | --- |
| **Board** | One collaborative canvas and one Yjs document. Metadata lives in PostgreSQL; content lives in the Yjs document. |
| **Workspace** | Container that owns boards and has an owner plus optional members. |
| **Member** | Signed-in user with an explicit board role: `owner`, `editor`, or `viewer`. |
| **Guest** | Visitor with no account, authorised by a board-scoped guest link and signed cookie. |
| **Invite link** | Shareable link with a role and expiry. Member links (`/invite/:token`) require an account; guest links (`/guest/:token`) do not. |
| **Email invitation** | Pending token-based invitation for an email address; accepted from `/invitation/:token` or the dashboard. |
| **Snapshot** | Point-in-time copy of the encoded Yjs document used by version history/restore. |
| **Template** | Server-built initial Yjs document: brainstorm, kanban, retro, flowchart, or blank. |
| **Awareness** | Ephemeral Yjs presence data: user identity/colour, cursor, selection, text caret. Never persisted. |
| **Collab token** | Short-lived HS256 JWT minted by the web app and verified by the collaboration server. |
| **Principal** | Internal authorisation identity: either a signed-in user or a guest with a link id. |
| **Relay** | Postgres `LISTEN/NOTIFY` mechanism that keeps Yjs updates and awareness in sync across collaboration server instances. |

## Documentation conventions

- Code paths are relative to the repository root.
- "Requires owner/editor/viewer" refers to the effective board role (see
  [Security](security.md#authorisation)).
- API responses are wrapped as `{ "data": ... }` on success and
  `{ "error": { "code", "message", "details?" } }` on failure.
- Commands use `pnpm` because the repository pins pnpm v12.
