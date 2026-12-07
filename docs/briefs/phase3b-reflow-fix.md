# Phase 3b: fix the wide-screen re-flow (Antigravity)

Claude's review of Phase 3 (screenshots at 900 / 1280 / 1600 / 2100 px) found three problems. They come from the
rule as written, so here is the exact algorithm. Edit `shared/layout/reflow.ts`, its use in
`runtime/kit/spec-app.tsx`, and `tests/layout-reflow.test.ts`. Nothing else. You can't run commands; Claude runs the
tests and screenshots again.

## What went wrong
1. **1600 px (16 columns): the right third is empty.** Pieces kept their 12-column widths, so the stats strip and the
   schedule/blockers row stop at column 12.
2. **2100 px (20 columns): the stats strip stretched to the schedule's height** (huge empty tiles), and the
   "Add onboarding task" form landed offset in the middle with blank space on both sides.
3. **A normal 1440 px laptop already gets 16 columns,** but Arrange edits the 12-column layout, so the layout changes
   when the owner enters or leaves Arrange on their own screen.

## The fix
**A. Thresholds** (`columnsForWidth`, by the grid's own width): under 640 stack (unchanged); 640 to 759 → 8; 760 to
1679 → **12**; 1680 to 2239 → 16; 2240 and up → 20. A normal laptop is then 12 (exactly the saved layout, the same as
Arrange). Arrange on a screen that would re-flow shows the 12-column layout at the width 12 columns would have at
1679 px, centred.

**B. Skyline packing** (replaces the current placement for 8, 16 and 20):
1. Order pieces by canonical (y, then x).
2. Width in cells = canonical width, clamped to [kind minimum, column count].
3. Keep a skyline: the lowest free y for every column. Place each piece at the leftmost x where its span has the
   lowest maximum skyline (ties → leftmost). This fills gaps under short pieces, like a masonry grid, while keeping
   reading order.
4. Pieces in a section stay together: pack a section's pieces as one block, in the section's own order.

**C. Close the right-hand gaps:** after packing, walk the pieces right to left. If the cells to a piece's right are
empty for its whole height up to the next piece or the grid edge, widen it into that space, but **only stretchy
kinds**: table, list, queue, timeline, chart, form, stats, checklist. Fixed-content kinds (number, result, progress,
button, text, custom, inputs) keep their width. A row that ends with a fixed piece keeps its gap.

**D. No vertical stretching in re-flowed layouts:** in 8, 16 and 20 columns, every piece's height is its own content
height. Never "fill the row height". In particular, a stats strip is never taller than its numbers.

## Tests (add to `tests/layout-reflow.test.ts`)
- `columnsForWidth`: 1440 px → 12, 1700 → 16, 2300 → 20, 700 → 8.
- At 12 columns the result equals the canonical layout exactly.
- At 16 and 20 columns, with the DME go-live tracker shape (stats 12 wide, schedule 8 + blockers 4, form 12): no
  overlaps; every piece ≥ its minimum; no stretchy piece has an empty cell beside it to the right edge; the stats
  piece's height equals its canonical (content) height; reading order kept (a piece never starts above an earlier
  piece in the same columns).
- At 8 columns a queue (min 8) spans the full width.

## Done means
A–D and the tests, each marked done or not done with the reason. No commit.
