import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { QueryColumn } from '../shared/query.js';

// The frame's TSX is typechecked by client/tsconfig; load it at runtime in this server-side test.
const runtimePath = '../runtime/kit/spec-app.js';
const { SpecApp, useQuery } = await import(runtimePath);

// Supply the query hook's loaded state while rendering the real pieces and formatting with React.
const query = vi.hoisted(() => ({
  result: { rows: null, columns: [] } as { rows: Record<string, unknown>[] | null; columns: QueryColumn[] },
  capture: false,
  effects: [] as (() => void)[],
  updates: [] as unknown[],
}));
vi.mock('react', async (original) => {
  const actual = await original<typeof import('react')>();
  return { ...actual,
    useState: (initial: any) => {
      const isQuery = initial && initial.rows === null && Array.isArray(initial.columns);
      const [value, set] = actual.useState(isQuery ? query.result : initial);
      return [value, (next: any) => { if (isQuery) query.updates.push(next); set(next); }];
    },
    useEffect: (effect: () => void, deps: any[]) => {
      if (query.capture) query.effects.push(effect);
      actual.useEffect(effect, deps);
    },
  };
});

describe('standalone pieces in the kit', () => {
  it('renders a fixed number without inputs or rows', () => {
    const html = renderToStaticMarkup(createElement(SpecApp, {
      spec: { title: 'Spare monitors', collections: [], capabilities: {},
        pieces: [{ id: 'count', kind: 'number', label: 'Available', logic: 'tally', size: 'small' }] },
      logic: { tally: () => 6 },
    }));
    expect(html).toContain('class="k-big">6</div>');
    expect(html).not.toContain('No data yet');
  });

  it('includes both named bar series and their values in the accessible table', () => {
    const html = renderToStaticMarkup(createElement(SpecApp, {
      spec: { title: 'Delivery report', collections: [], capabilities: {},
        pieces: [{ id: 'volume', kind: 'chart', chart: 'bar', title: 'Weekly volume', legend: ['Sent', 'Delivered'], logic: 'volume' }] },
      logic: { volume: () => [{ x: 'Week 1', y: 14, compare: 12 }, { x: 'Week 2', y: 3, compare: 0 }] },
    }));
    expect(html).toContain('<th scope="col">Sent</th><th scope="col">Delivered</th>');
    expect(html).toContain('<th scope="row">Week 1</th><td>14</td><td>12</td>');
    expect(html).toContain('<th scope="row">Week 2</th><td>3</td><td>0</td>');
  });
});

afterEach(() => { query.capture = false; query.effects = []; query.updates = []; vi.unstubAllGlobals(); });

const columns: QueryColumn[] = [
  { name: 'patient', type: 'person' }, { name: 'received', type: 'datetime' },
  { name: 'expiry', type: 'date' }, { name: 'cost', type: 'money' }, { name: 'autonomy', type: 'percent' },
  { name: 'status', type: 'select', values: ['More info needed'], tones: { 'More info needed': 'blocked' } },
  { name: 'count', type: 'number' }, { name: 'active', type: 'boolean' }, { name: 'missing', type: 'date' },
];
const row = { id: 'row_1', patient: 'Nora Patel', received: '2026-12-04T14:28:14Z', expiry: '2026-12-31',
  cost: 0.0917, autonomy: 87.2, status: 'More info needed', count: 1234, active: 0, missing: null, unknown: 'plain text' };

function render(piece: Record<string, unknown>) {
  query.result = { rows: [row], columns };
  const spec = { title: 'Typed data', capabilities: { queries: ['test_query'] }, collections: [],
    pieces: [{ id: 'data', size: 'full', source: { query: 'test_query' }, ...piece }] };
  return renderToStaticMarkup(createElement(SpecApp, { spec, logic: { total: () => 1234 } }));
}

