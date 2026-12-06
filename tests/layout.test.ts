import { describe, expect, it } from 'vitest';
import {
  PIECE_DEFAULTS, applyContentHeights, autoPlace, findFit, insertAtTop,
  move, placeRelative, readingOrderForPhone, resize, swap, tidyPreview, validate,
  type Layout, type PieceIn, type PieceKind, type Placed, type Result,
} from '../shared/layout/index.js';

const piece = (id: string, kind: PieceKind = 'number', size: PieceIn['size'] = 'small'): PieceIn => ({ id, kind, size });
const box = (id: string, x: number, y: number, w: number, h: number, pinned = false): Placed => ({ id, x, y, w, h, pinned });
const layoutOf = (...pieces: Placed[]): Layout => ({ order: pieces.map(p => p.id), placed: Object.fromEntries(pieces.map(p => [p.id, p])) });
// default heights in finest units, read from the one defaults table (tests check behaviour, not tuning)
const H = (kind: PieceKind, size: PieceIn['size'] = 'small') => Math.ceil(PIECE_DEFAULTS[kind][size][1] * 4);
function success(result: Result): Layout {
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error(result.message);
  return result.layout;
}
function freeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}

describe('autoPlace', () => {
  it('packs a realistic dashboard exactly, stretching the final piece of each short row', () => {
    const pieces = [piece('n1'), piece('n2'), piece('n3'), piece('chart', 'chart'),
      piece('table', 'table'), piece('checklist', 'checklist')];
    const layout = autoPlace(pieces);
    expect(layout.order).toEqual(pieces.map(p => p.id));
    expect(layout.placed).toEqual({
      n1: box('n1', 0, 0, 12, H('number')), n2: box('n2', 12, 0, 12, H('number')), n3: box('n3', 24, 0, 24, H('number')),
      chart: box('chart', 0, H('number'), 16, H('chart')), table: box('table', 16, H('number'), 16, H('table')),
      checklist: box('checklist', 32, H('number'), 16, H('checklist')),
    });
    expect(validate(layout)).toEqual([]);
    expect(autoPlace([piece('chart', 'chart')]).placed.chart.w).toBe(48);
  });

  it('starts a new row when remaining width is insufficient, using the tallest row member', () => {
    const layout = autoPlace([piece('n'), piece('table', 'table'), piece('chart', 'chart', 'large')]);
    const row = Math.max(H('number'), H('table'));
    expect(layout.placed.n).toEqual(box('n', 0, 0, 12, H('number')));
    expect(layout.placed.table).toEqual(box('table', 12, 0, 36, H('table')));
    expect(layout.placed.chart).toEqual(box('chart', 0, row, 48, H('chart', 'large')));
  });

  it('keeps exact fine-unit pinned geometry and flows around it without overlap', () => {
    const pieces = [piece('a'), piece('pin', 'chart'), piece('b'), piece('c', 'table')];
    const existing = layoutOf(box('pin', 13, 1, 18, 13, true));
    const pinned = { ...existing.placed.pin };
    const layout = autoPlace(pieces, freeze(existing));
    expect(layout.placed.pin).toEqual(pinned);
    expect(layout.placed.a).toEqual(box('a', 0, 0, 12, H('number')));
    expect(layout.placed.b).toEqual(box('b', 32, 0, 16, H('number')));
    expect(validate(layout)).toEqual([]);
    for (const p of Object.values(layout.placed).filter(p => !p.pinned)) {
      // widths and columns stay on main dots; heights may use quarter cells
      expect([p.x, p.w].every(n => n % 4 === 0)).toBe(true);
    }
  });

  it('uses all default sizes and minima from the one exported table', () => {
    for (const kind of Object.keys(PIECE_DEFAULTS) as PieceKind[]) {
      for (const size of ['small', 'medium', 'large', 'full'] as const) {
        const input = piece('a', kind, size);
        const layout = autoPlace([input, piece('b', 'queue', 'full')]);
        expect(layout.placed.a.h).toBe(PIECE_DEFAULTS[kind][size][1] * 4);
        expect(layout.placed.a.w).toBe(48);
        expect(validate(layout)).toEqual([]);
      }
    }
  });

  it('rounds declared minimums up for automatic placement and preserves them for resize', () => {
    const layout = autoPlace([{ ...piece('a', 'custom'), minW: 19, minH: 15 }, piece('b')]);
    expect(layout.placed.a).toEqual(box('a', 0, 0, 20, 15));
    expect(resize(layout, 'a', { w: 18, h: 16 }, { fine: true })).toMatchObject({ ok: false, reason: 'too_small' });
    expect(success(resize(layout, 'a', { w: 19, h: 15 }, { fine: true })).placed.a.w).toBe(19);
  });

  it('treats the supplied pieces as authoritative and drops removed existing pieces', () => {
    const existing = layoutOf(box('removed', 0, 0, 48, 12, true));
    expect(autoPlace([piece('new')], existing).order).toEqual(['new']);
    expect(autoPlace([piece('new')], existing).placed.removed).toBeUndefined();
  });

  it('handles empty input and rejects duplicate ids and impossible minimums', () => {
    expect(autoPlace([])).toEqual({ order: [], placed: {} });
    expect(() => autoPlace([piece('a'), piece('a')])).toThrow(/Duplicate/);
    expect(() => autoPlace([{ ...piece('a'), minW: 49 }])).toThrow(/48u/);
  });

  it('jumps past a tall pinned obstacle', () => {
    const layout = autoPlace([piece('pin'), piece('a')], layoutOf(box('pin', 0, 0, 48, 100_001, true)));
    expect(layout.placed.a.y).toBe(100_001); // exactly under the obstacle (quarter-cell heights, no rounding up)
    expect(validate(layout)).toEqual([]);
  });
});

