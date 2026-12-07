import { describe, expect, it } from 'vitest';
import {
  CELL,
  PIECE_DEFAULTS,
  applyContentHeights,
  autoPlace,
  columnsForWidth,
  makeSection,
  minimumSize,
  reflow,
  validate,
  type Layout,
  type PieceIn,
  type PieceKind,
  type Placed,
} from '../shared/layout/index.js';
import type { ReflowPiece, ReflowPieceKind } from '../shared/layout/reflow.js';

const piece = (id: string, kind: PieceKind = 'number', size: PieceIn['size'] = 'small', extra?: Partial<PieceIn>): PieceIn => ({
  id,
  kind,
  size,
  ...extra,
});

const reflowPiece = (
  id: string,
  kind: ReflowPieceKind,
  size: PieceIn['size'] = 'small',
  extra?: Partial<ReflowPiece>,
): ReflowPiece => ({
  id,
  kind,
  size,
  ...extra,
});

const box = (id: string, x: number, y: number, w: number, h: number, pinned = false): Placed => ({ id, x, y, w, h, pinned });

const STRETCHY_KINDS = new Set<string>(['table', 'list', 'queue', 'timeline', 'chart', 'form', 'stats', 'checklist']);

function freeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}

function assertNoOverlaps(layout: Layout, cols: number): void {
  const maxW = cols * CELL;
  const placed = Object.values(layout.placed);
  for (const p of placed) {
    expect(p.x).toBeGreaterThanOrEqual(0);
    expect(p.y).toBeGreaterThanOrEqual(0);
    expect(p.w).toBeGreaterThan(0);
    expect(p.h).toBeGreaterThan(0);
    expect(p.x + p.w).toBeLessThanOrEqual(maxW);
  }
  for (let i = 0; i < placed.length; i++) {
    for (let j = i + 1; j < placed.length; j++) {
      const a = placed[i], b = placed[j];
      const overlaps = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      expect(overlaps, `${a.id} overlaps ${b.id}`).toBe(false);
    }
  }
}

/** Reading order for skyline packing: a piece never starts above an earlier piece in the same columns. */
function assertReadingOrder(layout: Layout): void {
  for (let i = 0; i < layout.order.length; i++) {
    for (let j = i + 1; j < layout.order.length; j++) {
      const a = layout.placed[layout.order[i]];
      const b = layout.placed[layout.order[j]];
      const sharesCols = a.x < b.x + b.w && b.x < a.x + a.w;
      if (sharesCols) {
        expect(b.y, `${b.id} (${b.x},${b.y}) starts above earlier ${a.id} (${a.x},${a.y}) in shared columns`).toBeGreaterThanOrEqual(a.y);
      }
    }
  }
}

/** Checks that no stretchy piece has an empty cell immediately to its right (for its whole height) up to the next piece or right edge. */
function assertNoStretchyRightGaps(layout: Layout, pieces: readonly ReflowPiece[], cols: number): void {
  const maxW = cols * CELL;
  const all = Object.values(layout.placed);
  for (const p of pieces) {
    const kind = p.specKind ?? p.kind;
    if (!STRETCHY_KINDS.has(kind)) continue;
    const placed = layout.placed[p.id];
    const right = placed.x + placed.w;
    if (right === maxW) continue;
    const abutted = all.some((other) => other.id !== placed.id
      && other.x === right
      && other.y < placed.y + placed.h
      && placed.y < other.y + other.h);
    expect(abutted, `stretchy piece ${p.id} (${kind}) has empty space to its right at x=${right} (cols=${cols})`).toBe(true);
  }
}

describe('columnsForWidth', () => {
  it('picks 8, 12, 16 or 20 columns using the Phase 3b thresholds', () => {
    expect(columnsForWidth(640)).toBe(8);
    expect(columnsForWidth(700)).toBe(8);
    expect(columnsForWidth(759)).toBe(8);
    expect(columnsForWidth(760)).toBe(12);
    expect(columnsForWidth(1280)).toBe(12);
    expect(columnsForWidth(1440)).toBe(12);
    expect(columnsForWidth(1679)).toBe(12);
    expect(columnsForWidth(1680)).toBe(16);
    expect(columnsForWidth(1700)).toBe(16);
    expect(columnsForWidth(2239)).toBe(16);
    expect(columnsForWidth(2240)).toBe(20);
    expect(columnsForWidth(2300)).toBe(20);
  });
});

