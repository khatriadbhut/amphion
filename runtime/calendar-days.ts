const DAY_MS = 86_400_000;

function calendarDay(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const date = /^(\d{4}-\d{2}-\d{2})(?:$|T)/.exec(value)?.[1];
  if (!date || (value !== date && !Number.isFinite(Date.parse(value)))) return null;
  const midnight = Date.parse(`${date}T00:00:00Z`);
  if (!Number.isFinite(midnight) || new Date(midnight).toISOString().slice(0, 10) !== date) return null;
  return midnight / DAY_MS;
}

/** Counts signed calendar days using the date written in each ISO value. */
export function days(from: unknown, to: unknown): number | null {
  const first = calendarDay(from), last = calendarDay(to);
  return first === null || last === null ? null : last - first;
}

export function withCalendarDays<T extends { today: string }>(ctx: T) {
  return { ...ctx, days, daysAgo: (date: unknown) => days(date, ctx.today) };
}
