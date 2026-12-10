import { describe, expect, it } from 'vitest';
import { growToContent } from '../shared/layout/index.js';
import type { Layout } from '../shared/layout/index.js';

const layout = (): Layout => ({
  order: ['list', 'chart', 'table'],
  placed: {
    list: { id: 'list', x: 24, y: 4, w: 24, h: 8, pinned: true },
    chart: { id: 'chart', x: 24, y: 14, w: 24, h: 10, pinned: true },   // 2-unit gap under the list
    table: { id: 'table', x: 0, y: 4, w: 24, h: 16, pinned: true },
  },
});

describe('growToContent (Arrange mode starts from the sizes people see)', () => {
  it('grows a piece to its measured height and pushes the piece below down, keeping the gap', () => {
    const { layout: out, changed } = growToContent(layout(), { list: 20, chart: 10, table: 16 });
    expect(changed).toBe(true);
    expect(out.placed.list.h).toBe(20);
    expect(out.placed.chart.y).toBe(4 + 20 + 2);
    expect(out.placed.table).toEqual(layout().placed.table);      // other column untouched
    expect(out.placed.chart.pinned).toBe(true);                   // pins are kept
  });
  it('never shrinks and changes nothing when content already fits', () => {
    const { layout: out, changed } = growToContent(layout(), { list: 3, chart: 2 });
    expect(changed).toBe(false);
    expect(out).toEqual(layout());
  });
  it('rounds fractional measurements up and leaves no overlaps', () => {
    const { layout: out } = growToContent(layout(), { list: 9.2, table: 30 });
    expect(out.placed.list.h).toBe(10);
    const r = Object.values(out.placed);
    for (const a of r) for (const b of r) if (a !== b) {
      const overlap = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      expect(overlap).toBe(false);
    }
  });
});