describe('reflow', () => {
  it('returns the exact saved layout as a detached clone at 12 columns', () => {
    const pieces = [piece('n1', 'number', 'small'), piece('chart', 'chart', 'large'), piece('tbl', 'table', 'full')];
    const saved = autoPlace(pieces);
    saved.placed.n1.pinned = true;
    const out = reflow(freeze(saved), freeze(pieces), 12);
    expect(out).toEqual(saved);
    expect(out).not.toBe(saved);
    expect(out.placed.n1).not.toBe(saved.placed.n1);
  });

  it('reflows the DME go-live tracker shape cleanly at 16 and 20 columns', () => {
    // DME go-live tracker shape: stats 12 wide, schedule 8 + blockers 4, form 12.
    const pieces: ReflowPiece[] = [
      reflowPiece('stats', 'stats', 'full'),
      reflowPiece('schedule', 'table', 'large'),
      reflowPiece('blockers', 'list', 'small'),
      reflowPiece('form', 'form', 'full'),
    ];
    // SpecApp passes engineKind + specKind; verify both direct 'stats' kind and engineKind+specKind form.
    const specAppPieces: ReflowPiece[] = [
      reflowPiece('stats', 'number', 'full', { specKind: 'stats' }),
      reflowPiece('schedule', 'table', 'large', { specKind: 'table' }),
      reflowPiece('blockers', 'list', 'small', { specKind: 'list' }),
      reflowPiece('form', 'form', 'full', { specKind: 'form' }),
    ];
    const canonical: Layout = freeze({
      order: ['stats', 'schedule', 'blockers', 'form'],
      placed: {
        stats: box('stats', 0, 0, 48, 4),
        schedule: box('schedule', 0, 4, 32, 12),
        blockers: box('blockers', 32, 4, 16, 8),
        form: box('form', 0, 16, 48, 8),
      },
    });

    for (const inputPieces of [pieces, specAppPieces]) {
      for (const cols of [16, 20] as const) {
        const out = reflow(canonical, freeze(inputPieces), cols);
        assertNoOverlaps(out, cols);
        assertReadingOrder(out);
        assertNoStretchyRightGaps(out, inputPieces, cols);
        expect(validate(out, cols * CELL)).toEqual([]);

        for (const p of inputPieces) {
          const enginePiece = out.pieces![p.id];
          const min = minimumSize(enginePiece);
          expect(out.placed[p.id].w).toBeGreaterThanOrEqual(Math.min(min.w, cols * CELL));
          expect(out.placed[p.id].w).toBeLessThanOrEqual(cols * CELL);
          // Every piece keeps its canonical (content) height; never stretched to fill row height.
          expect(out.placed[p.id].h).toBe(canonical.placed[p.id].h);
        }
        // In particular, the stats strip's height equals its canonical (content) height.
        expect(out.placed.stats.h).toBe(canonical.placed.stats.h);
      }
    }

    // At 16 columns (64u): stats(0..48, y=0..4) + blockers(48..64, y=0..8),
    // schedule widens 32 -> 48 beside blockers, form widens 48 -> 64 across full width.
    const at16 = reflow(canonical, pieces, 16);
    expect(at16.placed.stats).toMatchObject({ x: 0, y: 0, w: 48, h: 4 });
    expect(at16.placed.blockers).toMatchObject({ x: 48, y: 0, w: 16, h: 8 });
    expect(at16.placed.schedule).toMatchObject({ x: 0, y: 4, w: 48, h: 12 });
    expect(at16.placed.form).toMatchObject({ x: 0, y: 16, w: 64, h: 8 });

    // At 20 columns (80u): stats(0..48, y=0..4) + schedule(48..80, y=0..12),
    // blockers sits under stats and widens 16 -> 48 to meet schedule, form widens 48 -> 80 at y=12.
    const at20 = reflow(canonical, pieces, 20);
    expect(at20.placed.stats).toMatchObject({ x: 0, y: 0, w: 48, h: 4 });
    expect(at20.placed.schedule).toMatchObject({ x: 48, y: 0, w: 32, h: 12 });
    expect(at20.placed.blockers).toMatchObject({ x: 0, y: 4, w: 48, h: 8 });
    expect(at20.placed.form).toMatchObject({ x: 0, y: 12, w: 80, h: 8 });
  });

  it('widens only stretchy kinds to close right-hand gaps and preserves gaps after fixed-content kinds', () => {
    const stretchyKinds: ReflowPieceKind[] = ['table', 'list', 'queue', 'timeline', 'chart', 'form', 'stats', 'checklist'];
    for (const kind of stretchyKinds) {
      const p = reflowPiece('p', kind, 'large');
      const canonical: Layout = {
        order: ['p'],
        placed: { p: box('p', 0, 0, 32, 10) },
      };
      const out = reflow(canonical, [p], 16);
      expect(out.placed.p.w, `${kind} should widen to close right gap`).toBe(64);
    }

    const fixedSpecs: ReflowPiece[] = [
      reflowPiece('p', 'number', 'medium'),
      reflowPiece('p', 'result', 'medium'),
      reflowPiece('p', 'progress', 'medium'),
      reflowPiece('p', 'button', 'medium'),
      reflowPiece('p', 'text', 'medium'),
      reflowPiece('p', 'custom', 'medium'),
      reflowPiece('p', 'inputs', 'medium'),
      reflowPiece('p', 'form', 'medium', { specKind: 'inputs' }),
    ];
    for (const p of fixedSpecs) {
      const canonical: Layout = {
        order: ['p'],
        placed: { p: box('p', 0, 0, 24, 8) },
      };
      const out = reflow(canonical, [p], 16);
      expect(out.placed.p.w, `${p.specKind ?? p.kind} should keep its fixed width`).toBe(24);
    }

    // A row ending with a fixed piece keeps its gap, even if a stretchy piece sits to its left.
    const rowPieces = [
      reflowPiece('tbl', 'table', 'large'),
      reflowPiece('kpi', 'number', 'small'),
    ];
    const rowCanonical: Layout = {
      order: ['tbl', 'kpi'],
      placed: {
        tbl: box('tbl', 0, 0, 32, 12),
        kpi: box('kpi', 32, 0, 12, 4),
      },
    };
    const rowAt16 = reflow(rowCanonical, rowPieces, 16);
    expect(rowAt16.placed.tbl).toMatchObject({ x: 0, y: 0, w: 32, h: 12 });
    expect(rowAt16.placed.kpi).toMatchObject({ x: 32, y: 0, w: 12, h: 4 });
  });

  it('reflows a realistic dashboard with skyline packing and gap closing at 8, 16 and 20 columns', () => {
    const pieces = [
      piece('n1', 'number', 'small'),    // 12u (3 cols), fixed
      piece('n2', 'number', 'small'),    // 12u (3 cols), fixed
      piece('n3', 'number', 'small'),    // stretched to 24u (6 cols) on canonical 12-col row 0, fixed
      piece('chart', 'chart', 'large'),  // 32u (8 cols), stretchy
      piece('list', 'list', 'small'),    // 16u (4 cols), stretchy
      piece('tbl', 'table', 'full'),     // 48u (12 cols), stretchy
    ];
    const canonical = freeze(autoPlace(pieces));

    for (const cols of [8, 16, 20] as const) {
      const out = reflow(canonical, pieces, cols);
      expect(out.order).toEqual(canonical.order);
      assertNoOverlaps(out, cols);
      assertReadingOrder(out);
      assertNoStretchyRightGaps(out, pieces, cols);
      expect(validate(out, cols * CELL)).toEqual([]);
      for (const p of pieces) {
        const min = minimumSize(p);
        expect(out.placed[p.id].w).toBeGreaterThanOrEqual(Math.min(min.w, cols * CELL));
        expect(out.placed[p.id].w).toBeLessThanOrEqual(cols * CELL);
        expect(out.placed[p.id].h).toBe(canonical.placed[p.id].h);
      }
    }

    // At 8 columns (32u): fixed numbers keep their widths; stretchy list and tbl fill full width.
    const at8 = reflow(canonical, pieces, 8);
    expect(at8.placed.n1).toMatchObject({ x: 0, y: 0, w: 12 });
    expect(at8.placed.n2).toMatchObject({ x: 12, y: 0, w: 12 });
    expect(at8.placed.n3).toMatchObject({ x: 0, y: 4, w: 24 });
    expect(at8.placed.chart).toMatchObject({ x: 0, y: 8, w: 32 });
    expect(at8.placed.list).toMatchObject({ x: 0, y: 18, w: 32 });
    expect(at8.placed.tbl).toMatchObject({ x: 0, y: 26, w: 32 });

    // At 16 columns (64u): skyline puts list(16u) in cols 12..15 at y=0, chart widens 32 -> 48 beside it, tbl widens 48 -> 64.
    const at16 = reflow(canonical, pieces, 16);
    expect(at16.placed.n1).toMatchObject({ x: 0, y: 0, w: 12 });
    expect(at16.placed.n2).toMatchObject({ x: 12, y: 0, w: 12 });
    expect(at16.placed.n3).toMatchObject({ x: 24, y: 0, w: 24 });
    expect(at16.placed.list).toMatchObject({ x: 48, y: 0, w: 16 });
    expect(at16.placed.chart).toMatchObject({ x: 0, y: 4, w: 48 });
    expect(at16.placed.tbl).toMatchObject({ x: 0, y: 14, w: 64 });

    // At 20 columns (80u): chart fits at (48,0), list fills under n1 at (0,4), tbl sits at (16,10) and widens to 64.
    const at20 = reflow(canonical, pieces, 20);
    expect(at20.placed.n1).toMatchObject({ x: 0, y: 0, w: 12 });
    expect(at20.placed.chart).toMatchObject({ x: 48, y: 0, w: 32 });
    expect(at20.placed.list).toMatchObject({ x: 0, y: 4, w: 16 });
    expect(at20.placed.tbl).toMatchObject({ x: 16, y: 10, w: 64 });
  });

  it('spans a queue (min 8) across the full 8-column width and clamps pieces whose min exceeds cols', () => {
    const pieces = [
      piece('stats', 'number', 'full'),
      piece('q_small', 'queue', 'small'),  // canonical 32u, min 32u (8 cols)
      piece('q_full', 'queue', 'full'),    // canonical 48u, min 32u (8 cols)
      piece('wide_custom', 'custom', 'large', { minW: 40 }), // min 10 cols > 8 cols
    ];
    const canonical: Layout = {
      order: ['stats', 'q_small', 'q_full', 'wide_custom'],
      placed: {
        stats: box('stats', 0, 0, 48, 4),
        q_small: box('q_small', 0, 4, 32, 20),
        q_full: box('q_full', 0, 24, 48, 20),
        wide_custom: box('wide_custom', 0, 44, 40, 8),
      },
    };

    const at8 = reflow(freeze(canonical), pieces, 8);
    expect(PIECE_DEFAULTS.queue.min[0]).toBe(8);
    expect(at8.placed.q_small).toMatchObject({ x: 0, w: 32 });
    expect(at8.placed.q_full).toMatchObject({ x: 0, w: 32 });
    expect(at8.placed.wide_custom).toMatchObject({ x: 0, w: 32 });
    assertNoOverlaps(at8, 8);
    assertReadingOrder(at8);

    // At 16 columns, stretchy queues widen into empty right space while fixed wide_custom keeps its 40u width.
    const at16 = reflow(canonical, pieces, 16);
    expect(at16.placed.q_small.w).toBe(64);
    expect(at16.placed.q_full.w).toBe(64);
    expect(at16.placed.wide_custom.w).toBe(40);
    assertNoOverlaps(at16, 16);
    assertReadingOrder(at16);
  });

  it('holds kind minimums from defaults.ts even if canonical geometry was narrower', () => {
    const pieces = [
      piece('c', 'chart', 'small'),   // min 4 cols (16u)
      piece('t', 'table', 'small'),   // min 4 cols (16u)
      piece('n', 'number', 'small'),  // min 2 cols (8u)
      piece('f', 'form', 'small'),    // min 3 cols (12u)
    ];
    const narrowCanonical: Layout = {
      order: ['c', 't', 'n', 'f'],
      placed: {
        c: box('c', 0, 0, 8, 10),
        t: box('t', 8, 0, 8, 12),
        n: box('n', 16, 0, 4, 4),
        f: box('f', 20, 0, 4, 8),
      },
    };
    for (const cols of [8, 16, 20] as const) {
      const out = reflow(narrowCanonical, pieces, cols);
      expect(out.placed.c.w).toBeGreaterThanOrEqual(16);
      expect(out.placed.t.w).toBeGreaterThanOrEqual(16);
      expect(out.placed.n.w).toBeGreaterThanOrEqual(8);
      expect(out.placed.f.w).toBeGreaterThanOrEqual(12);
      assertNoOverlaps(out, cols);
      assertReadingOrder(out);
    }
  });

  it('orders reflowed pieces by canonical top then left, even when layout.order differs', () => {
    const pieces = [
      piece('bottom_right', 'number', 'medium'),
      piece('top_right', 'number', 'medium'),
      piece('top_left', 'number', 'medium'),
      piece('bottom_left', 'number', 'medium'),
    ];
    const canonical: Layout = {
      order: ['bottom_right', 'top_right', 'top_left', 'bottom_left'],
      placed: {
        bottom_right: box('bottom_right', 16, 8, 16, 4),
        top_right: box('top_right', 16, 0, 16, 4),
        top_left: box('top_left', 0, 0, 16, 4),
        bottom_left: box('bottom_left', 0, 8, 16, 4),
      },
    };
    const at8 = reflow(canonical, pieces, 8);
    expect(at8.order).toEqual(['top_left', 'top_right', 'bottom_left', 'bottom_right']);
    assertReadingOrder(at8);
    assertNoOverlaps(at8, 8);

    const at16 = reflow(canonical, pieces, 16);
    expect(at16.order).toEqual(['top_left', 'top_right', 'bottom_left', 'bottom_right']);
    expect(at16.placed.top_left.x).toBe(0);
    expect(at16.placed.top_right.x).toBe(16);
    expect(at16.placed.bottom_left.x).toBe(32);
    expect(at16.placed.bottom_right.x).toBe(48);
    assertReadingOrder(at16);
    assertNoOverlaps(at16, 16);
  });

  it('keeps section pieces grouped together without non-members intruding at 8, 16 and 20 columns', () => {
    const pieces = [
      piece('s1', 'chart', 'medium'),   // 24u
      piece('s2', 'chart', 'medium'),   // 24u
      piece('s3', 'number', 'small'),   // 12u
      piece('solo', 'number', 'small'), // 12u
      piece('tbl', 'table', 'full'),    // 48u
    ];
    const base: Layout = {
      order: ['s1', 's2', 's3', 'solo', 'tbl'],
      pieces: Object.fromEntries(pieces.map((p) => [p.id, p])),
      placed: {
        s1: box('s1', 0, 0, 24, 10, true),
        s2: box('s2', 24, 0, 24, 10, true),
        s3: box('s3', 0, 10, 12, 4, true),
        solo: box('solo', 0, 14, 12, 4, false),
        tbl: box('tbl', 0, 18, 48, 12, false),
      },
    };
    const made = makeSection(base, ['s1', 's2', 's3'], 'Charts');
    expect(made.ok).toBe(true);
    if (!made.ok) return;

    for (const cols of [8, 16, 20] as const) {
      const out = reflow(freeze(made.layout), pieces, cols);
      assertNoOverlaps(out, cols);
      expect(out.sections).toHaveLength(1);
      const sec = out.sections![0];
      expect(sec.title).toBe('Charts');
      expect(sec.pieceIds).toEqual(['s1', 's2', 's3']);

      // Every section member sits inside the section's updated bounding rectangle
      for (const id of sec.pieceIds) {
        const p = out.placed[id];
        expect(p.x).toBeGreaterThanOrEqual(sec.x);
        expect(p.y).toBeGreaterThanOrEqual(sec.y);
        expect(p.x + p.w).toBeLessThanOrEqual(sec.x + sec.w);
        expect(p.y + p.h).toBeLessThanOrEqual(sec.y + sec.h);
      }

      // No non-member piece overlaps the section's bounding rectangle
      for (const id of ['solo', 'tbl']) {
        const other = out.placed[id];
        const intrudes = other.x < sec.x + sec.w && sec.x < other.x + other.w
          && other.y < sec.y + sec.h && sec.y < other.y + other.h;
        expect(intrudes, `${id} intruded into section at ${cols} cols`).toBe(false);
      }
    }

    // At 8 cols (32u), s1 and s2 stack vertically inside the section and widen to fill its 32u width
    const at8 = reflow(made.layout, pieces, 8);
    expect(at8.placed.s1.w).toBe(32);
    expect(at8.placed.s2.w).toBe(32);
    expect(at8.placed.s2.y).toBeGreaterThanOrEqual(at8.placed.s1.y + at8.placed.s1.h);
    expect(at8.placed.s3.y).toBeGreaterThanOrEqual(at8.placed.s2.y + at8.placed.s2.h);

    // At 16 cols (64u), the 48u section leaves 16u beside it where solo(12u) fits cleanly outside the section frame
    const at16 = reflow(made.layout, pieces, 16);
    expect(at16.sections![0].w).toBe(48);
    expect(at16.placed.solo.x).toBe(48);
    expect(at16.placed.solo.y).toBe(0);
    expect(at16.placed.tbl.w).toBe(64);
  });

  it('supports content-height growth at 16 and 20 columns without clipping at 48u', () => {
    const pieces = [
      piece('a', 'chart', 'medium'), // 24u
      piece('b', 'chart', 'medium'), // 24u
      piece('c', 'chart', 'small'),  // 16u -> sits at x=48 on 16-col grid
      piece('d', 'table', 'full'),   // 48u -> row 1 left
      piece('e', 'list', 'small'),   // 16u -> row 1 right, directly under c (x=48..64)
    ];
    const canonical: Layout = {
      order: ['a', 'b', 'c', 'd', 'e'],
      pieces: Object.fromEntries(pieces.map((p) => [p.id, p])),
      placed: {
        a: box('a', 0, 0, 24, 10, true),
        b: box('b', 24, 0, 24, 10, true),
        c: box('c', 0, 10, 16, 10, true),
        d: box('d', 0, 20, 48, 12, true),
        e: box('e', 0, 32, 16, 8, true),
      },
    };
    const at16 = reflow(canonical, pieces, 16);
    expect(at16.placed.c).toMatchObject({ x: 48, y: 0, w: 16 });
    expect(at16.placed.d).toMatchObject({ x: 0, y: 10, w: 48 });
    expect(at16.placed.e).toMatchObject({ x: 48, y: 10, w: 16 });

    // Growing piece c (which sits past x=48!) works when maxW = 16 * 4 = 64 and pushes e down
    const grown = applyContentHeights(at16, { c: 16 }, 16 * CELL);
    expect(grown.conflicts).toEqual([]);
    expect(grown.layout.placed.c.h).toBe(16);
    expect(grown.layout.placed.e.y).toBe(16);
    expect(grown.layout.placed.d.y).toBe(10);
    assertNoOverlaps(grown.layout, 16);
  });

  it('handles empty layouts cleanly', () => {
    const empty: Layout = { order: [], placed: {} };
    expect(reflow(empty, [], 8)).toEqual({ order: [], placed: {} });
    expect(reflow(empty, [], 16)).toEqual({ order: [], placed: {} });
    expect(reflow(empty, [], 20)).toEqual({ order: [], placed: {} });
  });
});