describe('manual moves and resize', () => {
  const base = () => layoutOf(box('Revenue', 0, 0, 12, 8), box('Customer health', 16, 0, 12, 8));

  it('rejects occupied moves with a plain message, blockers, and a same-size swap offer', () => {
    expect(move(base(), 'Revenue', { x: 16, y: 0 })).toEqual({ ok: false, reason: 'occupied',
      blockers: ['Customer health'], swapOffer: 'Customer health', message: 'That spot is taken by Customer health.' });
  });

  it('offers no swap for differently sized or multiple blockers', () => {
    const layout = layoutOf(box('a', 0, 20, 24, 8), box('b', 0, 0, 12, 8), box('c', 12, 0, 12, 8));
    expect(move(layout, 'a', { x: 0, y: 0 })).toEqual({ ok: false, reason: 'occupied',
      blockers: ['b', 'c'], message: 'That spot is taken by b, c.' });
    const one = layoutOf(box('a', 0, 20, 24, 8), box('b', 0, 0, 12, 8));
    expect(move(one, 'a', { x: 0, y: 0 })).not.toHaveProperty('swapOffer');
  });

  it('snaps to nearest main dots unless fine placement is explicit', () => {
    expect(success(move(base(), 'Revenue', { x: 5, y: 13 })).placed.Revenue).toEqual(box('Revenue', 4, 12, 12, 8, true));
    expect(success(move(base(), 'Revenue', { x: 5, y: 13 }, { fine: true })).placed.Revenue).toEqual(box('Revenue', 5, 13, 12, 8, true));
    expect(success(move(base(), 'Revenue', { x: 5.4, y: 13.7 }, { fine: true })).placed.Revenue.y).toBe(14);
  });

  it.each([{ x: -1, y: 0 }, { x: 40, y: 0 }, { x: 0, y: -1 }, { x: NaN, y: 0 }, { x: 0, y: Infinity }])('rejects outside coordinates %j', to => {
    expect(move(base(), 'Revenue', to)).toMatchObject({ ok: false, reason: 'outside' });
  });

  it('allows touching edges and ignores the moving piece itself', () => {
    expect(success(move(base(), 'Revenue', { x: 4, y: 0 })).placed.Revenue.x).toBe(4);
    expect(success(move(base(), 'Revenue', { x: 0, y: 0 })).placed.Revenue.pinned).toBe(true);
  });

  it('rejects below-minimum resize with the minimum in the message, including declared minimums', () => {
    const layout = autoPlace([{ ...piece('a', 'chart'), minW: 21, minH: 15 }]);
    expect(resize(layout, 'a', { w: 20, h: 15 }, { fine: true })).toEqual({ ok: false, reason: 'too_small',
      message: 'The minimum size is 21u wide by 15u tall.' });
    expect(resize(autoPlace([piece('a', 'number')]), 'a', { w: 7, h: 8 })).toMatchObject({ ok: false, reason: 'too_small' });
  });

  it('snaps resize sizes, permits explicit fine sizes, and pins successful resize', () => {
    const layout = layoutOf(box('a', 0, 0, 12, 8));
    expect(success(resize(layout, 'a', { w: 13, h: 9 })).placed.a).toEqual(box('a', 0, 0, 12, 8, true));
    expect(success(resize(layout, 'a', { w: 13, h: 9 }, { fine: true })).placed.a).toEqual(box('a', 0, 0, 13, 9, true));
  });

  it('rejects occupied and outside resize without pushing anyone', () => {
    expect(resize(base(), 'Revenue', { w: 20, h: 8 })).toMatchObject({ ok: false, reason: 'occupied', blockers: ['Customer health'] });
    expect(resize(base(), 'Customer health', { w: 36, h: 8 })).toMatchObject({ ok: false, reason: 'outside' });
  });

  it('rejects missing ids', () => {
    expect(move(base(), 'missing', { x: 0, y: 0 })).toMatchObject({ ok: false, reason: 'missing' });
    expect(resize(base(), 'missing', { w: 4, h: 4 })).toMatchObject({ ok: false, reason: 'missing' });
  });
});

