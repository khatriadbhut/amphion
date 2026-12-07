# Phase 3 brief: denser apps, more columns on wide screens, Arrange auto-scroll (Antigravity)

From the owner's review (`docs/DECISIONS.md`, 8 Dec, points 5, 6, 11, 12) and the logged **responsive columns rule**.
This phase covers the **generated apps**: `runtime/kit/*`, `runtime/builder-controls.ts` and `shared/layout/*`.
Another job is editing `client/builder/*` at the same time, so don't touch it, `server/`, or the harness.

You can't run commands. Edit files only; Claude type-checks, runs the unit and browser tests, screenshots apps at
several widths and in both themes, and measures before merging.

## 1. Compact density (points 6, 11): apps read as tight bento grids, not congested
- In `runtime/kit/kit.css`, add a compact scale for both the light and dark kit themes: body text 13 px (from 14),
  piece title 14 px / 500, big numbers about 28% smaller, piece padding 14–16 px (from about 22), row heights about 15%
  shorter, the gap between pieces 12 px. Keep the type hierarchy and contrast; nothing below 11.5 px.
- The app title block shrinks to match (title about 26 px, subtitle 13 px) and its top margin halves.
- Light kit apps must change the same way: owners see them in both.

## 2. Columns follow the width; every piece still fits (point 12, and the logged rule)
- The saved layout is the canonical 12-column one; Arrange always shows and edits it.
- When viewing (not arranging), `SquareGrid` in `runtime/kit/spec-app.tsx` picks the column count from its width so
  cells stay in a compact range (about 64–96 px): under 640 px stack (unchanged), otherwise 8, 12, 16 or 20 columns.
- **At 12:** the saved layout exactly. **Any other count:** a pure helper in `shared/layout/` (for example
  `reflow(layout, pieces, cols)`) re-flows the pieces in reading order (canonical top, then left). Each keeps its
  canonical width in cells, clamped to at least its kind's minimum (`shared/layout/defaults.ts`) and at most the
  column count. Pieces are placed with the engine's own first-fit (`findFit`), and heights still come from content.
- No piece is ever narrower than its kind's minimum; a piece whose minimum exceeds the column count spans the full
  width. Sections keep their pieces together.
- Add unit tests for the helper: 8, 16 and 20 columns, the minimums held, reading order kept, nothing overlapping, a
  queue (min 8) at 8 columns spanning the full width.

## 3. Arrange auto-scroll (point 5)
In `runtime/builder-controls.ts`, while dragging or resizing a piece (and while drawing a new place), scroll the app
when the pointer is within 64 px of the top or bottom edge of the frame's viewport. Speed grows the closer it gets
(up to about 18 px per frame), uses one `requestAnimationFrame` loop that stops when the drag ends, and keeps the
dragged piece under the pointer (account for the scroll in the drop position).

## 4. Scroll indicators inside apps (point 8, app side)
Inside sealed apps, hide visible scrollbars on scrollable pieces (tables, lists, queues) and show a soft fade at
the scrollable edge instead, matching the builder.

## Done means
A final message listing 1–4 (and each sub-point) as done or not done, with the reason. Never substitute silently. No
commit. Don't change light-kit colours or any piece's behaviour beyond what's listed.
