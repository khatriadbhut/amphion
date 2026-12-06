/** Runs only inside the sealed frame. Never evaluate generated logic in the server process. */
export interface LogicCheck { id: string; returns: string; examples?: { ctx: Record<string, unknown>; expect: unknown; tolerance?: number }[] }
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
export function checkLogicExamples(definitions: LogicCheck[], fns: Record<string, (ctx: any) => unknown>, ctx: { inputs: Record<string, unknown>; rows: Record<string, unknown[]>; today: string }): string[] {
  const problems: string[] = [];
  for (const l of definitions) {
    const run = (input: unknown, label: string, example?: { expect: unknown; tolerance?: number }) => {
      try {
        const value = fns[l.id](structuredClone(input));
        const type = l.returns === 'list' ? Array.isArray(value) : l.returns === 'object' ? !!value && typeof value === 'object' && !Array.isArray(value) : typeof value === l.returns;
        if (!valid(value) || (value !== null && !type)) problems.push(`logic "${l.id}" ${label}: return a finite ${l.returns} (null is allowed); do not return undefined`);
        if (example && !equal(value, example.expect, example.tolerance)) problems.push(`logic "${l.id}" ${label}: result does not match the plan's fixed expected value`);
      } catch (e) { problems.push(`logic "${l.id}" ${label}: ${e instanceof Error ? e.message : 'threw an error'}`); }
    };
    for (const [i, e] of (l.examples ?? []).entries()) run({ ...ctx, ...e.ctx }, `example ${i + 1}`, e);
    run(ctx, 'sample rows');
    const inputsAt = (n: number) => Object.fromEntries(Object.entries(ctx.inputs).map(([k, v]) => [k, typeof v === 'number' ? n : v]));
    run({ ...ctx, inputs: inputsAt(0) }, 'zero inputs');
    run({ ...ctx, inputs: inputsAt(1_000_000) }, 'large inputs');
    run({ ...ctx, rows: Object.fromEntries(Object.keys(ctx.rows).map(k => [k, []])) }, 'empty rows');
  }
  return problems;
}
