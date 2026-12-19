# ADR 0003: Persistence: advisory lock, merge-before-write, snapshots

## Status
Accepted (MVP)

## Context
The Hocuspocus `onStoreDocument` hook is debounced per document and serialised
per process by a save mutex, and failed stores keep the document in memory for
retry. Those guarantees do not cover multiple server instances writing full
snapshots of the same board, nor do they specify how to reconcile a live
document with what another writer persisted. A naïve "encode and overwrite"
debounced write could lose updates from another process, and a crash can lose
the last debounce window.

## Decision
`storeBoardDocument` writes the encoded Yjs state in one Postgres transaction:

1. `pg_advisory_xact_lock(hashtext(board_id))` serialises writers per board.
2. Abort quietly if the board no longer exists.
3. Read the stored state/version (seed an empty document row if absent).
4. **Merge before write:** `Y.applyUpdate(liveDoc, storedState)`: updates are
   commutative/idempotent, so nothing persisted by another writer can be lost;
   the merge uses an origin that skips store hooks to avoid feedback loops.
5. Write the re-encoded state with `version = previous + 1` and touch
   `boards.updated_at`.
6. Create a snapshot when there is none, every N versions (25) or after the
   snapshot interval (5 min); prune beyond retention (20).

Persistence is debounced (1.5 s, max 8 s) and Hocuspocus is configured with
`unloadImmediately: true` so closing the last connection flushes immediately.
After a successful store the document's connections receive a stateless
`{ type: "persisted", version, at }` message; the UI shows "Saved" only after
this acknowledgement. Failed stores remain in memory and are retried every
5 s via `retryFailedStores()`.

## Consequences
- Full-state writes are safe across instances without losing updates, at the
  cost of encoding/writing the whole document each time (≈ 10 ms for 500
  elements).
- Update (see ADR 0006): the collaboration server now supports multiple
  instances via a Postgres `LISTEN/NOTIFY` sync relay that forwards document
  updates and awareness between instances; persistence still uses the advisory
  lock + merge-before-write protocol below.
- A hard crash can lose at most one debounce window (≤ 1.5 s) of edits for
  active boards. An append-only update log or WAL-style table would narrow the
  window and is the recommended next reliability step.
- Snapshots exist as recovery points and are now surfaced in the Version
  History dialog for browsing, SVG preview and restore with a safety snapshot.
- `boards.updated_at` tracks canvas activity, so dashboards sort by real
  recency.
