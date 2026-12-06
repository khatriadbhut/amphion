# Layout engine

Import the pure TypeScript API from `shared/layout/index.ts`. All geometry is in
quarter-cell units: main dots are 4 units apart; the canvas is 48 units wide and
has no fixed bottom. Functions return detached objects and do not modify inputs.
No renderer, UI, or dependencies are included.

```ts
import { autoPlace, move, applyContentHeights } from './index.js';

const saved = autoPlace([
  { id: 'Revenue', kind: 'number', size: 'small' },
  { id: 'Customer health', kind: 'table', size: 'medium' },
]);
const moved = move(saved, 'Revenue', { x: 0, y: 24 });
if (moved.ok) {
  const render = applyContentHeights(moved.layout, { 'Customer health': 25 });
  // Draw render.layout. A conflict means scroll that source at its saved height.
  // Persist render.savedLayout; measured heights and shifts are only for this render.
}
```

## Resolved ambiguities in the brief

- **Missing kind/minimum information:** `Layout` has an optional serializable
  `pieces` record, populated by `autoPlace`. Resize and validation use it, including
  after JSON serialization. A geometry-only layout has a 1u × 1u minimum because
  its kinds cannot be recovered; tidy/insertion retain its current sizes, rounded
  up to whole cells for auto-placement. Pinned geometry is always copied exactly.
  Declared minimums can raise the kind minimum, never lower it.
- **Stretching numbers:** the brief both excludes numbers and explicitly allows
  them to stretch up to `full`. The explicit allowance is used: every kind may
  stretch to the row's free right edge, up to the 48u canvas width. An obstacle
  stops the stretch; its edge rounds inward to keep auto sizes in whole cells.
  Row height is the tallest member. Auto-placement is a forward reading-order
  flow; later pieces do not backfill gaps in earlier rows.
- **Existing pieces:** `autoPlace` takes its ids and reading order from `pieces`;
  removed ids are dropped, matching pinned ids retain exact geometry, and auto
  pieces start from their size classes again. Duplicate input ids and sizes that
  cannot fit the canvas throw `RangeError` because `autoPlace` has no failure
  result in its signature. Invalid pre-existing layouts should be validated first.
- **Manual-operation results and labels:** move, resize, swap, and relative
  placement return `{ ok: true, layout }` or a plain failure. Messages use ids as
  names because the contract has no display-label field. Unknown ids fail with
  `missing`; contradictory relative requests fail with `invalid`. Swaps are
  atomic, retain each size, exchange exact positions, and pin both pieces.
- **Snapping:** move/resize round to the nearest 4u by default, or nearest 1u with
  `fine`; midpoint ties round upward. Negative move requests fail before rounding.
  Bounds/minimums are checked on the resulting geometry, and a resize request
  below its minimum is rejected even if snapping could round it up. Resize pins
  the piece. Neither operation changes reading order.
- **Relative placement:** beside defaults to the right. A beside candidate must
  share some vertical extent with the reference; above/below must share some
  horizontal extent. Search main-dot positions for the nearest Manhattan
  distance to the aligned, touching position, breaking ties by y then x. There
  is no arbitrary distance cap: below can use the unbounded canvas; beside/above
  can fail if their requested side is blocked. Other pieces never move.
- **Insertion/tidy:** insertion starts a separate first row, then reflows existing
  autos at least that row's bottom further down than their previous y positions.
  If pins obstruct the top, insertion uses the earliest free row around them.
  It rejects duplicate ids. Undo is a detached copy of the entire previous layout.
  Tidy is only a returned preview and reuses stored kind/size metadata; it never
  pins pieces or changes reading order.
- **The gap under `near`:** `findFit` inspects the empty horizontal interval at
  the pointer, bounded by the canvas/neighboring pieces, from `ceil(near.y)` down
  to the first piece beneath that interval. It does not look upward or cross
  these side walls or that floor. An occupied pointer, unbounded gap, insufficient
  space, or any main-dot fit in that same gap returns `null`. Otherwise it finds
  the nearest integer position at the supplied current size, using Manhattan
  distance, with y then x as tie breakers. It checks main-dot *positions*; the
  supplied current size can already be fine-sized.
- **Content heights and saving:** `applyContentHeights` returns temporary
  `{ layout, savedLayout, conflicts }`. Rendered heights grow in integer units;
  `savedLayout` is a detached copy of the input, preserving saved minimum heights
  and positions. Recalculate each render from that saved baseline. Growth shifts
  autos below in shared columns, transitively, preserving original gaps. Pins
  keep their positions, including when their own content grows. A direct or
  downstream pinned collision rolls back that source's entire growth chain and
  reports `{ id, blockers, message }`; independent growth can still succeed.
  Reports are processed top-to-bottom then left-to-right. Unknown, non-finite,
  unsafe, and non-growing height reports are ignored. Kind-specific scrolling
  limits belong to the renderer; this function applies every supplied growth.
- **Validation:** issues contain `reason`, `ids`, and a plain `message`. Geometry
  uses safe integers (including the bottom edge); the canvas has no height cap.
  Validation checks placement keys/ids and duplicate reading-order ids in
  addition to the required bounds, minimums, overlap, and order/placement parity.

## Verification

The brief's exact Vitest command tries to write Vite's bundled configuration
and transform caches under the shared `node_modules` symlink, which is forbidden
in this worktree.
The equivalent read-only-dependencies invocation is:

```sh
node_modules/.bin/vitest run tests/layout.test.ts --configLoader native --no-cache --no-fsModuleCache
node_modules/.bin/tsc --noEmit -p tsconfig.json
```

The layout suite includes exact dashboard geometry, pinned obstacles, manual
operations, fine gaps, transient content growth and conflicts, purity, and 200
deterministic random sequences (30 operations each) checked for all layout
invariants after every operation.
