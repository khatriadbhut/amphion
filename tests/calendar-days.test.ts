import { expect, it } from 'vitest';
import { days, withCalendarDays } from '../runtime/calendar-days.js';
import { checkLogicExamples } from '../runtime/logic-checks.js';

it.each([
  ['2026-11-09', '2026-12-10', 31],
  ['2026-03-07T23:30:00-05:00', '2026-03-09T00:15:00-04:00', 2],
  ['2026-10-31T23:30:00-04:00', '2026-11-02T00:15:00-05:00', 2],
  ['2026-12-10T23:30:00-05:00', '2026-12-10T00:15:00+02:00', 0],
])('counts calendar dates from %s to %s', (from, to, count) => {
  expect(days(from, to)).toBe(count);
  expect(days(to, from)).toBe(count === 0 ? 0 : -count);
});

it('returns null for missing and invalid dates', () => {
  for (const date of [null, '', '2026-02-30', '2026-03-07Tgarbage']) {
    expect(days(date, '2026-12-10')).toBeNull();
  }
});

it('binds daysAgo to the example clock during formula checks', () => {
  const data = { inputs: {}, rows: {}, today: '2026-12-04T17:00:00Z' };
  expect(withCalendarDays(data).daysAgo('2026-11-09')).toBe(25);
  expect(checkLogicExamples([{
    id: 'age', returns: 'number', examples: [{ ctx: { today: '2026-12-10' }, expect: 31 }],
  }], { age: ctx => ctx.daysAgo('2026-11-09') }, data)).toEqual([]);
});
