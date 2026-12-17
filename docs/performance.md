# Performance notes

Targets from the specification are engineering objectives, not claims. This
page records what was measured, on which hardware, and what was not measured.

## Conditions

- Device: Android 14 tablet (aarch64), Node.js v26.15.0, Termux.
- Command: `pnpm --filter @forma/web bench` (`apps/web/scripts/bench-core.ts`).
- Scope: pure `@forma/canvas-core` engine (no browser, no Konva, no network).
  Board sizes of 100, 300 and 500 elements with the mix shapes 78 %, sticky
  notes 12 %, connectors 10 % (connectors attached to shapes).
- "move/style commit + propagate" = `moveElements`/`setElementStyle` on a Y.Doc
  with an `update` listener applying the incremental update to a second
  replica, the work done per throttled drag commit (every ~70 ms during a
  drag) both locally and on a receiving client.

## Results (single run, representative)

| Operation | 100 elements | 300 elements | 500 elements |
| --- | ---: | ---: | ---: |
| `materializeElements` (read + Zod-validate all) | 1.06 ms | 2.23 ms | 3.76 ms |
| lookup + `getElementsBounds` (connector resolution) | 0.93 ms | 3.17 ms | 3.58 ms |
| `marqueeHits` (viewport-sized rectangle) | 0.81 ms | 1.99 ms | 3.58 ms |
| move commit + propagate to replica (1 element) | 0.21 ms | 0.14 ms | 0.16 ms |
| style commit + propagate (1 element) | 0.09 ms | 0.06 ms | 0.06 ms |
| encode full state (persist payload) | 2.91 ms | 6.43 ms | 10.40 ms |
| apply full state to fresh replica (document load) | 8.50 ms | 20.30 ms | 30.42 ms |
| local move + undo (history overhead) | 0.23 ms | 0.16 ms | 0.15 ms |

Memory after the 500-element runs: RSS ≈ 169 MB, heap ≈ 64 MB (whole Node
process including test harness, Yjs, Zod).

## Interpretation

- Per-commit work is small and dominated by Yjs update encoding, not by the
  number of elements: moving one element in a 500-element board costs about as
  much as in a 100-element board. Element-list operations (materialise, bounds,
  marquee) grow roughly linearly and stay in the low single-digit milliseconds
  at 500 elements on this device.
- Full-state persistence encoding costs ~10 ms at 500 elements, which is why
  saves are debounced (1.5 s, max 8 s) and run outside interaction handlers on
  the collaboration server.
- Document load (applying a 500-element full state to a fresh Y.Doc) takes
  ~30 ms here.

## Rendering design for interaction performance

These choices are structural (see `docs/architecture.md`); browser FPS was not
profiled on this device because no Chromium binary is available on Termux.

- Viewport pan/zoom updates only layer transforms and the grid; element nodes
  are not re-rendered or rewritten.
- Drag/transform previews mutate Konva node positions imperatively; Yjs
  commits are throttled (~70 ms) and grouped into a single undo step.
- Each element subscribes to its own nested Y.Map, so an update to one element
  re-renders only that element. The elements list is memoised and compares id
  order before re-rendering. The lookup cache is updated per changed key.
- Cursor/presence updates are rAF-throttled, published only through awareness
  and rendered in a DOM overlay that does not touch the Konva scene.
- Grid is one custom shape drawing dots with `fillRect` in screen space with
  zoom-adaptive spacing.
- Connector nodes re-resolve endpoints on element changes (needed so they
  follow attached shapes); this is O(1) per connector via the lookup cache.
  Curved/elbow routes are sampled into 24-segment polylines once per render,
  shared by Konva, PNG and SVG rendering.
- Remote selection outlines subscribe to document elements only while remote
  selections exist; the minimap recomputes bounds when the document changes
  (`useDocElements`), so boards with many rapidly changing elements pay an
  extra materialisation pass for it.
- Image elements cache loaded `HTMLImageElement`s by asset URL. Uploads are
  resized client-side to max 2048 px and compressed to WebP (GIF preserved)
  before upload to keep storage/transfer low; PNG exports preload image assets
  before rendering.

## What to profile next (browser)

- React DevTools Profiler / Konva `batchDraw` counts while dragging a
  multi-selection in a 500-element board.
- Long-task traces during `fit content` and full document load in Chromium.
- If needed: viewport culling for off-screen elements (currently all elements
  are mounted in Konva), shape caching for complex freehand strokes
  (`perfectDrawEnabled` is already disabled where possible), and lazy/throttled
  minimap updates for very large boards.
- Image-heavy boards: decode/memory cost of many large images, export
  durations with embedded SVG data URIs, and upload throughput under network
  throttling.
- Persistence window: measure real save latency end-to-end with network
  throttling; consider an append-only update log to narrow the ≤ 1.5 s crash
  window.

## Other performance-related behaviour

- **Dashboard:** server-rendered filtered/paginated page (9 boards) with SQL
  search/sort/favourite/archive filters (limit ≤ 50) and indexes on
  `updated_at` / membership / favourites lookups; board thumbnails are served
  by an authenticated SVG preview endpoint with short private caching.
- **Persistence:** debounced stores (1.5 s, max 8 s); failed stores stay in
  memory and are retried every 5 s; snapshots only every 25 versions or 5
  minutes, pruned in one batched delete; snapshot restores take the same
  advisory lock as stores.
- **WebSocket payloads:** Hocuspocus `websocketOptions.maxPayload` defaults to
  1.5 MB; awareness updates carry only cursor/selection/user fields and are
  coalesced by the provider. Image bytes never travel through Yjs.
- **Offline cache:** IndexedDB stores full Yjs state (no image bytes), bounded
  to 50 boards / 20 MB with LRU eviction.
- **Test coverage of scale:** `packages/canvas-core/tests/scaling.test.ts`
  builds 500 elements and exercises materialisation, bounds, marquee,
  connectors, move, z-order, cascade delete, SVG export, sync and undo.
