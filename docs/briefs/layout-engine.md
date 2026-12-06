# Brief: the layout engine (Amphion, step 3) — written by Claude, the architect

Build ONLY what this brief says. Every rule here is a locked product decision (source: docs/DECISIONS.md "Item 11, layout engine" and "ADOPTED 2026-12-06: every app on a dot grid"). If something is ambiguous, choose the simplest behaviour that satisfies the rules and list the ambiguity in your final message — do not invent features.

## What it is
Pure TypeScript functions (no DOM, no React) in `shared/layout/` with Vitest tests in `tests/layout.test.ts`. The model (Gemini) never writes coordinates: it outputs pieces in READING ORDER with a SIZE CLASS. This engine turns that into positions, and applies people's manual moves.

## Units
- The grid has 12 columns of SQUARE cells. A cell may be split evenly into 4 (2×2), at most twice, so the finest unit is **u = 1/4 of a cell** on both axes (12 cells = 48u wide).
- Every position and size is stored in finest units: `{ x, y, w, h }` integers, x ∈ [0, 48), w ≥ 1, x + w ≤ 48, y ≥ 0.
- "Main dots" are whole cells (multiples of 4u). Auto-placement uses whole cells. Fine units are used only for "Fit here" and explicit fine placement.

## Data
```ts
type PieceKind = 'table' | 'list' | 'detail' | 'number' | 'chart' | 'form' | 'result' | 'search' | 'checklist' | 'text' | 'timeline' | 'cardlist' | 'queue' | 'progress' | 'custom';
type SizeClass = 'small' | 'medium' | 'large' | 'full';
interface PieceIn { id: string; kind: PieceKind; size: SizeClass; minW?: number; minH?: number /* finest units, from the piece */ }
interface Placed { id: string; x: number; y: number; w: number; h: number; pinned: boolean /* placed by hand */ }
interface Layout { order: string[] /* reading order */; placed: Record<string, Placed> }
```

## Defaults per kind (cells; multiply by 4 for units). Starting values — keep them in ONE exported table.
| kind | small | medium | large | full | min (w×h) |
|---|---|---|---|---|---|
| number | 3×2 | 4×2 | 6×2 | 12×2 | 2×2 |
| chart | 4×3 | 6×3 | 8×4 | 12×4 | 4×3 |
| table, list, timeline, cardlist | 4×4 | 6×5 | 8×6 | 12×6 | 4×3 |
| queue | 8×6 | 12×7 | 12×8 | 12×8 | 8×6 |
| form, detail, checklist, result, search, text, progress, custom | 4×3 | 6×4 | 8×5 | 12×5 | 3×2 |
Heights are MINIMUMS (content may grow at render time; the renderer reports real heights back via `applyContentHeights`).

## Functions (all pure, return new objects, never mutate inputs)
1. `autoPlace(pieces: PieceIn[], existing?: Layout): Layout` — places in reading order, left→right, top→bottom, like text. A piece that doesn't fit the current row's remaining width starts a new row. When a row ends with a gap, STRETCH the row's last piece to close it if its kind is stretchable (everything except `number`... numbers may stretch too but only up to `full` width; `queue` and `table` stretch freely). Pinned (hand-placed) pieces in `existing` keep their exact position; auto pieces flow around them using an occupancy map (never overlap).
2. `move(layout, id, to: {x,y}, opts?: { fine?: boolean }): Result` — **no push**: if the target area overlaps another piece, REJECT with `{ ok:false, reason:'occupied', blockers:[ids] }` and a plain message ("That spot is taken by Customer health."). If exactly one blocker of the same size: include `swapOffer: id`. Snap to main dots unless `fine`. Moved piece becomes `pinned: true`. Out of bounds → reject 'outside'.
3. `resize(layout, id, size: {w,h}, opts?)` — same no-push rule; never below min size (reject 'too_small' with the minimum in the message).
4. `swap(layout, a, b)` — exchange positions when both fit (else reject).
5. `placeRelative(layout, id, rel: { beside?: id; below?: id; above?: id; side?: 'left'|'right' })` — for chat requests ("put X beside Y"); finds the nearest valid spot; refuses with a reason if impossible (no push).
6. `insertAtTop(layout, piece: PieceIn)` — auto-placed pieces shift DOWN to make room; pinned pieces stay (auto pieces flow around them). Returns `{ layout, undo: Layout }` (undo = previous layout).
7. `findFit(layout, piece: {w,h}, near: {x,y}): {x,y} | null` — "Fit here": the nearest position for a piece AT ITS CURRENT SIZE that only fits using fine units (when no whole-cell position fits nearby). Search radius: the gap under `near` only. Never shrinks the piece, never moves others.
8. `applyContentHeights(layout, heights: Record<id, number /*finest units, rounded UP*/>)` — grows pieces whose content is taller than their stored height; pieces BELOW in the same columns that are auto-placed shift down by the growth; pinned pieces never move — if growth would overlap a pinned piece, report `conflicts` (the renderer then lets that piece scroll inside instead). Saved heights stay minimums.
9. `readingOrderForPhone(layout): string[]` — phones stack pieces in `layout.order`.
10. `tidyPreview(layout): Layout` — re-runs autoPlace for AUTO pieces only (pinned untouched); the caller shows it as a preview with one-step undo. Never applied silently.
11. `validate(layout): Issue[]` — no overlaps, inside bounds, ≥ min sizes, every id in `order` placed and vice versa.

## Tests (Vitest), at least
- autoPlace of a realistic dashboard (3 numbers, 1 chart, 1 table, 1 checklist) → exact expected coordinates; the last piece of a short row stretches.
- pinned pieces never move under autoPlace, insertAtTop, applyContentHeights, tidyPreview.
- move into an occupied area is rejected with blockers; same-size single blocker gets swapOffer.
- resize below min rejected; fine placement only when `fine`.
- findFit finds a fine-unit position in a gap too small for whole cells; returns null when nothing fits; never moves others.
- applyContentHeights shifts auto pieces below and reports a conflict with a pinned piece.
- validate catches overlaps and out-of-bounds; property-style test: 200 random sequences of autoPlace/move/resize never produce overlaps.

## Rules for you
- Work ONLY in this worktree (`/Users/adbhut/repos/amphion-layout`). Do not touch `node_modules` (a symlink). Do not commit.
- No new dependencies. TypeScript strict. Keep it readable — this code is extended live in an interview: plain names, short functions, comments explaining the WHY of each rule.
- Run `node_modules/.bin/vitest run tests/layout.test.ts` and `node_modules/.bin/tsc --noEmit -p tsconfig.json` until green.
- Final message: files created, test count, and every ambiguity you resolved and how.