describe('swap and relative placement', () => {
  it('exchanges positions, keeps sizes, and pins both', () => {
    const layout = layoutOf(box('a', 0, 0, 12, 8), box('b', 16, 0, 16, 12));
    const next = success(swap(layout, 'a', 'b'));
    expect(next.placed.a).toEqual(box('a', 16, 0, 12, 8, true));
    expect(next.placed.b).toEqual(box('b', 0, 0, 16, 12, true));
  });

  it('rejects a swap if either new area overlaps a third piece or goes outside', () => {
    const layout = layoutOf(box('a', 0, 0, 20, 8), box('b', 24, 0, 8, 8), box('c', 32, 0, 8, 8));
    expect(swap(layout, 'a', 'b')).toMatchObject({ ok: false, reason: 'occupied', blockers: ['c'] });
    expect(swap(layoutOf(box('a', 0, 0, 20, 8), box('b', 40, 0, 8, 8)), 'a', 'b')).toMatchObject({ ok: false, reason: 'outside' });
  });

  it('rejects unequal swapped pieces that would overlap each other', () => {
    const layout = layoutOf(box('a', 0, 0, 16, 8), box('b', 16, 0, 8, 8));
    expect(swap(layout, 'a', 'b')).toMatchObject({ ok: true });
    const vertical = layoutOf(box('a', 0, 0, 8, 16), box('b', 0, 16, 8, 8));
    expect(swap(vertical, 'a', 'b')).toMatchObject({ ok: true });
    const reversed = layoutOf(box('small', 0, 0, 8, 8), box('large', 8, 0, 16, 8));
    expect(swap(reversed, 'small', 'large')).toMatchObject({ ok: false, reason: 'occupied' });
  });

  it('rejects missing and identical swap ids', () => {
    const layout = layoutOf(box('a', 0, 0, 12, 8));
    expect(swap(layout, 'a', 'missing')).toMatchObject({ ok: false, reason: 'missing' });
    expect(swap(layout, 'a', 'a')).toMatchObject({ ok: false, reason: 'invalid' });
  });

  it('finds nearest spots to the right, left, above, and below', () => {
    const layout = layoutOf(box('anchor', 16, 16, 12, 8), box('a', 0, 40, 8, 8));
    expect(success(placeRelative(layout, 'a', { beside: 'anchor' })).placed.a).toEqual(box('a', 28, 16, 8, 8, true));
    expect(success(placeRelative(layout, 'a', { beside: 'anchor', side: 'left' })).placed.a.x).toBe(8);
    expect(success(placeRelative(layout, 'a', { above: 'anchor' })).placed.a.y).toBe(8);
    expect(success(placeRelative(layout, 'a', { below: 'anchor' })).placed.a.y).toBe(24);
  });

  it('searches past a blocker below without moving it', () => {
    const layout = layoutOf(box('anchor', 0, 0, 48, 8), box('block', 0, 8, 48, 8, true), box('a', 0, 32, 8, 8));
    const next = success(placeRelative(layout, 'a', { below: 'anchor' }));
    expect(next.placed.a.y).toBe(16);
    expect(next.placed.block).toEqual(layout.placed.block);
  });

  it('refuses impossible or ambiguous relative requests with reasons', () => {
    const layout = layoutOf(box('anchor', 0, 0, 48, 8), box('a', 0, 16, 8, 8));
    expect(placeRelative(layout, 'a', { beside: 'anchor' })).toMatchObject({ ok: false, reason: 'occupied' });
    expect(placeRelative(layout, 'a', { above: 'anchor' })).toMatchObject({ ok: false, reason: 'occupied' });
    for (const rel of [{}, { beside: 'anchor', below: 'anchor' }, { below: 'a' }, { below: 'anchor', side: 'left' as const }]) {
      expect(placeRelative(layout, 'a', rel)).toMatchObject({ ok: false, reason: 'invalid' });
    }
    expect(placeRelative(layout, 'a', { below: 'missing' })).toMatchObject({ ok: false, reason: 'missing' });
  });
});

