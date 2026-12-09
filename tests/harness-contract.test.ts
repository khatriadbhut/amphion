import { describe, expect, it } from 'vitest';
import { BuildSchema, CustomPieceSchema, EditSchema, KeeperSchema, PlanSchema, geminiSchema } from '../server/harness/contract.js';
import { HARNESS_EXAMPLES } from '../shared/examples.js';
import { buildFor, planFor } from '../server/harness/text/examples-block.js';
import { guardSeedRows } from '../server/apps/sample-data.js';
import { parseSpec } from '../server/apps/generator.js';

const STRIPPED = ['pattern', 'maxLength', 'minLength', 'minimum', 'maximum', 'maxItems', 'minItems', 'default', 'propertyNames', 'const', 'oneOf', '$schema'];
function keys(v: unknown, acc = new Set<string>()): Set<string> {
  if (Array.isArray(v)) v.forEach((x) => keys(x, acc));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { acc.add(k); keys(x, acc); }
  return acc;
}

describe('harness contracts', () => {
  it('requires titles and JSON-string samples, and allows an empty outline only for a decline', () => {
    const build = buildFor(HARNESS_EXAMPLES[0]);
    const { sample, ...withoutSample } = build;
    expect(BuildSchema.safeParse(withoutSample).success).toBe(false);
    expect(BuildSchema.safeParse({ ...build, pieces: build.pieces.map(({ title, ...piece }) => piece) }).success).toBe(false);
    expect(BuildSchema.safeParse({ ...build, sample: [{ collection: 'referrals', rows: [{}] }] }).success).toBe(false);
    const plan = { ...planFor(HARNESS_EXAMPLES[0]), outline: [] };
    expect(PlanSchema.safeParse(plan).success).toBe(false);
    expect(PlanSchema.safeParse({ ...plan, decline: { reason: 'Cannot do that' } }).success).toBe(true);
  });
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

  it('every piece branch requires the same shared fields before kind (no branch can be forced by a skipped field)', () => {
    const items: any = (geminiSchema(BuildSchema) as any).properties.pieces.items;
    const shared = (b: any) => b.required.filter((r: string) => ['id', 'size', 'title'].includes(r)).sort().join();
    for (const b of items.anyOf) expect(shared(b)).toBe('id,size,title');
  });

  it('describes the required purpose inside both JSON-encoded piece operations', () => {
    const ops: any[] = (geminiSchema(EditSchema) as any).properties.ops.items.anyOf;
    const pieceOps = ops.filter(op => op.properties.piece);
    expect(pieceOps.map(op => op.properties.op.enum[0])).toEqual(['add_piece', 'replace_piece']);
    for (const { properties } of pieceOps) expect(properties.piece.description).toMatch(/purpose is required inside this object/);
    const piece = { id: 'summary', kind: 'custom', size: 'medium', title: 'Summary' };
    const edit = { ops: [{ op: 'add_piece', at: { position: 'top' }, piece: JSON.stringify(piece) }], code: [],
      custom: [{ id: piece.id, purpose: 'Show totals' }], note: 'Added a summary' };
    expect(EditSchema.safeParse(edit).success).toBe(false);
    edit.ops[0].piece = JSON.stringify({ ...piece, purpose: 'Show totals' });
    expect(EditSchema.safeParse(edit).success).toBe(true);
  });

  it('the three examples, in build form, pass the strict build schema', () => {
    for (const ex of HARNESS_EXAMPLES) {
      const r = BuildSchema.safeParse(buildFor(ex));
      expect(r.success, r.success ? '' : JSON.stringify(r.error.issues.slice(0, 3))).toBe(true);
    }
  });
});

describe('seed-row guard (item 6 amended)', () => {
  const spec = parseSpec(HARNESS_EXAMPLES[0].answer);
  const rows = (extra: Record<string, unknown> = {}) => Array.from({ length: 5 }, (_, i) => ({ patient: 'Jane Real', owner: 'Some Body', reason: 'Missing signature', customer: `Alderbrook Clinic ${i}`, received_at: '2026-12-03T10:00:00Z', status: 'Waiting', note: `Clinic will re-send ${i}`, ...extra }));
  it('uses coherent seed rows but always overwrites patient and person fields', () => {
    const { rows: out, report } = guardSeedRows(spec, 'app_t', [{ collection: 'referrals', rows: rows() }]);
    expect(report[0].used).toBe('seed');
    for (const r of out.referrals) { expect(String(r.patient)).toMatch(/^DEMO /); expect(r.owner).not.toBe('Some Body'); expect(r.reason).toBe('Missing signature'); }
  });
  it.each([['date of birth', 'DOB 03/04/1961'], ['member or record id', 'Member ID: W123456789'], ['ssn', 'ssn 123-45-6789'], ['phone', 'call (555) 201-3344'], ['email', 'jane@clinic.org'], ['titled name', 'Spoke to Mrs. Alvarez']])(
    'falls back to our generator when seed text looks like a %s', (_n, text) => {
      const { report } = guardSeedRows(spec, 'app_t', [{ collection: 'referrals', rows: rows({ note: text }) }]);
      expect(report[0].used).toBe('generator');
    });
  it('does not mistake a plan name for an ID ("Medicare Advantage")', () => {
    const { report } = guardSeedRows(spec, 'app_t', [{ collection: 'referrals', rows: rows({ note: 'Humana Medicare Advantage needs a PA for this item.' }) }]);
    expect(report[0].used).toBe('seed');
  });
  it('drops duplicate rows even when patient names, people or key order differ', () => {
    const originals = rows().slice(0, 3);
    const duplicate = Object.fromEntries(Object.entries({ ...originals[0], patient: 'Other Patient', owner: 'Other Person' }).reverse());
    const { rows: out, report } = guardSeedRows(spec, 'app_t', [{ collection: 'referrals', rows: [...originals, duplicate] }]);
    expect(report[0].used).toBe('seed');
    expect(out.referrals).toHaveLength(3);
    expect(new Set(out.referrals.map(r => r.note)).size).toBe(3);
  });
  it('falls back when removing duplicates leaves fewer than three rows', () => {
    const duplicate = rows()[0];
    const { rows: out, report } = guardSeedRows(spec, 'app_t', [{ collection: 'referrals', rows: [duplicate, { ...duplicate, owner: 'Other Person' }, duplicate] }]);
    expect(report[0]).toMatchObject({ used: 'generator', reason: 'too few unique seed rows' });
    expect(out.referrals.length).toBeGreaterThanOrEqual(3);
  });
  it('does not let discarded duplicate rows bypass identifier checks', () => {
    const originals = rows().slice(0, 3);
    const { report } = guardSeedRows(spec, 'app_t', [{ collection: 'referrals', rows: [...originals, { ...originals[0], note: 'DOB 03/04/1961' }] }]);
    expect(report[0].used).toBe('generator');
    expect(report[0].reason).toContain('date of birth');
  });
  it('drops values that do not fit the field (select option, date)', () => {
    const { rows: out } = guardSeedRows(spec, 'app_t', [{ collection: 'referrals', rows: rows({ status: 'Maybe', received_at: 'yesterday' }) }]);
    expect(out.referrals[0].status).toBeNull();
    expect(out.referrals[0].received_at).toBeNull();
  });
});
