import { withCalendarDays } from './calendar-days.js';

export interface LogicCheck { id: string; returns: string; examples?: { ctx: Record<string, unknown>; expect: unknown; tolerance?: number }[] }
export function fixedExampleProblem(message: string) {
  const match = /^logic "([a-z][a-z0-9_]{0,47})" example ([1-3]): result does not match the plan's fixed expected value\b/.exec(message);
  if (match) return { label: match[0], id: match[1], index: Number(match[2]) - 1 };
}

function excerpt(value: unknown, limit: number): string {
  try {
    const text = JSON.stringify(value) ?? String(value);
    return text.length <= limit ? text : `${text.slice(0, limit - 1)}…`;
  } catch { return '[unavailable]'; }
}

function equal(actual: unknown, expected: unknown, tolerance = 0): boolean {
  if (typeof expected === 'number') return typeof actual === 'number' && Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance;
  if (Array.isArray(expected)) return Array.isArray(actual) && actual.length === expected.length && expected.every((x, i) => equal(actual[i], x, tolerance));
  if (expected && typeof expected === 'object') return !!actual && typeof actual === 'object' && Object.keys(actual).length === Object.keys(expected).length && Object.entries(expected).every(([k, v]) => equal((actual as Record<string, unknown>)[k], v, tolerance));
  return actual === expected;
}
function valid(value: unknown): boolean {
  if (value === undefined) return false;
  if (typeof value === 'number') return Number.isFinite(value);
  if (Array.isArray(value)) return value.every(valid);
  if (value && typeof value === 'object') return Object.values(value).every(valid);
  return true;
}
/** Runs only inside the sealed frame. Never evaluate generated logic in the server process. */
export function checkLogicExamples(definitions: LogicCheck[], fns: Record<string, (ctx: any) => unknown>, ctx: { inputs: Record<string, unknown>; rows: Record<string, unknown[]>; today: string }, details = true): string[] {
  const problems: string[] = [];
  const mismatches: string[] = [];
  for (const l of definitions) {
    const run = (input: typeof ctx, label: string, example?: NonNullable<LogicCheck['examples']>[number]) => {
      try {
        const value = fns[l.id](withCalendarDays(structuredClone(input)));
        const type = l.returns === 'list' ? Array.isArray(value) : l.returns === 'object' ? !!value && typeof value === 'object' && !Array.isArray(value) : typeof value === l.returns;
        if (!valid(value) || (value !== null && !type)) problems.push(`logic "${l.id}" ${label}: return a finite ${l.returns} (null is allowed); do not return undefined`);
        else if (example && !equal(value, example.expect, example.tolerance)) {
          const problem = `logic "${l.id}" ${label}: result does not match the plan's fixed expected value`;
          mismatches.push(details ? `${problem}. Example inputs: ${excerpt(example.ctx, 64)}. `
            + `Plan expected: ${excerpt(example.expect, 40)}. Formula returned: ${excerpt(value, 40)}. `
            + "If the plan's expected value is wrong for these inputs, keep the formula and say so in the note; otherwise fix the formula." : problem);
        }
      } catch (e) { problems.push(`logic "${l.id}" ${label}: ${e instanceof Error ? e.message : 'threw an error'}`); }
    };
    for (const [i, e] of (l.examples ?? []).entries()) run({ ...ctx, ...e.ctx }, `example ${i + 1}`, e);
    run(ctx, 'sample rows');
    const inputsAt = (n: number) => Object.fromEntries(Object.entries(ctx.inputs).map(([k, v]) => [k, typeof v === 'number' ? n : v]));
    run({ ...ctx, inputs: inputsAt(0) }, 'zero inputs');
    run({ ...ctx, inputs: inputsAt(1_000_000) }, 'large inputs');
    run({ ...ctx, rows: Object.fromEntries(Object.keys(ctx.rows).map(k => [k, []])) }, 'empty rows');
  }
  // A preview can report example mismatches only after every formula passes the type and boundary checks.
  return [...problems, ...mismatches];
}