describe('insertion, tidy, and phone order', () => {
  it('inserts a row at the top, shifts auto pieces down, and supplies a detached undo', () => {
    const layout = autoPlace([piece('a'), piece('b')]);
    const { layout: next, undo } = insertAtTop(freeze(layout), piece('new'));
    expect(next.order).toEqual(['new', 'a', 'b']);
    expect(next.placed.new).toEqual(box('new', 0, 0, 48, H('number')));
    expect(next.placed.a.y).toBe(H('number'));
    expect(next.placed.b.y).toBe(H('number'));
    expect(undo).toEqual(layout);
    expect(undo).not.toBe(layout);
    expect(undo.placed.a).not.toBe(layout.placed.a);
  });

  it('insertion moves existing autos down even when their saved arrangement contains gaps', () => {
    const layout = layoutOf(box('a', 0, 40, 12, 8), box('b', 12, 40, 12, 8));
    const next = insertAtTop(layout, piece('new')).layout;
    expect(next.placed.a.y).toBe(40 + H('number')); // directly under the new piece
    expect(next.placed.b.y).toBe(40 + H('number'));
    expect(validate(next)).toEqual([]);
  });

  it('preserves pinned pieces on insertion and tidy, even across a JSON round trip', () => {
    const pieces = [piece('a'), piece('pin', 'chart'), piece('b')];
    const layout = autoPlace(pieces, layoutOf(box('pin', 13, 1, 18, 13, true)));
    const saved: Layout = JSON.parse(JSON.stringify(layout));
    for (const next of [insertAtTop(saved, piece('new')).layout, tidyPreview(saved)]) {
      expect(next.placed.pin).toEqual(saved.placed.pin);
      expect(validate(next)).toEqual([]);
    }
    expect(() => insertAtTop(layout, piece('pin'))).toThrow(/Duplicate/);
  });

  it('tidy repacks only auto pieces and leaves its input untouched', () => {
    const layout = autoPlace([piece('a'), piece('b'), piece('pin')]);
    layout.placed.a.y = 80;
    layout.placed.b.y = 100;
    layout.placed.pin = box('pin', 36, 0, 12, 8, true);
    const next = tidyPreview(freeze(layout));
    expect(next.placed.a.y).toBe(0);
    expect(next.placed.b.y).toBe(0);
    expect(next.placed.pin).toEqual(layout.placed.pin);
    expect(layout.placed.a.y).toBe(80);
  });

  it('returns reading order for phones regardless of geometry, as a new array', () => {
    const layout = layoutOf(box('a', 0, 40, 12, 8), box('b', 0, 0, 12, 8));
    expect(readingOrderForPhone(layout)).toEqual(['a', 'b']);
    expect(readingOrderForPhone(layout)).not.toBe(layout.order);
  });
});

