import { describe, expect, it } from 'vitest';
import { assertQueryRows } from '../scripts/check-queries.js';
import type { QueryColumn } from '../shared/query.js';

describe('query column validation', () => {
  it.each<[QueryColumn['type'], unknown]>([
    ['number', '12'], ['number', Infinity], ['money', '0.0917'], ['percent', 100.1],
    ['date', '2026-02-30'], ['date', '2026-12-04T17:00:00Z'], ['datetime', '2026-12-04'],
    ['datetime', '2026-02-30T17:00:00Z'], ['boolean', 2], ['person', {}], ['text', []], ['longtext', 12],
  ])('rejects %s values of the wrong type: %j', (type, value) => {
    expect(() => assertQueryRows({ name: 'test', columns: [{ name: 'field', type }] }, [{ field: value }])).toThrow(/does not fit/);
  });

  it('requires exact select values, complete tones, and matching SQL column names', () => {
    const query = { name: 'test', columns: [{ name: 'status', type: 'select', values: ['Pending'], tones: { Pending: 'waiting' } }] } satisfies { name: string; columns: QueryColumn[] };
    expect(() => assertQueryRows(query, [{ status: 'pending' }])).toThrow(/does not fit select/);
    expect(() => assertQueryRows(query, [{ wrong: 'Pending' }])).toThrow(/SQL columns/);
    expect(() => assertQueryRows(query, [{ status: 'Pending', extra: 1 }])).toThrow(/SQL columns/);
    expect(() => assertQueryRows({ name: 'test', columns: [{ name: 'status', type: 'select' }] }, [])).toThrow(/allowed values/);
    expect(() => assertQueryRows({ ...query, columns: [{ ...query.columns[0], tones: {} }] }, [])).toThrow(/tones must cover/);
  });

  it('accepts nullable columns, SQLite booleans, numeric zeroes, and exact select values', () => {
    const columns: QueryColumn[] = [
      { name: 'number', type: 'number' }, { name: 'money', type: 'money' }, { name: 'percent', type: 'percent' },
      { name: 'date', type: 'date' }, { name: 'datetime', type: 'datetime' }, { name: 'boolean', type: 'boolean' },
      { name: 'person', type: 'person' }, { name: 'text', type: 'text' }, { name: 'longtext', type: 'longtext' },
      { name: 'select', type: 'select', values: ['Pending'] },
    ];
    expect(() => assertQueryRows({ name: 'test', columns }, [
      Object.fromEntries(columns.map((c) => [c.name, null])),
      { number: 0, money: 0.0917, percent: 100, date: '2026-12-04', datetime: '2026-12-04T17:00:00Z', boolean: 0,
        person: 'Nora Patel', text: 'A', longtext: 'B', select: 'Pending' },
    ])).not.toThrow();
  });
});
