import { describe, expect, it } from 'vitest';
import { BuildSchema, CustomPieceSchema, EditSchema, KeeperSchema, PlanSchema, geminiSchema } from '../server/harness/contract.js';
import { HARNESS_EXAMPLES } from '../shared/examples.js';

const STRIPPED = ['pattern', 'maxLength', 'minLength', 'minimum', 'maximum', 'maxItems', 'minItems', 'default', 'propertyNames', 'const', 'oneOf', '$schema'];
function keys(v: unknown, acc = new Set<string>()): Set<string> {
  if (Array.isArray(v)) v.forEach((x) => keys(x, acc));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { acc.add(k); keys(x, acc); }
  return acc;
}

describe('harness contracts', () => {
  it.each([['plan', PlanSchema], ['build', BuildSchema], ['custom', CustomPieceSchema], ['edit', EditSchema], ['keeper', KeeperSchema]] as const)(
    'the light %s schema keeps structure and drops what Gemini cannot serve', (_name, schema) => {
      const light = geminiSchema(schema);
      const used = keys(light);
      for (const k of STRIPPED) expect(used.has(k), k).toBe(false);
      expect(used.has('required')).toBe(true);
    });

  it('every piece kind is pinned by a one-value enum (Gemini ignored const and invented kinds)', () => {
    const s = JSON.stringify(geminiSchema(BuildSchema));
    for (const kind of ['table', 'queue', 'list', 'stats', 'chart', 'form', 'inputs', 'result', 'custom']) expect(s).toContain(`"enum":["${kind}"]`);
  });

  it('the three examples, in build form, pass the strict build schema', () => {
    for (const ex of HARNESS_EXAMPLES) {
      const { custom, layout, brief, capabilities, logic, ...rest } = ex.answer as any;
      const r = BuildSchema.safeParse({ ...rest, logic: logic.map(({ examples, ...l }: any) => l) });
      expect(r.success, r.success ? '' : JSON.stringify(r.error.issues.slice(0, 3))).toBe(true);
    }
  });
});