describe('findFit', () => {
  const gap = () => layoutOf(box('left', 0, 0, 5, 20), box('right', 14, 0, 34, 20), box('floor', 0, 10, 48, 4));

  it('finds an unchanged-size fine-unit placement inside only the gap under near', () => {
    const layout = freeze(gap());
    expect(findFit(layout, { w: 8, h: 8 }, { x: 6, y: 1 })).toEqual({ x: 6, y: 1 });
    expect(layout.placed.left.x).toBe(0);
  });

  it('returns null when no fit exists, even when a different gap would fit', () => {
    expect(findFit(gap(), { w: 10, h: 8 }, { x: 6, y: 1 })).toBeNull();
    expect(findFit(gap(), { w: 8, h: 11 }, { x: 6, y: 0 })).toBeNull();
    expect(findFit(gap(), { w: 8, h: 8 }, { x: 2, y: 1 })).toBeNull();
    expect(findFit(gap(), { w: 8, h: 8 }, { x: 6, y: 30 })).toBeNull();
  });

  it('suppresses fine offers when a whole-cell position fits in the same gap', () => {
    const layout = layoutOf(box('floor', 0, 12, 48, 4));
    expect(findFit(layout, { w: 8, h: 8 }, { x: 1, y: 1 })).toBeNull();
  });

  it('uses nearest Manhattan distance, then top-to-bottom, left-to-right ties', () => {
    expect(findFit(gap(), { w: 8, h: 8 }, { x: 10, y: 1 })).toEqual({ x: 6, y: 1 });
    expect(findFit(gap(), { w: 8, h: 8 }, { x: 5.5, y: 1 })).toEqual({ x: 5, y: 1 });
  });

  it('rejects invalid sizes and pointer coordinates', () => {
    expect(findFit(gap(), { w: 0, h: 8 }, { x: 6, y: 1 })).toBeNull();
    expect(findFit(gap(), { w: 8, h: 8 }, { x: -1, y: 1 })).toBeNull();
    expect(findFit(gap(), { w: 8, h: 8 }, { x: 48, y: 1 })).toBeNull();
  });
});