describe('query fields in the kit', () => {
  it('formats table values from column metadata, with plain text for unknown columns', () => {
    const html = render({ kind: 'table', columns: [...columns.map((c) => ({ field: c.name })), { field: 'unknown' }] });
    expect(html).toContain('k-person'); expect(html).toContain('Nora Patel');
    expect(html).toContain('Dec 4'); expect(html).toContain('Dec 31'); expect(html).not.toContain(row.received);
    expect(html).toContain('$0.09'); expect(html).toContain('87.2%'); expect(html).toContain('1,234');
    expect(html).toContain('k-dot blocked'); expect(html).toContain('More info needed');
    expect(html).toContain('No'); expect(html).toContain('—'); expect(html).toContain('plain text');
  });

  it('formats details and queue details, including status pills', () => {
    const groups = [{ fields: ['cost', 'expiry', 'status', 'unknown'] }];
    for (const piece of [
      { kind: 'detail', groups },
      { kind: 'queue', titleField: 'patient', subtitleField: 'received', metaFields: ['status'], dueField: 'received', detail: groups, actions: [] },
    ]) {
      const html = render(piece);
      expect(html).toContain('$0.09'); expect(html).toContain('Dec 31'); expect(html).toContain('k-dot blocked');
      expect(html).toContain('plain text'); expect(html).not.toContain(row.received);
    }
  });

  it('formats list values and timeline fields without converting React nodes to strings', () => {
    const list = render({ kind: 'list', titleField: 'patient', subtitleField: 'expiry', valueField: 'cost', pillField: 'status' });
    expect(list).toContain('k-person'); expect(list).toContain('Dec 31'); expect(list).toContain('$0.09'); expect(list).toContain('k-dot blocked');
    const timeline = render({ kind: 'timeline', timeField: 'received', textField: 'patient', pillField: 'status' });
    expect(timeline).toContain('Dec 4'); expect(timeline).toContain('k-person'); expect(timeline).not.toContain('[object Object]');
  });

  it('keeps explicit table formatting and uses text when no column metadata exists', () => {
    const html = render({ kind: 'table', columns: [{ field: 'cost', format: 'number' }] });
    expect(html).toContain('0.092'); expect(html).not.toContain('$0.09');
    query.result = { rows: [row], columns: [] };
    const fallback = renderToStaticMarkup(createElement(SpecApp, { spec: { title: 'Old reply', collections: [], capabilities: { queries: ['test_query'] },
      pieces: [{ id: 'data', kind: 'table', source: { query: 'test_query' }, columns: [{ field: 'received' }] }] }, logic: {} }));
    expect(fallback).toContain(row.received);
  });

  it('loads rows and column types together from the existing app.query reply', async () => {
    const reply = { rows: [{ cost: 0.0917 }], columns };
    const call = vi.fn().mockResolvedValue(reply);
    vi.stubGlobal('app', { query: call });
    query.capture = true;
    query.result = { rows: null, columns: [] };
    function Probe() { useQuery('test_query', { days: 30 }); return null; }
    renderToStaticMarkup(createElement(Probe));
    query.effects.forEach((effect) => effect());
    await Promise.resolve();
    expect(call).toHaveBeenCalledWith('test_query', { days: 30 });
    expect(query.updates).toEqual([{ rows: [{ id: '0.0917', cost: 0.0917 }], columns }]);
  });

  it('fills both result sentences and assumption lines with inputs and logic values', () => {
    const html = renderToStaticMarkup(createElement(SpecApp, { spec: { title: 'Calculator', collections: [], capabilities: {}, pieces: [
      { id: 'inputs', kind: 'inputs', fields: [{ id: 'hours', label: 'Hours', type: 'number', initial: 160 }] },
      { id: 'result', kind: 'result', logic: 'total', sentence: 'Total {logic:total}', assumptions: ['{inputs.hours} hours', 'Total {logic:total}', 'Unknown {inputs.missing}'] },
    ] }, logic: { total: () => 1234 } }));
    expect(html).toContain('<b>160</b> hours'); expect(html).toContain('Total <b>1,234</b>');
    expect(html).toContain('Unknown <b>–</b>'); expect(html).not.toMatch(/\{(?:inputs\.|logic:)/);
  });
});