describe('applyContentHeights', () => {
  it('rounds growth up in fine units and moves autos below through a chain, preserving gaps', () => {
    const layout = layoutOf(box('a', 0, 0, 12, 8), box('b', 0, 12, 16, 8),
      box('c', 12, 24, 16, 8), box('independent', 32, 0, 16, 8));
    const result = applyContentHeights(freeze(layout), { a: 10.2 });
    expect(result.layout.placed.a.h).toBe(11);
    expect(result.layout.placed.b.y).toBe(15);
    expect(result.layout.placed.c.y).toBe(27);
    expect(result.layout.placed.independent).toEqual(layout.placed.independent);
    expect(result.savedLayout).toEqual(layout);
    expect(result.savedLayout.placed.a.h).toBe(8);
    expect(result.conflicts).toEqual([]);
    expect(validate(result.layout)).toEqual([]);
  });

  it('accumulates multiple growth reports without double-shifting dependents', () => {
    const layout = layoutOf(box('a', 0, 0, 12, 8), box('b', 0, 8, 12, 8), box('c', 0, 16, 12, 8));
    const result = applyContentHeights(layout, { a: 12, b: 14 });
    expect(result.layout.placed.b).toEqual(box('b', 0, 12, 12, 14));
    expect(result.layout.placed.c.y).toBe(26);
    expect(validate(result.layout)).toEqual([]);
  });

  it('never moves pinned pieces; rolls back blocked growth and reports the pinned blocker', () => {
    const layout = layoutOf(box('a', 0, 0, 12, 8), box('pin', 0, 12, 12, 8, true), box('other', 20, 0, 12, 8));
    const result = applyContentHeights(layout, { a: 16, other: 12 });
    expect(result.layout.placed.a).toEqual(layout.placed.a);
    expect(result.layout.placed.pin).toEqual(layout.placed.pin);
    expect(result.layout.placed.other.h).toBe(12);
    expect(result.conflicts).toEqual([{ id: 'a', blockers: ['pin'], message: 'a cannot grow because pin is pinned.' }]);
    expect(validate(result.layout)).toEqual([]);
  });

  it('reports downstream pinned conflicts and rolls back the full shift chain', () => {
    const layout = layoutOf(box('a', 0, 0, 12, 8), box('b', 0, 8, 12, 8), box('pin', 0, 20, 12, 8, true));
    const result = applyContentHeights(layout, { a: 16 });
    expect(result.layout).toEqual(layout);
    expect(result.conflicts[0]).toMatchObject({ id: 'a', blockers: ['pin'] });
  });

  it('allows a pinned source to grow without moving it, and ignores smaller or invalid reports', () => {
    const layout = layoutOf(box('pin', 1, 1, 12, 8, true), box('b', 1, 9, 12, 8));
    const result = applyContentHeights(layout, { pin: 11 });
    expect(result.layout.placed.pin).toEqual(box('pin', 1, 1, 12, 11, true));
    expect(result.layout.placed.b.y).toBe(12);
    expect(applyContentHeights(layout, { pin: 2, b: Infinity, unknown: 200 }).layout).toEqual(layout);
  });

  it('reports only the blocking pinned piece when the growing source is also pinned', () => {
    const layout = layoutOf(box('source', 0, 0, 12, 8, true), box('block', 0, 12, 12, 8, true));
    const result = applyContentHeights(layout, { source: 16 });
    expect(result.layout).toEqual(layout);
    expect(result.conflicts[0]).toMatchObject({ id: 'source', blockers: ['block'] });
  });
});

describe('validate and purity', () => {
  it('catches overlaps, fractional/outside geometry, and missing placements/order entries', () => {
    const layout = layoutOf(box('a', 0, 0, 12, 8), box('b', 8, 0, 12, 8), box('outside', 44, -1, 8, 8), box('fraction', 0.5, 40, 4, 4));
    layout.order = ['a', 'a', 'b', 'outside', 'missing'];
    const reasons = validate(layout).map(issue => issue.reason);
    expect(reasons).toContain('overlap');
    expect(reasons.filter(reason => reason === 'outside')).toHaveLength(2);
    expect(reasons).toContain('duplicate');
    expect(reasons.filter(reason => reason === 'missing')).toHaveLength(2);
  });

  it('catches kind and declared minimum violations after serialization, and mismatched placement ids', () => {
    const layout: Layout = JSON.parse(JSON.stringify(autoPlace([{ ...piece('a', 'queue'), minH: 29 }])));
    layout.placed.a.w = 28;
    layout.placed.a.h = 28;
    layout.placed.a.id = 'wrong';
    expect(validate(layout).map(issue => issue.reason)).toEqual(['id_mismatch', 'too_small']);
  });

  it('returns detached objects without mutating frozen inputs for every public operation', () => {
    const pieces = freeze([piece('a'), piece('b'), piece('c')]);
    const layout = freeze(autoPlace(pieces));
    const before = JSON.stringify(layout);
    const outputs = [autoPlace(pieces, layout), success(move(layout, 'a', { x: 0, y: 20 })),
      success(resize(layout, 'a', { w: 8, h: 8 })), success(swap(layout, 'a', 'b')),
      success(placeRelative(layout, 'a', { below: 'b' })), insertAtTop(layout, piece('new')).layout,
      applyContentHeights(layout, { a: 12 }).layout, tidyPreview(layout)];
    for (const next of outputs) {
      expect(next).not.toBe(layout);
      expect(next.order).not.toBe(layout.order);
      expect(next.placed.b).not.toBe(layout.placed.b);
      if (next.pieces?.b) expect(next.pieces.b).not.toBe(layout.pieces?.b);
      expect(validate(next)).toEqual([]);
    }
    expect(JSON.stringify(layout)).toBe(before);
    expect(validate(layout)).toEqual([]);
  });

  it('supports arbitrary string ids without treating inherited object keys as pieces', () => {
    const layout = autoPlace([piece('__proto__'), piece('constructor'), piece('toString')]);
    expect(validate(layout)).toEqual([]);
    const saved: Layout = JSON.parse(JSON.stringify(layout));
    expect(success(move(saved, '__proto__', { x: 0, y: 20 })).placed.__proto__.y).toBe(20);
    expect(validate(tidyPreview(saved))).toEqual([]);
    const empty = layoutOf();
    expect(move(empty, 'toString', { x: 0, y: 0 })).toMatchObject({ ok: false, reason: 'missing' });
    expect(resize(empty, 'constructor', { w: 8, h: 8 })).toMatchObject({ ok: false, reason: 'missing' });
  });

  it('keeps 200 deterministic random sequences of autoPlace/move/resize valid', () => {
    let seed = 20261206;
    function random(limit: number): number {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed % limit;
    }
    const kinds = Object.keys(PIECE_DEFAULTS) as PieceKind[];
    const sizes = ['small', 'medium', 'large', 'full'] as const;
    let acceptedMoves = 0;
    let rejected = 0;
    for (let sequence = 0; sequence < 200; sequence++) {
      const pieces = Array.from({ length: 3 + random(8) }, (_, i) => piece(`p${i}`, kinds[random(kinds.length)], sizes[random(4)]));
      let layout = autoPlace(pieces);
      for (let step = 0; step < 30; step++) {
        const before = JSON.stringify(layout);
        const id = pieces[random(pieces.length)].id;
        const action = random(3);
        if (action === 0) {
          const next = autoPlace(pieces, layout);
          expect(JSON.stringify(layout)).toBe(before);
          layout = next;
        } else {
          const result = action === 1
            ? move(layout, id, { x: random(60) - 4, y: random(240) }, { fine: random(2) === 1 })
            : resize(layout, id, { w: 1 + random(52), h: 1 + random(40) }, { fine: random(2) === 1 });
          expect(JSON.stringify(layout)).toBe(before);
          if (result.ok) { layout = result.layout; acceptedMoves++; } else rejected++;
        }
        expect(validate(layout), `sequence ${sequence}, step ${step}`).toEqual([]);
      }
    }
    expect(acceptedMoves).toBeGreaterThan(100);
    expect(rejected).toBeGreaterThan(100);
  });
});

describe('content growth keeps the smallest gap, not the slack under a short neighbour', () => {
  it('moves the next row by exactly the row growth when both row members grow', () => {
    const layout = layoutOf(box('wide', 0, 0, 32, 14), box('short', 32, 0, 16, 12), box('next', 0, 14, 48, 8));
    const grown = applyContentHeights(layout, { wide: 18, short: 18 }).layout;
    expect(grown.placed.next.y).toBe(18);
    // a deliberate gap above everything is still kept
    const spaced = layoutOf(box('a', 0, 0, 48, 8), box('b', 0, 10, 48, 8));
    expect(applyContentHeights(spaced, { a: 12 }).layout.placed.b.y).toBe(14);
  });
});
