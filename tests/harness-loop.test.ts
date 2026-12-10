import { afterEach, describe, expect, it, vi } from 'vitest';
import { openBuilderDb, now } from '../server/db/index.js';
import type { DB } from '../server/db/index.js';
import { seedPeople } from '../server/auth/people.js';
import { getPerson } from '../server/auth/sessions.js';
import { FixtureAiProvider, type FixtureStep, type FixtureProviderOptions } from '../server/ai/fixture.js';
import { MeasuredAiProvider } from '../server/ai/measured-provider.js';
import { SpendLedger } from '../server/ai/ledger.js';
import { RequestBudget } from '../server/ai/budget.js';
import { CREATE_FAILURE, Harness, type HarnessOptions } from '../server/harness/jobs.js';
import { BuildSchema, EditSchema, PlanSchema, type Edit, type Keeper } from '../server/harness/contract.js';
import { fromBuild, checkAll } from '../server/harness/assemble.js';
import { applyAliases, normalizeAnswer } from '../server/harness/aliases.js';
import { applyEdit, replaceOnce } from '../server/harness/edits.js';
import { expectFromPerson } from '../server/harness/fixed-examples.js';
import { hasPatientDetails, PATIENT_WARNING } from '../server/harness/patient.js';
import { ModelLimiter } from '../server/harness/limiter.js';
import { openJobPreview, jobPreviewByToken, pendingBridge } from '../server/harness/preview.js';
import { createApp, addVersion, getVersion } from '../server/apps/store.js';
import { layoutForPieces } from '../shared/layout/for-spec.js';
import { AppSpecSchema, type AppSpec } from '../shared/app-spec.js';
import { checkLogicExamples } from '../runtime/logic-checks.js';
import { QUERIES } from '../server/company/queries.js';
import { sampleRows } from '../server/apps/sample-data.js';
import type { PromptParts } from '../server/harness/prompts.js';
import { applyContentHeights, validate, type Layout } from '../shared/layout/index.js';
import { referralAnalysis } from './fixtures/referral-analysis.js';

const usage = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 };
const ok = (content: unknown): FixtureStep => ({ kind: 'ok', content, usage });
const plan = () => PlanSchema.parse({ understood: "I'll build a note.", brief: { purpose: 'A note', keepsData: false, source: 'typed_in_numbers', whoSees: 'harmony', outcome: 'Read it' }, guesses: [], questions: [], outline: [{ id: 'note', kind: 'text', size: 'full', does: 'the note' }], queries: [], formulas: [], custom: [] });
const build = () => BuildSchema.parse({ schema: 1, title: 'Note', pieces: [{ id: 'note', kind: 'text', size: 'full', title: 'Note', markdown: 'Hello' }], collections: [], logic: [], sample: [] });
const spec = () => fromBuild(build(), plan(), {});
const edit = (ops: Edit['ops'] = []): Edit => ({ ops, code: [], custom: [], note: 'Changed the title' });
// what Gemini actually sends: pieces and collections inside ops are JSON strings (contract, 2026-12-07)
const editAnswer = (ops: any[] = []) => ({ ...edit(), ops: ops.map((o) => ({ ...o, ...(o.piece ? { piece: JSON.stringify(o.piece) } : {}), ...(o.op === 'set_collection' ? { collection: JSON.stringify(o.collection) } : {}) })) });
const keeper = (extra: Partial<Keeper> = {}): Keeper => ({ type: 'new', repeats: [], attempts: 0, brief: [], show: [], note: '', ...extra });
const resources: { db: DB; h: Harness }[] = [];
function setup(steps: FixtureStep[], options: HarnessOptions = {}, resolver?: FixtureProviderOptions['resolver']) {
  const db = openBuilderDb(':memory:'); seedPeople(db);
  const fixture = new FixtureAiProvider({ steps, resolver });
  const provider = new MeasuredAiProvider({ provider: fixture, ledger: new SpendLedger(db), requireOfflineProvider: true });
  const h = new Harness(db, { claude: provider, ...options, provider }); resources.push({ db, h });
  return { db, fixture, h };
}
async function until(h: Harness, id: string, state: string) {
  await vi.waitFor(() => { expect(h.get(id).state).toBe(state); if (state === 'checking') expect(h.get(id).pending_revision).not.toBeNull(); }, { timeout: 2000, interval: 5 });
}
function storedApp(db: DB, s = spec()) {
  return createApp(db, { title: s.title, ownerId: 'usr_maya', first: { kind: 'generate', summary: 'First', spec: s, source: 'source', bundle: 'bundle', health: 'ok', createdBy: 'usr_maya' } });
}
function ready(h: Harness, id: string) { h.preview(id, h.context(id).pending!.id, true); }
afterEach(() => {
  vi.useRealTimers();
  for (const { db, h } of resources.splice(0)) { for (const c of h.live.values()) h.cancel(c.row.id); db.close(); }
});

describe('assembly and strict local checks', () => {
  it('shortens 450-character replies at a sentence boundary or ends them with an ellipsis', () => {
    const first = `${'Review the draft rows '.repeat(7).trimEnd()}.`;
    const second = `${'Filter by payer and status '.repeat(5).trimEnd()}!`;
    const start = `${first} ${second}`;
    const three = `${start} ${'Paste your own rows to replace these examples '.repeat(5)}`.slice(0, 449) + '?';
    const single = 'You can search by payer and filter the results '.repeat(10).slice(0, 449) + '.';
    expect(three).toHaveLength(450);
    expect(single).toHaveLength(450);
    for (const [schema, answer, field] of [
      [PlanSchema, plan(), 'understood'], [BuildSchema, build(), 'note'], [EditSchema, edit(), 'note'],
    ] as const) {
      const read = (text: string) => {
        const reply = schema.parse(normalizeAnswer({ ...answer, [field]: text }, schema, []).value);
        return 'understood' in reply ? reply.understood : reply.note;
      };
      expect(read(three)).toBe(start);
      expect(read(single)).toBe(`${single.slice(0, single.lastIndexOf(' ', 399))}…`);
      expect(read(single)).toMatch(/^.{1,399}…$/u);
    }
  });
  it('keeps samples outside AppSpec and validates field names in typed company columns', async () => {
    const b = build(), p = plan();
    const query = QUERIES.find(q => q.name === 'customer_health')!;
    expect(typeof query.columns[0]).toBe('object');
    b.pieces = [{ id: 'note', kind: 'table', title: 'Customers', size: 'full', source: { query: query.name }, columns: query.columns.slice(0, 3).map(c => ({ field: c.name })) }];
    p.outline[0].kind = 'table';
    const assembled = fromBuild(b, p, {});
    expect(assembled).not.toHaveProperty('sample');
    expect((await checkAll(assembled)).problems).toEqual([]);
    if (assembled.pieces[0].kind !== 'table') throw new Error('expected a table');
    assembled.pieces[0].sort = { field: 'missing_column', dir: 'asc' };
    expect((await checkAll(assembled)).problems.join(' ')).toContain('field "missing_column": not in its source');
  });
  it('derives capabilities, rejects unknown queries and plan/build mismatches', () => {
    expect(spec().capabilities).toEqual({ collections: [], queries: [], actions: [], connections: [], files: false });
    const bad = build(); bad.pieces[0].id = 'other';
    expect(() => fromBuild(bad, plan(), {})).toThrow(/same ids, kinds and reading order/);
    const b = build(), p = plan();
    b.pieces = [{ id: 'note', kind: 'table', size: 'full', title: 'Notes', source: { query: 'made_up' }, columns: [{ field: 'name' }] }];
    p.outline[0].kind = 'table';
    expect(() => fromBuild(b, p, {})).toThrow(/unknown company query/);
    expect(BuildSchema.safeParse({ ...build(), capabilities: { actions: ['send'] } }).success).toBe(false);
  });
  it('requires builds to preserve collection fields and input IDs shared with custom writers', () => {
    const p = plan(), b = build();
    p.dataShape = { collections: [{ id: 'notes', fields: [{ id: 'status', type: 'select', options: ['Open', 'Done'] }] }], inputs: ['target'] };
    b.collections = [{ id: 'notes', label: 'Notes', sampleRows: 0, fields: [{ id: 'status', label: 'Status', type: 'text' }] }];
    expect(() => fromBuild(b, p, {})).toThrow(/collection "notes" field "status"[\s\S]*inputs: restore planned input "target"/);
  });
  it('takes examples only from the plan, including after a code repair', async () => {
    const b = build(), p = plan();
    b.logic = [{ id: 'total', body: 'return 3;', returns: 'number' }];
    p.formulas = [{ id: 'total', inPlainWords: 'Three', examples: [{ ctx: '{"inputs":{}}', expect: '3', tolerance: 0.01 }] }];
    expect(fromBuild(b, p, {}).logic[0].examples[0]).toEqual({ ctx: { inputs: {} }, expect: 3, tolerance: 0.01 });
    b.logic[0].body = 'return 4;';
    expect(fromBuild(b, p, {}).logic[0].examples[0].expect).toBe(3);
    p.formulas[0].examples[0].ctx = 'bad JSON';
    expect(() => fromBuild(b, p, {})).toThrow(/plan.formulas/);
    const unsafe = spec(); unsafe.logic = [{ id: 'bad', body: 'return fetch("x");', returns: 'number', examples: [] }];
    expect((await checkAll(unsafe)).problems.join(' ')).toMatch(/logic "bad".*fetch/i);
  });
  it('logs only reviewed exact aliases and leaves ids, kinds, queries and code intact', () => {
    const raw = { pieces: [{ id: 'Large', kind: 'table', size: 'Large', icon: 'bar-chart', colums: [], source: { query: 'Large', params: { size: 'Large' } } }], logic: [{ body: 'Large' }] };
    const a = applyAliases(raw);
    expect(a.fixes).toHaveLength(3);
    expect((a.value as typeof raw).pieces[0]).toMatchObject({ id: 'Large', kind: 'table', size: 'large', columns: [], source: { query: 'Large', params: { size: 'Large' } } });
    expect(applyAliases({ kind: 'Table', size: 'LARGE' }).value).toEqual({ kind: 'Table', size: 'LARGE' });
    expect(applyAliases({ kind: 'table', colums: [], columns: [] }).fixes).toHaveLength(0);
  });
  const boardPurpose = 'Show open cards by status.';
  it.each([boardPurpose, `${boardPurpose} ${'x'.repeat(160)}`])('fills a missing plan custom purpose from outline text %j', does => {
    const p = plan();
    p.outline.push({ id: 'board', kind: 'custom', size: 'full', does });
    const { value, fixes } = normalizeAnswer(p, PlanSchema, []);
    const entry = { id: 'board', purpose: boardPurpose };
    expect(PlanSchema.parse(value).custom).toEqual([entry]);
    expect(fixes.filter(fix => fix.rule === 'plan custom from outline')).toEqual([
      { where: 'custom', before: '', after: JSON.stringify(entry), rule: 'plan custom from outline' },
    ]);
  });
  it('drops plan custom entries outside the custom outline', () => {
    const p = plan();
    p.custom = [{ id: 'board', purpose: boardPurpose }, { id: 'note', purpose: 'Show a note.' }];
    const { value, fixes } = normalizeAnswer(p, PlanSchema, []);
    expect(PlanSchema.parse(value).custom).toEqual([]);
    expect(fixes).toEqual(p.custom.map(piece => ({
      where: 'custom', before: JSON.stringify(piece), after: '', rule: 'plan custom from outline',
    })));
  });
  it('preserves consistent plan custom entries and their model purposes', () => {
    const p = plan();
    p.outline.push({ id: 'board', kind: 'custom', size: 'full', does: 'Show tasks.' },
      { id: 'waterfall', kind: 'custom', size: 'full', does: 'Show changes.' });
    p.custom = [{ id: 'waterfall', purpose: 'Explain changes in cash flow.' }, { id: 'board', purpose: boardPurpose }];
    expect(normalizeAnswer(p, PlanSchema, [])).toEqual({ value: p, fixes: [] });
  });
  it('leaves seed data, select values, code, and display text whose template would be lost intact', () => {
    const status = `${'in progress '.repeat(19)}{logic:total}`;
    const body = `return ${JSON.stringify('a'.repeat(4000))};`;
    const options = ['Processing ' + 'a'.repeat(60)];
    const raw = { ...build(), pieces: [{ ...build().pieces[0], status }],
      logic: [{ id: 'total', body, returns: 'string' }],
      collections: [{ id: 'notes', label: 'Notes', fields: [{ id: 'status', label: 'State', type: 'select', options }] }],
      sample: [{ collection: 'notes', rows: [JSON.stringify({ status: options[0], title: 'a'.repeat(2100) })] }] };
    expect(normalizeAnswer(raw, BuildSchema, [])).toEqual({ value: raw, fixes: [] });
  });
  it('clamps layout hints to each schema bound in builds and encoded edits', () => {
    const piece = { id: 'summary', kind: 'custom', size: 'medium', title: 'Summary', purpose: 'Show totals', minH: 80, minW: -2 };
    const number = { id: 'total', kind: 'number', size: 'small', title: 'Total', label: 'Total', logic: 'total', digits: 9 };
    const normalized = normalizeAnswer({ ...build(), pieces: [piece, number] }, BuildSchema, []);
    expect(normalized.value).toMatchObject({ pieces: [{ ...piece, minH: 64, minW: 1 }, number] });
    expect(normalized.fixes).toEqual([
      { where: 'pieces.0.minW', before: '-2', after: '1', rule: 'layout hint clamp' },
      { where: 'pieces.0.minH', before: '80', after: '64', rule: 'layout hint clamp' },
    ]);
    const edit = normalizeAnswer(editAnswer([{ op: 'replace_piece', piece }]), EditSchema, []);
    expect(EditSchema.parse(edit.value).ops[0]).toEqual({ op: 'replace_piece', piece: { ...piece, minH: 64, minW: 1 } });
    expect(edit.fixes.map(fix => fix.where)).toEqual(['ops.0.piece.minW', 'ops.0.piece.minH']);
  });
});

describe('patient confirmation before all AI', () => {
  it.each([
    ['DEMO Ana Ruiz, DOB 03/04/1961, COPD', true],
    ['Patient Ana Ruiz, member ID 12345', true],
    ['DEMO', false],
    ['A dashboard for Harmony Health with DOB columns', false],
    ['A dashboard for Acme Inc with member ID columns', false],
  ])('%s -> %s', (text, expected) => expect(hasPatientDetails(text)).toBe(expected));
  it('uses the amended warning, sends nothing until confirmed, and confirmation resumes the same job', async () => {
    const { db, h, fixture } = setup([ok(plan()), ok(build())]);
    const j = h.start('create', 'DEMO Ana Ruiz, DOB 03/04/1961, COPD', 'usr_maya');
    expect(j.state).toBe('needs_confirmation'); expect(fixture.calls).toHaveLength(0);
    const event = db.prepare('SELECT text FROM job_events WHERE job_id = ?').pluck().get(j.id);
    expect(event).toBe(PATIENT_WARNING); expect(event).not.toContain('free');
    h.confirm(j.id); await until(h, j.id, 'checking'); expect(fixture.calls).toHaveLength(2);
  });
});

describe('create lifecycle', () => {
  it('shortens an overlong chart unit at a word boundary and saves the app with the fix', async () => {
    const p = plan(), b = build();
    p.outline[0].kind = 'chart';
    p.formulas = [{ id: 'history', inPlainWords: 'Count items over time', examples: [] }];
    b.logic = [{ id: 'history', body: 'return [{ x: "Monday", y: 2 }];', returns: 'list' }];
    b.pieces = [{ id: 'note', title: 'Daily totals', size: 'full', kind: 'chart', chart: 'line', logic: 'history', unit: 'items per day' }];
    const { db, h, fixture } = setup([ok(p), ok(b)]);
    const j = h.start('create', 'Chart daily totals', 'usr_maya');
    await until(h, j.id, 'checking'); ready(h, j.id);
    const job = h.get(j.id), version = getVersion(db, JSON.parse(job.result!).versionId)!;
    expect(JSON.parse(version.spec).pieces[0].unit).toBe('items');
    expect(JSON.parse(job.meta).aliasFixes).toEqual([{ where: 'pieces.0.unit', before: 'items per day', after: 'items', rule: 'display length' }]);
    expect(fixture.calls.map(c => c.purpose)).toEqual(['plan', 'build']);
  });
  it.each([['Main note', 'main_note'], ['Unknown piece', undefined], ['unknown_piece', undefined]])(
    'normalizes optional plan hero %s without a repair', async (hero, expected) => {
      const p = plan(), b = build();
      p.outline[0].id = b.pieces[0].id = 'main_note';
      const { h, fixture } = setup([ok({ ...p, hero }), ok(b)]);
      const j = h.start('create', 'A note', 'usr_maya'); await until(h, j.id, 'checking');
      expect(h.context(j.id).plan?.hero).toBe(expected);
      expect(JSON.parse(h.get(j.id).meta).aliasFixes).toEqual([expect.objectContaining({ where: 'hero', before: hero, after: expected ?? '' })]);
      expect(fixture.calls.map(c => c.purpose)).toEqual(['plan', 'build']);
    });
  it('pauses the clock for questions and uses all guesses without replanning', async () => {
    const p = plan(); p.questions = [{ id: 'who', header: 'Audience', question: 'For whom?', options: [{ label: 'Harmony', description: 'Only Harmony staff open it.' }, { label: 'Prospects', description: 'Shared with people outside Harmony.' }], guess: 1 }];
    let clock = 0; const payloads: any[] = [];
    const { h, fixture } = setup([], { budget: { clockMs: () => clock } }, (i, req) => { payloads.push(req.payload); return ok(i === 0 ? p : build()); });
    const j = h.start('create', 'A note', 'usr_maya'); await until(h, j.id, 'waiting_for_answers');
    clock += 120_000;
    expect(h.context(j.id).budget.remainingActiveMs()).toBe(45000);
    h.answer(j.id, { justBuildIt: true }); await until(h, j.id, 'checking');
    expect(fixture.calls.map(c => c.purpose)).toEqual(['plan', 'build']);
    expect(fixture.calls[0].thinking).toBe('low');
    expect(payloads[1].request).toContain('For whom? → Prospects');
    expect(h.context(j.id).budget.snapshot().userWaitMs).toBe(120000);
  });
  it('builds and saves a plan with an outline and a decline', async () => {
    const { h, fixture } = setup([ok({ ...plan(), decline: { reason: 'Not declined.' } }), ok(build())]);
    const j = h.start('create', 'A note', 'usr_maya'); await until(h, j.id, 'checking'); ready(h, j.id);
    const job = h.get(j.id);
    expect(JSON.parse(job.result!)).toMatchObject({ appId: expect.any(String), pieceIds: ['note'] });
    expect(JSON.parse(job.meta).aliasFixes).toEqual([{ where: 'decline', before: 'Not declined.', after: '', rule: 'decline with work' }]);
    expect(fixture.calls.map(c => c.purpose)).toEqual(['plan', 'build']);
  });
  it.each(['', ' \t '])('drops a blank decline reason %j and repairs an empty outline', async reason => {
    const { h, fixture } = setup([ok({ ...plan(), outline: [], decline: { reason } }), ok(plan()), ok(build())]);
    const j = h.start('create', 'A note', 'usr_maya'); await until(h, j.id, 'checking'); ready(h, j.id);
    const meta = JSON.parse(h.get(j.id).meta);
    expect(meta.aliasFixes).toEqual([{ where: 'decline', before: reason, after: '', rule: 'decline with work' }]);
    expect(meta.problems[0].problems).toEqual([expect.stringContaining('outline: list at least one piece')]);
    expect(fixture.calls.map(c => c.purpose)).toEqual(['plan', 'repair', 'build']);
  });
  it('finishes a decline without building or saving', async () => {
    const p = plan(); p.outline = []; p.decline = { reason: 'Cannot send messages', alternative: 'Build a checklist' };
    const { h, fixture, db } = setup([ok(p)]);
    const j = h.start('create', 'Send messages', 'usr_maya'); await until(h, j.id, 'done');
    expect(fixture.calls).toHaveLength(1); expect(JSON.parse(h.get(j.id).result!).decline).toEqual(p.decline);
    expect(db.prepare('SELECT COUNT(*) FROM versions').pluck().get()).toBe(0);
  });

  it('plans again once with the answers when the first plan only asks questions', async () => {
    const first = { ...plan(), outline: [], questions: [{ id: 'audience', header: 'Audience', question: 'Who will see this?', options: [{ label: 'Harmony', description: 'Only Harmony staff open it.' }, { label: 'Prospects', description: 'Shared with people outside Harmony.' }], guess: 0 }] };
    const payloads: any[] = [];
    const answers = [first, plan(), build()];
    const { h, fixture } = setup([], {}, (i, req) => { payloads.push(req.payload); return ok(answers[i]); });
    const j = h.start('create', 'Ask who will see the note before planning', 'usr_maya');
    await until(h, j.id, 'waiting_for_answers');
    expect(fixture.calls.map(c => c.purpose)).toEqual(['plan']);
    h.answer(j.id, { answers: { audience: 1 } });
    await until(h, j.id, 'checking'); ready(h, j.id);
    expect(fixture.calls.map(c => c.purpose)).toEqual(['plan', 'plan', 'build']);
    for (const payload of payloads.slice(1)) expect(payload.request).toContain('Who will see this? → Prospects');
    expect(JSON.parse(h.get(j.id).budget).repairsUsed).toBe(0);
  });

  it('keeps referenced formulas and drops unreferenced formulas and pieces outside the outline', async () => {
    const p = plan(), b = build();
    p.outline[0].kind = 'result';
    b.pieces = [{ id: 'extra', kind: 'number', size: 'small', title: 'Extra', label: 'Extra', logic: 'unused' },
      { id: 'note', kind: 'result', size: 'full', title: 'Total', logic: 'total', assumptions: ['Count {logic:count}'] }];
    b.logic = ['total', 'unused', 'count'].map(id => ({ id, body: 'return 1;', returns: 'number' as const }));
    const { h, fixture } = setup([ok(p), ok(b)]);
    const j = h.start('create', 'A total', 'usr_maya'); await until(h, j.id, 'checking');
    const pending = h.context(j.id).pending!;
    expect(pending.spec.pieces.map(piece => piece.id)).toEqual(['note']);
    expect(pending.spec.logic.map(({ id, examples }) => ({ id, examples }))).toEqual([{ id: 'total', examples: [] }, { id: 'count', examples: [] }]);
    expect(JSON.parse(h.get(j.id).meta).aliasFixes).toEqual([
      { where: 'pieces.0', before: 'extra', after: '', rule: 'dropped piece outside plan outline' },
      { where: 'logic.0', before: 'total', after: 'total', rule: 'accepted referenced unplanned logic' },
      { where: 'logic.1', before: 'unused', after: '', rule: 'dropped unreferenced unplanned logic' },
      { where: 'logic.2', before: 'count', after: 'count', rule: 'accepted referenced unplanned logic' },
    ]);
    expect(fixture.calls.map(c => c.purpose)).toEqual(['plan', 'build']);
  });
  it('repairs a preview crash, invalidates the old preview, and saves only after ready', async () => {
    const corrected = build(); corrected.title = 'Fixed note';
    const { h, db, fixture } = setup([ok(plan()), ok(build()), ok(corrected)]);
    const j = h.start('create', 'A note', 'usr_maya'); await until(h, j.id, 'checking');
    const old = h.context(j.id).pending!.id;
    expect(db.prepare('SELECT COUNT(*) FROM versions').pluck().get()).toBe(0);
    h.preview(j.id, old, false, 'render crashed', 'note');
    await vi.waitFor(() => expect(h.context(j.id).pending?.id).toBeDefined());
    expect(h.context(j.id).pending!.id).not.toBe(old);
    expect(() => h.preview(j.id, old, true)).toThrow(/no longer current/);
    expect(db.prepare('SELECT COUNT(*) FROM versions').pluck().get()).toBe(0);
    ready(h, j.id); expect(h.get(j.id).state).toBe('done');
    const v = db.prepare('SELECT * FROM versions').get() as any;
    expect(v.health).toBe('ok'); expect(v.kind).toBe('generate'); expect(JSON.parse(v.meta).budget.repairsUsed).toBe(1);
    expect(JSON.parse(v.spec).title).toBe('Fixed note'); expect(fixture.calls.at(-1)?.purpose).toBe('repair');
  });
  it.each(['invented', 'invented with an identical repair', 'supplied rows', 'expected number in request'])(
    'handles a repeated fixed-example mismatch from %s', async source => {
      const p = plan(), b = build();
      const row = { amount: 4 };
      const supplied = source === 'supplied rows';
      // Only an expected value the person wrote is protected; one the planner worked out from their rows can be dropped (10 Dec).
      const fixed = source === 'expected number in request';
      const context = { inputs: { n: 4 }, rows: supplied ? { invoices: [row] } : {} };
      p.formulas = [{ id: 'total', inPlainWords: 'Double the input.', examples: [
        { ctx: JSON.stringify(context), expect: '12' },
        { ctx: '{"inputs":{"n":5}}', expect: '10' },
      ] }];
      p.outline.push({ id: 'entry', kind: 'inputs', size: 'medium', does: 'Provide the number' });
      b.pieces.push({ id: 'entry', kind: 'inputs', size: 'medium', title: 'Number to double',
        fields: [{ id: 'n', label: 'Number', type: 'number', initial: 0 }] });
      b.logic = [{ id: 'total', body: 'return (ctx.inputs.n ?? 0) * 2;', returns: 'number' }];
      if (supplied) {
        b.collections = [{ id: 'invoices', label: 'Invoices', sampleRows: 0, fields: [{ id: 'amount', label: 'Amount', type: 'number' }] }];
        b.sample = [{ collection: 'invoices', provided: true, rows: [JSON.stringify(row)] }];
      }
      const repair = source === 'invented' ? { ...b, note: "The plan's first example gave the wrong total." } : b;
      const payloads: PromptParts[] = [];
      const { db, h, fixture } = setup([], {}, (i, call) => { payloads.push(call.payload as PromptParts); return ok([p, b, repair][i]); });
      const request = source === 'expected number in request' ? 'Double the input. The example should return $12.00.' : 'Double the input. Handle amounts up to 120.';
      const j = h.start('create', request, 'usr_maya');
      const preview = async () => {
        await until(h, j.id, 'checking');
        const pending = h.context(j.id).pending!;
        const problems = checkLogicExamples(pending.spec.logic, { total: ctx => (ctx.inputs.n ?? 0) * 2 },
          { inputs: { n: 0 }, rows: pending.rows, today: '2026-12-04' });
        h.preview(j.id, pending.id, !problems.length, problems.join('\n') || undefined);
        return pending;
      };
      const first = await preview();
      const second = await preview();
      expect(second.id).not.toBe(first.id);
      expect(payloads[2].request).toContain(`Example inputs: ${JSON.stringify(context)}. Plan expected: 12. Formula returned: 8.`);
      expect(payloads[2].request).toContain("If the plan's expected value is wrong for these inputs, keep the formula and say so in the note; otherwise fix the formula.");
      if (fixed) {
        await until(h, j.id, 'failed');
        expect(db.prepare('SELECT COUNT(*) FROM versions').pluck().get()).toBe(0);
        expect(JSON.parse(h.get(j.id).meta).aliasFixes).toEqual([]);
      } else {
        const third = await preview();
        expect(third.id).not.toBe(second.id);
        await until(h, j.id, 'done');
        const job = h.get(j.id);
        const version = getVersion(db, JSON.parse(job.result!).versionId)!;
        expect(JSON.parse(version.spec).logic).toEqual([{ ...b.logic[0], examples: [{ ctx: { inputs: { n: 5 } }, expect: 10 }] }]);
        expect(JSON.parse(job.meta).aliasFixes).toEqual([expect.objectContaining({ where: 'logic.total.examples.0', rule: 'plan example disagreed' })]);
      }
      expect(fixture.calls.map(call => call.purpose)).toEqual(['plan', 'build', 'repair']);
      expect(h.get(j.id).meta).not.toContain('Formula returned');
    },
  );
  it("tells the repair to load the person's values when their example reads made-up rows", async () => {
    const p = plan(), b = build();
    p.formulas = [{ id: 'total', inPlainWords: 'Net over budget across lines.', examples: [{ ctx: '{}', expect: '55' }] }];
    b.collections = [{ id: 'lines', label: 'Lines', sampleRows: 0, fields: [{ id: 'over', label: 'Over budget', type: 'number' }] }];
    b.sample = [{ collection: 'lines', rows: [JSON.stringify({ over: 1 }), JSON.stringify({ over: 2 })] }];
    b.logic = [{ id: 'total', body: 'return (ctx.rows.lines ?? []).reduce((s, r) => s + (r.over ?? 0), 0);', returns: 'number' }];
    const payloads: PromptParts[] = [];
    const { h } = setup([], {}, (i, call) => { payloads.push(call.payload as PromptParts); return ok([p, b, b][i]); });
    const j = h.start('create', 'Budget vs actual: postage 400 vs 460, labels 90 vs 85. Net over budget should be 55.', 'usr_maya');
    await until(h, j.id, 'checking');
    const pending = h.context(j.id).pending!;
    const sum = (ctx: any) => (ctx.rows.lines ?? []).reduce((s: number, r: any) => s + (r.over ?? 0), 0);
    const problems = checkLogicExamples(pending.spec.logic, { total: sum }, { inputs: {}, rows: pending.rows, today: '2026-12-04' });
    expect(problems.join(' ')).toContain('fixed expected');
    h.preview(j.id, pending.id, false, problems.join('\n'));
    await vi.waitFor(() => expect(payloads.length).toBe(3));
    expect(payloads[2].request).toContain('the rows in "lines" are made up');
    expect(payloads[2].request).toContain('provided: true');
  });
  it('a row edit drops worked examples that were worked out on the old rows (10 Dec)', async () => {
    const p = plan(), b = build();
    p.formulas = [{ id: 'total', inPlainWords: 'Sum the amounts.', examples: [{ ctx: '{}', expect: '3' }, { ctx: '{"rows":{"lines":[{"amount":5}]}}', expect: '5' }] }];
    b.collections = [{ id: 'lines', label: 'Lines', sampleRows: 0, fields: [{ id: 'amount', label: 'Amount', type: 'number' }] }];
    b.sample = [{ collection: 'lines', provided: true, rows: ['{"amount":1}', '{"amount":2}'] }];
    b.logic = [{ id: 'total', body: 'return (ctx.rows.lines ?? []).reduce((s, r) => s + (r.amount ?? 0), 0);', returns: 'number' }];
    const responses = [p, b, keeper(), editAnswer([{ op: 'set_rows', collection: 'lines', rows: ['{"_ref":0,"amount":1}', '{"_ref":1,"amount":2}', '{"amount":57}'] }])];
    const { h } = setup([], {}, (i) => ok(responses[i]));
    const sum = (ctx: any) => (ctx.rows.lines ?? []).reduce((s: number, r: any) => s + (r.amount ?? 0), 0);
    const j = h.start('create', 'Lines: 1 and 2. Show the total.', 'usr_maya');
    await until(h, j.id, 'checking');
    const first = h.context(j.id).pending!;
    expect(checkLogicExamples(first.spec.logic, { total: sum }, { inputs: {}, rows: first.rows, today: '2026-12-04' })).toEqual([]);
    ready(h, j.id);
    const change = h.start('change', 'add 57', 'usr_maya', JSON.parse(h.get(j.id).result!).appId);
    await until(h, change.id, 'checking');
    const pending = h.context(change.id).pending!;
    expect((pending.rows.lines as any[]).map(r => r.amount)).toEqual([1, 2, 57]);
    expect(pending.spec.logic[0].examples).toEqual([{ ctx: { rows: { lines: [{ amount: 5 }] } }, expect: 5 }]);
    expect(checkLogicExamples(pending.spec.logic, { total: sum }, { inputs: {}, rows: pending.rows, today: '2026-12-04' })).toEqual([]);
  });
  it('stops at two repairs and never saves an invalid result', async () => {
    const bad = build(); bad.pieces[0].id = 'wrong';
    const { h, fixture, db } = setup([ok(plan()), ok(bad), ok({ ...bad, title: 'First try' }), ok({ ...bad, title: 'Second try' }), ok(build())]);
    const j = h.start('create', 'A note', 'usr_maya'); await until(h, j.id, 'failed');
    expect(fixture.calls.map(c => c.purpose)).toEqual(['plan', 'build', 'repair', 'repair']);
    expect(db.prepare('SELECT COUNT(*) FROM versions').pluck().get()).toBe(0);
    // every round's check problems are kept in the job meta (design messages, for diagnosing failed runs)
    const meta = JSON.parse(db.prepare('SELECT meta FROM jobs WHERE id = ?').pluck().get(j.id) as string);
    expect(meta.problems.length).toBeGreaterThanOrEqual(3); expect(meta.problems[0].problems.join(' ')).toMatch(/outline/);
  });
  it.each(['schema', 'outline'])('stops after the first identical repair for a %s problem', async (failure) => {
    const bad = build();
    bad.pieces[0].id = failure === 'schema' ? 'Invalid ID' : 'wrong';
    const reordered = Object.fromEntries(Object.entries(bad).reverse());
    const { h, fixture, db } = setup([ok(plan()), ok(JSON.stringify(bad)), ok(JSON.stringify(reordered, null, 2)), ok(build())]);
    const j = h.start('create', 'A note', 'usr_maya'); await until(h, j.id, 'failed');
    expect(fixture.calls.map(c => c.purpose)).toEqual(['plan', 'build', 'repair']);
    expect(db.prepare('SELECT COUNT(*) FROM versions').pluck().get()).toBe(0);
    expect(JSON.parse(h.get(j.id).meta).problems).toEqual([
      { stage: 'build', problems: [expect.stringContaining(failure === 'schema' ? 'pieces.0.id' : 'outline')] },
      { stage: 'final', problems: ['The repair returned the same answer as the previous call'] },
    ]);
  });
  it('records a stage TypeError in metadata and keeps the failure message friendly', async () => {
    const { h, fixture } = setup([ok(plan()), ok(build())]);
    const message = 'Unexpected validation failure '.repeat(10);
    vi.spyOn(h, 'checked').mockRejectedValueOnce(new TypeError(message));
    const j = h.start('create', 'A note', 'usr_maya'); await until(h, j.id, 'failed');
    const job = h.get(j.id);
    expect(JSON.parse(job.meta).problems).toEqual([{ stage: 'final', problems: [`TypeError: ${message.slice(0, 200)}`] }]);
    expect(job.error).toBe(CREATE_FAILURE);
    expect(fixture.calls.map(c => c.purpose)).toEqual(['plan', 'build']);
  });
  it('retries an unexplained provider error once (decision E: busy or down), then gives up', async () => {
    const down: FixtureStep = { kind: 'error_known_usage', errorCode: 'provider_error', usage };
    const { h, fixture } = setup([down, ok(plan()), ok(build())], { backoffMs: 1 });
    const j = h.start('create', 'A note', 'usr_maya'); await until(h, j.id, 'checking'); expect(fixture.calls).toHaveLength(3);
    const twice = setup([down, down, ok(plan())], { backoffMs: 1 });
    const y = twice.h.start('create', 'A note', 'usr_maya'); await until(twice.h, y.id, 'failed'); expect(twice.fixture.calls).toHaveLength(2);
  });
  it('does not begin a repair whose last measured call duration exceeds remaining time', async () => {
    let clock = 0; const bad = build(); bad.pieces[0].id = 'wrong';
    const { h, fixture } = setup([], { budget: { clockMs: () => clock } }, i => { if (i === 1) clock = 29000; return ok(i === 0 ? plan() : bad); });
    const j = h.start('create', 'A note', 'usr_maya'); await until(h, j.id, 'failed'); expect(fixture.calls).toHaveLength(2);
  });
  it('aborts a hung provider at the deadline and never counts a timeout as success', async () => {
    const { h, fixture, db } = setup([{ kind: 'hung', ignoreAbort: true }], { budget: { activeLimitMs: 25 } });
    const j = h.start('create', 'A note', 'usr_maya'); await until(h, j.id, 'failed');
    expect(fixture.calls[0].aborted).toBe(true); expect(db.prepare('SELECT COUNT(*) FROM versions').pluck().get()).toBe(0);
  });
  it('fails a preview after ten seconds (shortened only for this test)', async () => {
    const { h, db } = setup([ok(plan()), ok(build())], { previewTimeoutMs: 20 });
    const j = h.start('create', 'A note', 'usr_maya'); await until(h, j.id, 'failed');
    expect(h.get(j.id).pending_revision).toBeNull(); expect(db.prepare('SELECT COUNT(*) FROM versions').pluck().get()).toBe(0);
  });
  it('writes three custom pieces concurrently and uses medium thinking', async () => {
    const p = plan(), b = build();
    p.outline = [1, 2, 3].map(i => ({ id: `custom_${i}`, kind: 'custom', size: 'medium', does: 'a counter' }));
    p.custom = p.outline.map(o => ({ id: o.id, purpose: 'a counter' }));
    b.pieces = p.outline.map(o => ({ id: o.id, kind: 'custom', size: 'medium', title: 'Counter', purpose: 'a counter' }));
    const { h, fixture } = setup([ok(p), ok(b), ...[1, 2, 3].map(() => ({ ...ok({ code: 'function Piece() { return <div>Counter</div>; }' }), delayMs: 30 } as FixtureStep))]);
    const j = h.start('create', 'Counters', 'usr_maya');
    await vi.waitFor(() => expect(fixture.calls).toHaveLength(5), { interval: 2 });
    expect(h.get(j.id).pending_revision).toBeNull();
    expect(fixture.calls.slice(2).every(c => c.purpose === 'custom_piece' && c.thinking === 'medium')).toBe(true);
    await until(h, j.id, 'checking'); expect(Object.keys(h.context(j.id).pending!.spec.custom)).toHaveLength(3);
  });
  it.each([[13_300, 13_700], [13_700, 13_300]])('overlaps a %i ms build and a %i ms custom writer', async (buildMs, customMs) => {
    vi.useFakeTimers();
    const p = plan(), b = build();
    const piece = { id: 'summary', purpose: 'Count the notes' };
    p.outline = [{ id: piece.id, kind: 'custom', size: 'full', does: piece.purpose }]; p.custom = [piece];
    p.dataShape = { collections: [{ id: 'notes', fields: [{ id: 'text', type: 'text' }] }], inputs: [] };
    b.pieces = [{ ...piece, kind: 'custom', size: 'full', title: 'Note count' }];
    b.collections = [{ id: 'notes', label: 'Notes', fields: [{ id: 'text', label: 'Text', type: 'text' }], sampleRows: 0 }];
    const start = Date.now(), starts: [string, number][] = [];
    const steps = [
      { ...ok(p), delayMs: 3_000 }, { ...ok(b), delayMs: buildMs },
      { ...ok({ code: 'function Piece({ ctx }) { return <div>{ctx.rows.notes.length}</div>; }' }), delayMs: customMs },
    ];
    const { h } = setup([], { budget: { clockMs: Date.now } }, (i, request) => {
      starts.push([request.purpose, Date.now() - start]);
      if (request.purpose === 'custom_piece') expect(request.payload).toMatchObject({ untrusted: { source: 'your_plan', plan: { dataShape: p.dataShape } } });
      return steps[i];
    });
    const j = h.start('create', piece.purpose, 'usr_maya');
    const elapsed = 3_000 + Math.max(buildMs, customMs);
    await vi.advanceTimersByTimeAsync(elapsed - 1);
    expect(starts).toEqual([['plan', 0], ['build', 3_000], ['custom_piece', 3_000]]);
    expect(h.get(j.id).state).toBe('writing_custom');
    await vi.advanceTimersByTimeAsync(1);
    const job = h.get(j.id);
    expect(job.state).toBe('checking');
    expect(JSON.parse(job.budget).activeMs).toBe(elapsed);
    expect(JSON.parse(job.meta).timings).toEqual([{ stage: 'plan', ms: 3_000 }, { stage: 'build', ms: buildMs }, { stage: 'custom', ms: customMs }]);
    await until(h, j.id, 'checking'); ready(h, j.id);
    expect(h.get(j.id).state).toBe('done');
  });
  it('cancellation aborts work and a clean explicit retry gets a new budget', async () => {
    const { h, fixture } = setup([{ kind: 'hung', ignoreAbort: false }, ok(plan()), ok(build())]);
    const j = h.start('create', 'A note', 'usr_maya');
    await vi.waitFor(() => expect(fixture.calls).toHaveLength(1)); h.cancel(j.id);
    expect(fixture.calls[0].aborted).toBe(true); expect(h.get(j.id).state).toBe('cancelled');
    const next = h.start('create', h.get(j.id).request, 'usr_maya'); await until(h, next.id, 'checking');
    expect(next.id).not.toBe(j.id); expect(h.context(next.id).budget.snapshot().attemptsUsed).toBe(2);
  });
});

describe('guarded build seeds', () => {
  function seededBuild() {
    const b = build();
    b.collections = [{ id: 'tasks', label: 'Tasks', sampleRows: 4, fields: [
      { id: 'task', label: 'Task', type: 'text' }, { id: 'person', label: 'Person', type: 'person' },
      { id: 'patient', label: 'Patient', type: 'text', patientDetail: true },
    ] }];
    b.sample = [{ collection: 'tasks', rows: ['not JSON', ...['Call clinic', 'Check mapping', 'Book training'].map(task => JSON.stringify({ task, person: 'MODEL_PERSON', patient: 'MODEL_PATIENT' }))] }];
    return b;
  }
  it('guards parsed seeds before preview, saves identical rows and stores only the report in metadata', async () => {
    const b = seededBuild();
    const { h, db } = setup([ok(plan()), ok(b)]);
    const j = h.start('create', 'A tracker', 'usr_maya'); await until(h, j.id, 'checking');
    const pending = h.context(j.id).pending!;
    expect(pending.rows.tasks).toHaveLength(3);
    expect(pending.rows.tasks[0]).toMatchObject({ task: 'Call clinic', patient: expect.stringMatching(/^DEMO /) });
    expect(pending.rows.tasks[0].person).not.toBe('MODEL_PERSON');
    expect(JSON.parse(h.get(j.id).meta).seedReport).toEqual([{ collection: 'tasks', used: 'seed' }]);
    const rows = pending.rows.tasks;
    ready(h, j.id);
    expect((db.prepare('SELECT row FROM app_data ORDER BY rowid').all() as { row: string }[]).map(r => JSON.parse(r.row))).toEqual(rows);
    const meta = JSON.parse(db.prepare('SELECT meta FROM versions').pluck().get() as string);
    expect(meta.seedReport).toEqual([{ collection: 'tasks', used: 'seed' }]);
    expect(JSON.stringify([meta, JSON.parse(h.get(j.id).meta)])).not.toMatch(/Call clinic|MODEL_PERSON|MODEL_PATIENT/);
  });
  it.each(['bad JSON', JSON.stringify({ task: 'Call Mrs. Alvarez' })])('falls back safely for invalid or unsafe seeds: %s', async row => {
    const b = seededBuild(); b.sample[0].rows = [row, row, row];
    const { h } = setup([ok(plan()), ok(b)]);
    const j = h.start('create', 'A tracker', 'usr_maya'); await until(h, j.id, 'checking');
    expect(JSON.parse(h.get(j.id).meta).seedReport[0].used).toBe('generator');
    expect(h.context(j.id).pending!.rows).toEqual(sampleRows(fromBuild(b, plan(), {}), j.id));
  });
  it('uses the repaired build seeds, and retains the report if a preview fails', async () => {
    const b = seededBuild(), repaired = seededBuild();
    repaired.sample[0].rows = Array.from({ length: 3 }, (_, i) => JSON.stringify({ task: i ? `Repaired task ${i + 1}` : 'Repaired task' }));
    const { h } = setup([ok(plan()), ok(b), ok(repaired)]);
    const j = h.start('create', 'A tracker', 'usr_maya'); await until(h, j.id, 'checking');
    const old = h.context(j.id).pending!.id;
    h.preview(j.id, old, false, 'crashed');
    await vi.waitFor(() => expect(h.context(j.id).pending?.id).toBeDefined());
    expect(h.context(j.id).pending!.rows.tasks[0].task).toBe('Repaired task');
    h.cancel(j.id);
    expect(JSON.parse(h.get(j.id).meta).seedReport).toEqual([{ collection: 'tasks', used: 'seed' }]);
  });
  it('generates new edit collections while preserving existing seed rows', async () => {
    const b = seededBuild();
    const { h, db } = setup([ok(plan()), ok(b), ok(keeper()), ok(editAnswer([{ op: 'set_collection', collection: { id: 'notes', label: 'Notes', sampleRows: 4, fields: [{ id: 'note', label: 'Note', type: 'text' }] } }]))]);
    const j = h.start('create', 'A tracker', 'usr_maya'); await until(h, j.id, 'checking');
    const existing = h.context(j.id).pending!.rows.tasks;
    ready(h, j.id);
    const appId = JSON.parse(h.get(j.id).result!).appId;
    const change = h.start('change', 'Add notes', 'usr_maya', appId); await until(h, change.id, 'checking');
    const pending = h.context(change.id).pending!;
    expect(pending.rows.tasks).toHaveLength(existing.length);
    expect(pending.rows.tasks).toEqual(expect.arrayContaining(existing));
    expect(pending.rows.notes).toEqual(sampleRows(pending.spec, appId).notes);
    expect(pending.rows.notes).toHaveLength(4);
    ready(h, change.id);
    expect(db.prepare("SELECT COUNT(*) FROM app_data WHERE app_id = ? AND collection = 'tasks'").pluck().get(appId)).toBe(3);
    expect(JSON.parse(h.get(change.id).meta).seedReport).toEqual([]);
  });

  it.each([undefined, { implementation: false, sales: true }, { implementation: true }])(
    'sends capped, masked draft examples and gates saved values by group (%j)', async policy => {
      const b = seededBuild();
      b.collections[0].fields.push({ id: 'details', label: 'Details', type: 'longtext' });
      const details = 'Sample task details '.repeat(12);
      b.sample[0].rows = Array.from({ length: 10 }, (_, i) => JSON.stringify({ task: `Invented task ${i}`, details }));
      const payloads: PromptParts[] = [];
      const responses = [plan(), b, keeper({ type: 'question' }), { ...edit(), note: 'The draft has 10 sample rows.' }];
      const { db, h } = setup([], {}, (i, call) => {
        payloads.push(call.payload as PromptParts);
        return ok(responses[i]);
      });
      if (policy) db.prepare("INSERT INTO settings VALUES ('ai_may_see_app_data', ?)").run(JSON.stringify(policy));
      const build = h.start('create', 'A tracker', 'usr_maya');
      await until(h, build.id, 'checking');
      const { patient, person } = h.context(build.id).pending!.rows.tasks[0];
      ready(h, build.id);
      const { appId } = JSON.parse(h.get(build.id).result!);
      const insert = db.prepare("INSERT INTO app_data (id, app_id, collection, row, created_at, updated_at) VALUES (?, ?, 'tasks', ?, ?, ?)");
      for (let i = 0; i < 7; i++) insert.run(`live_${i}`, appId, JSON.stringify({ task: `SAVED_TASK_${i}`, patient: 'SAVED_PATIENT', person: 'SAVED_PERSON' }), now(), now());
      const question = h.start('change', 'How many rows are there?', 'usr_maya', appId);
      await until(h, question.id, 'done');
      expect(payloads[3].request).toContain('sampleExamples are made-up draft examples');
      const shape = payloads[3].untrusted!.data_shape as Record<string, unknown>[];
      expect(shape[0]).toMatchObject({ sampleRows: 10, realRows: 7,
        sampleExamples: Array.from({ length: 5 }, (_, i) => ({ task: `Invented task ${i}`, details: details.slice(0, 120), patient: '[sample person]', person: '[sample person]' })) });
      expect(JSON.stringify(payloads)).not.toMatch(/SAVED_PATIENT|SAVED_PERSON/);
      expect(JSON.stringify(shape)).not.toContain(patient);
      expect(JSON.stringify(shape)).not.toContain(person);
      if (policy?.implementation) {
        expect(shape[0].realExamples).toEqual(Array.from({ length: 5 }, (_, i) => ({ task: `SAVED_TASK_${i}`, patient: '[redacted]', person: '[redacted]' })));
      } else {
        expect(shape[0]).not.toHaveProperty('realExamples');
        expect(JSON.stringify(payloads)).not.toContain('SAVED_TASK_');
      }
    });

  it('fills newly added fields on invented draft rows in place and leaves real rows alone', async () => {
    const b = seededBuild();
    const collection = { ...b.collections[0], sampleRows: 1, fields: [...b.collections[0].fields,
      { id: 'amount', label: 'Amount', type: 'money' }, { id: 'account', label: 'Account', type: 'text', sampleHint: 'customer' }] };
    const { h, db } = setup([ok(plan()), ok(b), ok(keeper()), ok(editAnswer([{ op: 'set_collection', collection }]))]);
    const build = h.start('create', 'A tracker', 'usr_maya');
    await until(h, build.id, 'checking'); ready(h, build.id);
    const { appId } = JSON.parse(h.get(build.id).result!);
    db.prepare("INSERT INTO app_data (id, app_id, collection, row, created_at, updated_at) VALUES ('live_task', ?, 'tasks', ?, ?, ?)")
      .run(appId, '{"task":"Saved task"}', now(), now());
    const read = () => db.prepare('SELECT id, rev, row FROM app_data WHERE is_sample = 1 ORDER BY id').all() as { id: string; rev: number; row: string }[];
    const before = read();
    const change = h.start('change', 'Add amount and account fields', 'usr_maya', appId);
    await until(h, change.id, 'checking');
    const preview = h.context(change.id).pending!.rows.tasks;
    expect(preview).toEqual(before.map(({ row }) => ({ ...JSON.parse(row), amount: expect.any(Number), account: expect.stringMatching(/Medical|Infusion|Respiratory/) })));
    expect(read()).toEqual(before);
    ready(h, change.id);
    expect(read()).toEqual(before.map(({ id, rev }, i) => ({ id, rev: rev + 1, row: JSON.stringify(preview[i]) })));
    expect(db.prepare("SELECT row FROM app_data WHERE id = 'live_task'").pluck().get()).toBe('{"task":"Saved task"}');
  });

  it('rolls back field fills and the design if a sample row changes during preview', async () => {
    const b = seededBuild();
    const collection = { ...b.collections[0], fields: [...b.collections[0].fields, { id: 'amount', label: 'Amount', type: 'money' }] };
    const { h, db } = setup([ok(plan()), ok(b), ok(keeper()), ok(editAnswer([{ op: 'set_collection', collection }]))]);
    const build = h.start('create', 'A tracker', 'usr_maya');
    await until(h, build.id, 'checking'); ready(h, build.id);
    const { appId } = JSON.parse(h.get(build.id).result!);
    const change = h.start('change', 'Add amount', 'usr_maya', appId);
    await until(h, change.id, 'checking');
    db.prepare('UPDATE app_data SET row = ?, rev = rev + 1, provided = 1 WHERE id = (SELECT MAX(id) FROM app_data)').run('{"task":"Concurrent edit"}');
    expect(() => ready(h, change.id)).toThrow('The draft rows changed while this was building.');
    expect(h.get(change.id).state).toBe('failed');
    expect(db.prepare('SELECT COUNT(*) FROM versions').pluck().get()).toBe(1);
    expect(db.prepare('SELECT row FROM app_data ORDER BY id').pluck().all().map(row => JSON.parse(row as string).task))
      .toEqual(['Call clinic', 'Check mapping', 'Concurrent edit']);
    expect(db.prepare("SELECT COUNT(*) FROM app_data WHERE json_type(row, '$.amount') IS NOT NULL").pluck().get()).toBe(0);
  });

  it('keeps new fields blank on supplied draft rows until set_rows fills them', async () => {
    const b = seededBuild();
    b.sample = [{ collection: 'tasks', provided: true, rows: ['{"task":"MY_SUPPLIED_TASK"}'] }];
    const collection = { ...b.collections[0], fields: [...b.collections[0].fields, { id: 'amount', label: 'Amount', type: 'money' }] };
    const payloads: PromptParts[] = [];
    const responses = [plan(), b, keeper(), editAnswer([{ op: 'set_collection', collection }]), keeper(),
      editAnswer([{ op: 'set_rows', collection: 'tasks', rows: ['{"task":"MY_SUPPLIED_TASK","amount":80}'] }])];
    const { h, db } = setup([], {}, (i, call) => { payloads.push(call.payload as PromptParts); return ok(responses[i]); });
    const build = h.start('create', 'A tracker', 'usr_maya');
    await until(h, build.id, 'checking'); ready(h, build.id);
    const { appId } = JSON.parse(h.get(build.id).result!);
    const change = h.start('change', 'Add an amount field', 'usr_maya', appId);
    await until(h, change.id, 'checking');
    expect(payloads[3].untrusted!.data_shape).toEqual([expect.objectContaining({ sampleRows: 1, sampleExamples: [],
      providedRows: 1, providedExamples: [expect.objectContaining({ _ref: 0, task: 'MY_SUPPLIED_TASK' })] })]);
    expect(h.context(change.id).pending!.rows.tasks[0]).not.toHaveProperty('amount');
    ready(h, change.id);
    const stored = () => JSON.parse(db.prepare('SELECT row FROM app_data').pluck().get() as string);
    expect(stored()).not.toHaveProperty('amount');
    const fill = h.start('change', 'Set the amount to 80 on my row', 'usr_maya', appId);
    await until(h, fill.id, 'checking'); ready(h, fill.id);
    expect(stored()).toMatchObject({ task: 'MY_SUPPLIED_TASK', amount: 80 });
  });

  it('add_rows appends to made-up sample rows instead of replacing them (10 Dec)', async () => {
    const b = seededBuild();
    const responses = [plan(), b, keeper(), editAnswer([{ op: 'add_rows', collection: 'tasks', rows: ['{"task":"DEMO Willow intake"}'] }])];
    const { h } = setup([], {}, (i) => ok(responses[i]));
    const build = h.start('create', 'A tracker', 'usr_maya');
    await until(h, build.id, 'checking'); ready(h, build.id);
    const change = h.start('change', 'add DEMO Willow intake', 'usr_maya', JSON.parse(h.get(build.id).result!).appId);
    await until(h, change.id, 'checking');
    const tasks = (h.context(change.id).pending!.rows.tasks as any[]).map(r => r.task);
    expect(tasks.at(-1)).toBe('DEMO Willow intake');
    expect(tasks.slice(0, -1)).toEqual(expect.arrayContaining(['Call clinic', 'Check mapping', 'Book training']));
    expect(tasks.length).toBeGreaterThanOrEqual(4);
  });

  it('masks sensitive values on the person’s rows and restores them by _ref when the edit re-sends the list', async () => {
    const b = seededBuild();
    b.sample = [{ collection: 'tasks', provided: true, rows: ['{"task":"Call back","person":"Priya"}', '{"task":"Send fax","person":"Omar"}'] }];
    const payloads: PromptParts[] = [];
    // Drop the first row, change the second, add a new one; the model only ever saw "[kept]".
    const rows = ['{"_ref":1,"task":"Send fax today","person":"[kept]"}', '{"task":"New row","person":"[kept]"}'];
    const responses = [plan(), b, keeper(), editAnswer([{ op: 'set_rows', collection: 'tasks', rows }])];
    const { h } = setup([], {}, (i, call) => { payloads.push(call.payload as PromptParts); return ok(responses[i]); });
    const build = h.start('create', 'A tracker', 'usr_maya');
    await until(h, build.id, 'checking'); ready(h, build.id);
    const change = h.start('change', 'Call back is done, drop it; send fax is today; add a new row', 'usr_maya', JSON.parse(h.get(build.id).result!).appId);
    await until(h, change.id, 'checking');
    const shape = (payloads[3].untrusted!.data_shape as any[])[0];
    expect(shape.providedRows).toBe(2);
    expect(shape.providedExamples.map((r: any) => [r._ref, r.task, r.person])).toEqual([[0, 'Call back', '[kept]'], [1, 'Send fax', '[kept]']]);
    expect(JSON.stringify(payloads[3].untrusted)).not.toMatch(/Priya|Omar/);
    // Draft person fields always hold made-up directory people (the seed guard), never "[kept]" or a real name.
    const pending = h.context(change.id).pending!.rows.tasks as any[];
    expect(pending.map(r => r.task)).toEqual(['Send fax today', 'New row']);
    expect(JSON.stringify(pending)).not.toMatch(/\[kept\]|Priya"|Omar/);
    expect(pending.some(r => '_ref' in r)).toBe(false);
  });

  it.each(['create', 'change'] as const)('shows the model’s sample disclosure in a successful %s reply', async kind => {
    const b = seededBuild();
    const note = 'The draft uses made-up sample rows. Paste yours to use them here.';
    const answer = kind === 'create' ? { ...b, note } : { ...editAnswer([{ op: 'set_collection', collection: b.collections[0] }]), note };
    const { h, db } = setup([ok(kind === 'create' ? plan() : keeper()), ok(answer)]);
    const appId = kind === 'change' ? storedApp(db).app.id : undefined;
    const j = h.start(kind, 'Set up a tracker using the rows from my list', 'usr_maya', appId);
    await until(h, j.id, 'checking'); ready(h, j.id);
    const version = getVersion(db, JSON.parse(h.get(j.id).result!).versionId)!;
    expect(version.summary).toBe(note);
    expect(JSON.parse(version.spec)).not.toHaveProperty('note');
    expect(db.prepare("SELECT text FROM messages WHERE role = 'amphion'").pluck().get()).toBe(note);
  });

  it('keeps exactly the supplied starting rows, with their order and duplicates', async () => {
    const b = seededBuild();
    const items = [{ task: 'Invoice B', amount: 80 }, { task: 'Invoice  A', amount: 120 }, { task: 'Invoice B', amount: 80 }];
    b.collections[0].fields.push({ id: 'amount', label: 'Amount', type: 'money' });
    b.sample = [{ collection: 'tasks', provided: true, rows: items.map(row => JSON.stringify(row)) }];
    const { h, db, fixture } = setup([ok(plan()), ok(b)]);
    const j = h.start('create', 'Track these invoices: Invoice B $80, Invoice  A $120, Invoice B $80', 'usr_maya');
    await until(h, j.id, 'checking');
    const rows = h.context(j.id).pending!.rows.tasks;
    expect(rows.map(({ task, amount }) => ({ task, amount }))).toEqual(items);
    expect(rows.every(row => typeof row.patient === 'string' && row.patient.startsWith('DEMO '))).toBe(true);
    ready(h, j.id);
    const saved = db.prepare('SELECT row, is_sample FROM app_data ORDER BY created_at, id').all() as { row: string; is_sample: number }[];
    expect(saved.map(r => JSON.parse(r.row))).toEqual(rows);
    expect(saved.map(r => r.is_sample)).toEqual([1, 1, 1]);
    expect(fixture.calls.map(call => call.purpose)).toEqual(['plan', 'build']);
  });

  it.each([false, true])('merges starting batches in order (supplied rows: %s)', async provided => {
    const b = seededBuild();
    const batch = (tasks: string[], supplied = false) => ({ collection: 'tasks', rows: tasks.map(task => JSON.stringify({ task })), provided: supplied });
    b.sample = provided ? [
      { collection: 'tasks', rows: ['{"wrong_field":"Discard this invented row"}'] },
      batch(['Invoice B', 'Invoice A'], true), batch(['Another invented row']), batch(['Invoice B'], true),
    ] : [batch(['Invoice B']), batch(['Invoice A']), batch(['Invoice C'])];
    const { h, db, fixture } = setup([ok(plan()), ok(b)]);
    const j = h.start('create', 'Build an invoice tracker', 'usr_maya');
    await until(h, j.id, 'checking'); ready(h, j.id);
    const saved = db.prepare('SELECT row, provided FROM app_data ORDER BY created_at, id').all() as { row: string; provided: number }[];
    expect(saved.map(({ row }) => JSON.parse(row).task)).toEqual(['Invoice B', 'Invoice A', provided ? 'Invoice B' : 'Invoice C']);
    expect(saved.map(row => row.provided)).toEqual(Array(3).fill(Number(provided)));
    expect(JSON.parse(h.get(j.id).meta).aliasFixes).toEqual([expect.objectContaining({ rule: 'merged sample batches' })]);
    expect(fixture.calls.map(call => call.purpose)).toEqual(['plan', 'build']);
  });

  it('versions committed row replacements, keeps identical rows as a no-op, and preserves an explicit clear', async () => {
    const b = seededBuild();
    const replace = (rows: unknown[]) => ok(edit([{ op: 'set_rows', collection: 'tasks', rows: rows.map(row => JSON.stringify(row)) }]));
    const { h, db } = setup([ok(plan()), ok(b), ok(keeper()), replace([{ task: 'New task' }]), ok(keeper()), replace([{ task: 'New task' }]),
      ok(keeper()), replace([]),
      ok(keeper()), ok(edit([{ op: 'set_title', title: 'Renamed' }]))]);
    const j = h.start('create', 'A tracker', 'usr_maya'); await until(h, j.id, 'checking'); ready(h, j.id);
    const { appId, versionId } = JSON.parse(h.get(j.id).result!);
    db.prepare("INSERT INTO app_data (id, app_id, collection, row, created_at, updated_at) VALUES ('row_live', ?, 'tasks', ?, ?, ?)")
      .run(appId, JSON.stringify({ task: 'Published task' }), now(), now());
    const saved = (sample: number) => (db.prepare('SELECT row FROM app_data WHERE app_id = ? AND is_sample = ? ORDER BY created_at, id')
      .pluck().all(appId, sample) as string[]).map(row => JSON.parse(row));
    const change = h.start('change', 'Replace the rows with New task', 'usr_maya', appId);
    await until(h, change.id, 'checking');
    expect(h.context(change.id).pending!.rows.tasks).toEqual([expect.objectContaining({ task: 'New task' })]);
    expect(saved(1)).toHaveLength(3);
    ready(h, change.id);
    expect(saved(1)).toEqual([expect.objectContaining({ task: 'New task' })]);
    const result = JSON.parse(h.get(change.id).result!);
    expect(result).toMatchObject({ appId, answer: 'Replaced 3 sample rows in Tasks with 1 row.' });
    expect(result.versionId).not.toBe(versionId);
    expect(getVersion(db, result.versionId)?.summary).toBe(result.answer);
    expect(db.prepare('SELECT draft_version_id FROM apps WHERE id = ?').pluck().get(appId)).toBe(result.versionId);
    const identical = h.start('change', 'Use the same row again', 'usr_maya', appId);
    await until(h, identical.id, 'done');
    expect(JSON.parse(h.get(identical.id).result!)).toMatchObject({ unchanged: true, answer: expect.stringContaining('Nothing changed') });
    expect(db.prepare('SELECT COUNT(*) FROM versions').pluck().get()).toBe(2);
    const clear = h.start('change', 'Clear the draft rows', 'usr_maya', appId); await until(h, clear.id, 'checking'); ready(h, clear.id);
    expect(JSON.parse(h.get(clear.id).result!).answer).toBe('Cleared 1 draft row from Tasks.');
    const rename = h.start('change', 'Rename the draft', 'usr_maya', appId); await until(h, rename.id, 'checking');
    expect(h.context(rename.id).pending!.rows.tasks).toEqual([]);
    ready(h, rename.id);
    expect(saved(1)).toEqual([]);
    expect(saved(0)).toEqual([{ task: 'Published task' }]);
  });

  it('keeps a concurrent draft-row edit made while the replacement was being previewed', async () => {
    const b = seededBuild();
    const answer = edit([{ op: 'set_title', title: 'Replaced' }, { op: 'set_rows', collection: 'tasks', rows: ['{"task":"Replacement"}'] }]);
    const { h, db } = setup([ok(plan()), ok(b), ok(keeper()), ok(answer)]);
    const first = h.start('create', 'A tracker', 'usr_maya'); await until(h, first.id, 'checking'); ready(h, first.id);
    const { appId } = JSON.parse(h.get(first.id).result!);
    const j = h.start('change', 'Rename the draft and replace its sample rows', 'usr_maya', appId);
    await until(h, j.id, 'checking');
    db.prepare('UPDATE app_data SET row = ?, rev = rev + 1 WHERE app_id = ? AND is_sample = 1').run('{"task":"Concurrent edit"}', appId);
    expect(() => ready(h, j.id)).toThrow('The draft rows changed while this was building.');
    expect(h.get(j.id).state).toBe('failed');
    expect(db.prepare('SELECT COUNT(*) FROM versions').pluck().get()).toBe(1);
    expect(db.prepare('SELECT DISTINCT row FROM app_data').pluck().all()).toEqual(['{"task":"Concurrent edit"}']);
  });

  it.each(['create', 'change'] as const)('repairs unknown row fields in a %s', async kind => {
    const b = seededBuild();
    const goodRows = [JSON.stringify({ task: 'Check mapping' })];
    const badRows = [JSON.stringify({ task: 'Check mapping', extra: 2 })];
    const answer = (rows: string[]) => kind === 'create'
      ? { ...b, sample: [{ collection: 'tasks', provided: true, rows }] }
      : edit([{ op: 'set_rows', collection: 'tasks', rows }]);
    const payloads: any[] = [];
    const outputs = [kind === 'create' ? plan() : keeper(), answer(badRows), answer(goodRows)];
    const { h, db, fixture } = setup([], {}, (i, req) => { payloads.push(req.payload); return ok(outputs[i]); });
    const app = kind === 'change' ? storedApp(db, fromBuild(b, plan(), {})).app : undefined;
    const j = h.start(kind, 'Use this row: Check mapping', 'usr_maya', app?.id);
    await until(h, j.id, 'checking');
    expect(fixture.calls.map(call => call.purpose)).toEqual([kind === 'create' ? 'plan' : 'keeper', 'build', 'repair']);
    expect(payloads[2].request).toContain(`${kind === 'create' ? 'sample' : 'ops'}.0.rows.0: unknown field "extra"`);
    expect(h.context(j.id).pending!.rows.tasks).toEqual([expect.objectContaining({ task: 'Check mapping' })]);
  });
});

describe('atomic changes and keeper', () => {
  it.each([
    [{ op: 'set_collection', collection: { id: 'notes', label: 'Notes', fields: [{ id: 'note', label: 'Note', type: 'text' }], sample: [] } }, 'ops.0.collection', 'sample'],
    [{ op: 'replace_piece', piece: { id: 'note', kind: 'text', size: 'full', title: 'Note' } }, 'ops.0.piece.markdown', 'expected string'],
  ] as const)('repairs invalid JSON-encoded edit objects at %j', async (op, path, problem) => {
    const payloads: any[] = [];
    const answers = [keeper(), editAnswer([op]), edit([{ op: 'set_title', title: 'Updated note' }])];
    const { h, db, fixture } = setup([], {}, (i, req) => { payloads.push(req.payload); return ok(answers[i]); });
    const { app } = storedApp(db);
    const j = h.start('change', 'Update this app', 'usr_maya', app.id);
    await until(h, j.id, 'checking'); ready(h, j.id);
    expect(fixture.calls.map(call => call.purpose)).toEqual(['keeper', 'build', 'repair']);
    expect(payloads[2].request).toContain(path);
    expect(payloads[2].request).toContain(problem);
  });

  it('applies edit operations even when the answer includes a decline', async () => {
    const answer = { ...edit([{ op: 'set_title', title: 'Updated note' }]), decline: { reason: 'The title can be changed.' } };
    const { h, db } = setup([ok(keeper()), ok(answer)]);
    const { app } = storedApp(db);
    const j = h.start('change', 'Rename the note', 'usr_maya', app.id);
    await until(h, j.id, 'checking'); ready(h, j.id);
    const job = h.get(j.id), version = getVersion(db, JSON.parse(job.result!).versionId)!;
    expect(JSON.parse(version.spec).title).toBe('Updated note');
    expect(JSON.parse(job.meta).aliasFixes).toEqual([{ where: 'decline', before: answer.decline.reason, after: '', rule: 'decline with work' }]);
  });
  it('fills in the missing purpose on a JSON-encoded custom piece and saves the edit', async () => {
    const piece = { id: 'summary', kind: 'custom', title: 'Weekly summary', size: 'medium' };
    const answer = { ...editAnswer([{ op: 'add_piece', piece, at: { position: 'top' } }]),
      custom: [{ id: piece.id, purpose: 'Show a summary for the week' }] };
    const { db, h, fixture } = setup([ok(keeper()), ok(answer), ok({ code: 'function Piece() { return <div>Summary</div>; }' })]);
    const { app } = storedApp(db);
    const j = h.start('change', 'Add a weekly summary', 'usr_maya', app.id);
    await until(h, j.id, 'checking'); ready(h, j.id);
    const job = h.get(j.id), version = getVersion(db, JSON.parse(job.result!).versionId)!;
    expect(JSON.parse(version.spec).pieces[0]).toMatchObject({ ...piece, purpose: piece.title });
    expect(JSON.parse(job.meta).aliasFixes).toEqual([{ where: 'ops.0.piece.purpose', before: '', after: piece.title, rule: 'custom purpose from title' }]);
    expect(fixture.calls.map(c => c.purpose)).toEqual(['keeper', 'build', 'custom_piece']);
  });
  it('requires one local match, tolerates only inter-token whitespace, and preserves examples', () => {
    expect(replaceOnce('return  1 + 2;', 'return 1+2;', 'return 4;')).toBe('return 4;');
    expect(() => replaceOnce('return 1;', 'return 2;', 'return 3;')).toThrow(/found 0/);
    expect(() => replaceOnce('x(); x();', 'x();', 'y();')).toThrow(/found 2/);
    expect(() => replaceOnce('return "a  b";', 'return "a b";', 'return 0;')).toThrow(/found 0/);
    const s = spec(); s.logic = [{ id: 'one', body: 'return 1;', returns: 'number', examples: [{ ctx: {}, expect: 1 }] }, { id: 'two', body: 'return 1;', returns: 'number', examples: [] }];
    const e = edit(); e.code = [{ in: 'logic', id: 'one', find: 'return 1;', replace: 'return 2;' }];
    const changed = applyEdit(s, e);
    expect(changed.logic[0].examples).toEqual(s.logic[0].examples); expect(changed.logic[1].body).toBe('return 1;'); expect(s.logic[0].body).toBe('return 1;');
  });
  it('an AI resize that no longer fits where the piece sits re-flows it instead of failing (10 Dec)', () => {
    const s = spec();
    s.pieces = [{ id: 'left', kind: 'text', size: 'medium', title: 'Left', markdown: 'a' } as any, { id: 'right', kind: 'text', size: 'medium', title: 'Right', markdown: 'b' } as any];
    s.layout = layoutForPieces(s.pieces);
    expect((s.layout as any).placed.right.x).toBeGreaterThan(0);
    const grown = applyEdit(s, edit([{ op: 'resize_piece', id: 'right', size: 'full' }, { op: 'move_piece', id: 'right', at: { position: 'top' } }]));
    const placed = layoutForPieces(grown.pieces, grown.layout).placed;
    expect(placed.right.x + placed.right.w).toBeLessThanOrEqual(48);
    expect(placed.right.w).toBe(48);
    expect(grown.pieces[0].id).toBe('right');
  });
  it('rejects overlapping operations, removal of referenced logic and data migrations', () => {
    const s = spec();
    expect(() => applyEdit(s, edit([{ op: 'remove_piece', id: 'note' }, { op: 'move_piece', id: 'note', at: { position: 'top' } }]))).toThrow(/overlapping/);
    s.logic = [{ id: 'one', body: 'return 1;', returns: 'number', examples: [] }];
    s.pieces.push({ id: 'num', kind: 'number', size: 'small', label: 'One', logic: 'one' });
    expect(() => applyEdit(s, edit([{ op: 'remove_logic', id: 'one' }]))).toThrow(/used by piece "num"/);
    s.collections = [{ id: 'notes', label: 'Notes', sampleRows: 0, fields: [{ id: 'text', label: 'Text', type: 'text' }] }];
    expect(() => applyEdit(s, edit([{ op: 'set_collection', collection: { ...s.collections[0], fields: [{ id: 'text', label: 'Text', type: 'number' }] } }]))).toThrow(/id and type can't change.*add a NEW field/);
  });
  it('never moves hand-placed pieces when adding at the top, replacing, or moving', () => {
    const s = spec(); s.pieces[0].size = 'small'; s.layout = layoutForPieces(s.pieces);
    const l = s.layout as ReturnType<typeof layoutForPieces>; l.placed.note = { ...l.placed.note, x: 0, y: 100, pinned: true };
    const changed = applyEdit(s, edit([{ op: 'add_piece', piece: { id: 'new_note', kind: 'text', size: 'small', title: 'Note', markdown: 'Hi' }, at: { position: 'top' } }]));
    expect((changed.layout as typeof l).placed.note).toEqual(l.placed.note);
    expect((changed.layout as typeof l).placed.new_note.pinned).toBe(false);
    expect(() => applyEdit(s, edit([{ op: 'move_piece', id: 'note', at: { position: 'top' } }]))).toThrow(/hand-placed/);
  });
  it('keeps the referral chart below the hand-placed list and lets measured growth move it', () => {
    const original = structuredClone(referralAnalysis);
    const saved = original.layout as Layout & { aiPlaced: string[] };
    const chart = original.pieces.find(p => p.id === 'reason_chart' && p.kind === 'chart')!;
    original.pieces = original.pieces.filter(p => p.id !== chart.id);
    saved.order = saved.order.filter(id => id !== chart.id);
    delete saved.placed[chart.id];
    saved.aiPlaced = [];
    const next = applyEdit(original, edit([{ op: 'add_piece', piece: { ...chart, title: chart.title! }, at: { position: 'below', of: 'by_reason' } }]));
    const layout = next.layout as typeof saved;
    expect(layout.aiPlaced).toEqual([chart.id]);
    expect(layout.placed[chart.id]).toEqual({ id: chart.id, x: 24, y: 12, w: 24, h: 10, pinned: false });
    for (const id of saved.order) expect(layout.placed[id]).toEqual(saved.placed[id]);

    for (const source of [next, referralAnalysis]) {
      const packed = layoutForPieces(source.pieces, source.layout);
      expect(packed.placed).toEqual(layout.placed);
      const grown = applyContentHeights(packed, { by_reason: 18 });
      expect(grown.conflicts).toEqual([]);
      expect(validate(grown.layout)).toEqual([]);
      expect(grown.layout.placed.reason_chart.y).toBe(22);
      expect(grown.layout.placed.referrals).toEqual(saved.placed.referrals);
    }
    const pinnedChart = { ...layout, placed: { ...layout.placed, reason_chart: { ...layout.placed.reason_chart, pinned: true } } };
    const blocked = applyContentHeights(pinnedChart, { by_reason: 18 });
    expect(blocked.conflicts).toMatchObject([{ id: 'by_reason', blockers: ['reason_chart'] }]);
    expect(blocked.layout.placed).toEqual(pinnedChart.placed);
  });
  it.each([false, true])('arms the edit deadline from the start of the job (custom writing: %s)', async (custom) => {
    vi.useFakeTimers();
    const piece = { id: 'donut', kind: 'custom', size: 'medium', title: 'Referrals by status', purpose: 'A donut chart' };
    const answer = {
      ...editAnswer(custom ? [{ op: 'add_piece', piece, at: { position: 'below', of: 'note' } }] : []),
      custom: custom ? [{ id: piece.id, purpose: piece.purpose }] : [],
    };
    const hung = { kind: 'hung', ignoreAbort: false } as const;
    const delayedEdit: FixtureStep = { kind: 'ok', content: answer, usage, delayMs: 12_000 };
    const { db, h, fixture } = setup([ok(keeper()), ...(custom ? [delayedEdit] : []), hung], { budget: { clockMs: Date.now } });
    const { app } = storedApp(db);
    const j = h.start('change', 'Update the note', 'usr_maya', app.id);
    await vi.advanceTimersByTimeAsync(14_999);
    const limit = custom ? 45_000 : 30_000;
    const call = fixture.calls.at(-1);
    expect(call?.purpose).toBe(custom ? 'custom_piece' : 'build');
    expect(JSON.parse(h.get(j.id).budget).activeLimitMs).toBe(limit);
    await vi.advanceTimersByTimeAsync(limit - 15_000);
    expect(call?.aborted).toBe(false);
    expect(h.get(j.id).state).toBe(custom ? 'writing_custom' : 'building');
    await vi.advanceTimersByTimeAsync(1);
    expect(h.get(j.id).state).toBe('failed');
    expect(call?.aborted).toBe(true);
  });
  it('keeper failure has no retry, uses a safe default, and catches up on the next message', async () => {
    const payloads: any[] = [];
    const { db, h, fixture } = setup([], {}, (i, req) => {
      payloads.push(req.payload);
      return i === 0 ? { kind: 'error_known_usage', usage, errorCode: 'rate_limited' } : i === 1 ? ok(edit([{ op: 'set_title', title: 'Updated' }]))
        : i === 2 ? ok(keeper({ type: 'preference', brief: [{ op: 'add', list: 'saidNoTo', line: 'No cards' }] })) : ok({ ...edit(), decline: { reason: 'The app shows no cards.' } });
    });
    const { app } = storedApp(db);
    const j = h.start('change', 'Update the title', 'usr_maya', app.id); await until(h, j.id, 'checking');
    expect(fixture.calls.map(c => c.purpose)).toEqual(['keeper', 'build']); ready(h, j.id);
    expect(db.prepare('SELECT keeper_skipped FROM messages WHERE job_id = ? AND role = ?').pluck().get(j.id, 'person')).toBe(1);
    const next = h.start('change', 'No cards', 'usr_maya', app.id); await until(h, next.id, 'done');
    expect(payloads[2].untrusted.exchanges[0].note).toContain('keeper_skipped');
    expect(payloads[1].untrusted).toHaveProperty('data_shape');
    expect(fixture.calls.map(c => c.purpose)).toEqual(['keeper', 'build', 'keeper', 'build']);
    expect(db.prepare('SELECT keeper_skipped FROM messages WHERE job_id = ? AND role = ?').pluck().get(j.id, 'person')).toBe(0);
  });
  it.each([['gemini', 1500], ['claude-haiku', 2500], ['claude-sonnet', 2500]])('%s skips a hung keeper at %i ms, leaving time for the edit', async (choice, ms) => {
    vi.useFakeTimers();
    const { db, h, fixture } = setup([{ kind: 'hung', ignoreAbort: true }, ok(edit([{ op: 'set_title', title: 'Changed note' }]))]);
    db.prepare('UPDATE users SET ai_model = ? WHERE id = ?').run(choice, 'usr_maya');
    const { app } = storedApp(db); const j = h.start('change', 'Update', 'usr_maya', app.id);
    await vi.advanceTimersByTimeAsync(ms - 1);
    expect(fixture.calls).toHaveLength(1);
    expect(fixture.calls[0].aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(fixture.calls[0].aborted).toBe(true);
    expect(fixture.calls[1].purpose).toBe('build');
  });
  it('a third-attempt question stops before Flash; dismissal does no work', async () => {
    const { db, h, fixture } = setup([ok(keeper({ type: 'repeat', attempts: 3, ask: 'Which number?' }))]);
    const { app } = storedApp(db), count = db.prepare('SELECT COUNT(*) FROM versions').pluck().get();
    const j = h.start('change', 'Still wrong', 'usr_maya', app.id); await until(h, j.id, 'waiting_for_answers');
    expect(fixture.calls).toHaveLength(1); expect(h.context(j.id).budget.isPausedForUser()).toBe(true);
    h.answer(j.id, { dismiss: true }); expect(h.get(j.id).state).toBe('done');
    expect(db.prepare('SELECT COUNT(*) FROM versions').pluck().get()).toBe(count);
    expect(db.prepare('SELECT note FROM messages WHERE job_id = ?').pluck().get(j.id)).toMatch(/dismissed/);
  });
  it('a preference goes through the edit and is remembered even when nothing needs to change (10 Dec)', async () => {
    const { db, h, fixture } = setup([ok(keeper({ type: 'preference', brief: [{ op: 'add', list: 'saidNoTo', line: 'No cards' }] })),
      ok({ ...edit(), decline: { reason: 'The app shows no cards.' } })]);
    const { app, version } = storedApp(db);
    const j = h.start('change', 'No cards', 'usr_maya', app.id); await until(h, j.id, 'done');
    expect(fixture.calls.map(c => c.purpose)).toEqual(['keeper', 'build']);
    expect(JSON.parse(h.get(j.id).result!)).toMatchObject({ unchanged: true, answer: 'Nothing changed. The app shows no cards.' });
    expect(db.prepare('SELECT draft_version_id FROM apps WHERE id = ?').pluck().get(app.id)).toBe(version.id);
    expect(JSON.parse(db.prepare('SELECT brief FROM app_memory WHERE app_id = ?').pluck().get(app.id) as string).saidNoTo).toEqual(['No cards']);
  });
  it('keeps rejections on failure but saves feature asks only on success', async () => {
    const k = keeper({ brief: [{ op: 'add', list: 'saidNoTo', line: 'No cards' }, { op: 'add', list: 'askedFor', line: 'A chart' }] });
    const broken = edit([{ op: 'remove_piece', id: 'missing' }]);
    const { db, h } = setup([ok(k), ok(broken), ok(broken), ok(broken)]);
    const { app } = storedApp(db); const j = h.start('change', 'A chart without cards', 'usr_maya', app.id); await until(h, j.id, 'failed');
    const memory = JSON.parse(db.prepare('SELECT brief FROM app_memory WHERE app_id = ?').pluck().get(app.id) as string);
    expect(memory.saidNoTo).toEqual(['No cards']); expect(memory.askedFor).not.toContain('A chart');
    expect(db.prepare('SELECT failed FROM messages WHERE job_id = ?').pluck().get(j.id)).toBe(1);
  });
  it('rejects a stale save, retains the draft, and enforces one running job per app', async () => {
    const { db, h } = setup([ok(keeper()), ok(edit([{ op: 'set_title', title: 'AI title' }]))]);
    const { app } = storedApp(db); const j = h.start('change', 'A title', 'usr_maya', app.id);
    expect(() => h.start('change', 'Another change', 'usr_maya', app.id)).toThrow(/already building/);
    await until(h, j.id, 'checking');
    const manual = addVersion(db, app.id, { kind: 'manual', summary: 'Manual wins', spec: spec(), source: 'x', bundle: 'x', createdBy: 'usr_maya' });
    expect(() => ready(h, j.id)).toThrow(/draft changed/);
    expect(h.get(j.id).state).toBe('failed');
    expect(db.prepare('SELECT draft_version_id FROM apps WHERE id = ?').pluck().get(app.id)).toBe(manual.id);
  });
  it('records ancestry when changing a restored older draft', async () => {
    const { db, h } = setup([ok(keeper()), ok(edit([{ op: 'set_title', title: 'Changed note' }]))]);
    const { app, version } = storedApp(db);
    addVersion(db, app.id, { kind: 'manual', summary: 'Newer', spec: spec(), source: 'x', bundle: 'x', createdBy: 'usr_maya' });
    db.prepare('UPDATE apps SET draft_version_id = ?, revision = revision + 1 WHERE id = ?').run(version.id, app.id);
    const j = h.start('change', 'Change', 'usr_maya', app.id); await until(h, j.id, 'checking'); ready(h, j.id);
    const result = JSON.parse(h.get(j.id).result!); const saved = getVersion(db, result.versionId)!;
    expect(saved.parent_id).toBe(version.id); expect(saved.based_on_id).toBe(version.id);
  });
});

describe('quota, content privacy and sealed pending previews', () => {
  it.each([false, true])('retries a malformed response with the same payload (already repairing: %s)', async repairing => {
    const malformed: FixtureStep = { kind: 'error_known_usage', errorCode: 'malformed_response', usage };
    const invalid = { ...build(), pieces: [] };
    const steps = [ok(plan()), ...(repairing ? [ok(invalid)] : []), malformed, ok(build())];
    const payloads: unknown[] = [];
    const { h, fixture } = setup([], { budget: { maxRepairs: repairing ? 1 : 0 } }, (i, req) => { payloads.push(req.payload); return steps[i]; });
    const j = h.start('create', 'A note', 'usr_maya'); await until(h, j.id, 'checking');
    expect(payloads.at(-1)).toEqual(payloads.at(-2));
    expect(fixture.calls.map(c => c.purpose)).toEqual(repairing ? ['plan', 'build', 'repair', 'repair'] : ['plan', 'build', 'build']);
    expect(JSON.parse(h.get(j.id).budget)).toMatchObject({ attemptsUsed: steps.length, repairsUsed: repairing ? 1 : 0 });
  });

  it('stops after the second malformed provider response', async () => {
    const malformed: FixtureStep = { kind: 'error_known_usage', errorCode: 'malformed_response', usage };
    const { h, fixture } = setup([malformed, malformed, ok(plan()), ok(build())]);
    const j = h.start('create', 'A note', 'usr_maya'); await until(h, j.id, 'failed');
    expect(fixture.calls.map(c => c.purpose)).toEqual(['plan', 'plan']);
    expect(JSON.parse(h.get(j.id).budget)).toMatchObject({ attemptsUsed: 2, repairsUsed: 0 });
  });

  it('backs off twice on rate limits and then succeeds; exhausted credits never retry', async () => {
    const limited: FixtureStep = { kind: 'error_known_usage', errorCode: 'rate_limited', usage };
    const { h, fixture } = setup([limited, limited, ok(plan()), ok(build())], { backoffMs: 1 });
    const j = h.start('create', 'A note', 'usr_maya'); await until(h, j.id, 'checking'); expect(fixture.calls).toHaveLength(4);
    const second = setup([{ kind: 'error_known_usage', errorCode: 'credits_exhausted', usage }, ok(plan())]);
    const x = second.h.start('create', 'A note', 'usr_maya'); await until(second.h, x.id, 'failed'); expect(second.fixture.calls).toHaveLength(1);
    const third = setup([limited, limited, limited], { backoffMs: 1 });
    const y = third.h.start('create', 'A note', 'usr_maya'); await until(third.h, y.id, 'failed'); expect(third.h.get(y.id).error).toContain('AI is busy');
  });
  it('queues dispatches under rolling per-model minute limits and counts queue time', async () => {
    vi.useFakeTimers();
    const limiter = new ModelLimiter({ test: 1 });
    const budget = new RequestBudget({ kind: 'create', activeLimitMs: 120000, clockMs: () => Date.now() });
    const ac = new AbortController(); await limiter.acquire('test', budget, ac.signal);
    let granted = false; const waiting = limiter.acquire('test', budget, ac.signal).then(() => { granted = true; });
    await vi.advanceTimersByTimeAsync(59999); expect(granted).toBe(false);
    await vi.advanceTimersByTimeAsync(1); await waiting; expect(granted).toBe(true); expect(budget.snapshot().queueMs).toBe(60000);
  });
  it('stores no prompt/answer/error content in events or the ledger', async () => {
    const secret = 'SENTINEL_PRIVATE_MESSAGE';
    const { db, h } = setup([ok(plan()), ok(build())]);
    const j = h.start('create', secret, 'usr_maya'); await until(h, j.id, 'checking');
    const operational = JSON.stringify([db.prepare('SELECT * FROM job_events').all(), db.prepare('SELECT * FROM ai_calls').all()]);
    expect(operational).not.toContain(secret); expect(operational).not.toContain('Hello'); expect(operational).not.toContain('TASK:');
    expect(db.prepare('SELECT request FROM jobs WHERE id = ?').pluck().get(j.id)).toBe(secret);
  });
  it('serves a pending bundle without a version and isolates its bridge from writes and other sessions', async () => {
    const { db, h } = setup([ok(plan()), ok(build())]);
    db.prepare('INSERT INTO sessions (id, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').run('session', 'usr_maya', now(), new Date(Date.now() + 60000).toISOString());
    const j = h.start('create', 'A note', 'usr_maya'); await until(h, j.id, 'checking');
    const preview = openJobPreview(db, h.get(j.id), 'usr_maya', 'session')!;
    expect(jobPreviewByToken(db, preview.src.split('/').at(-1)!)?.pending.bundle).toContain('Hello');
    const person = getPerson(db, 'usr_maya')!;
    expect(pendingBridge(db, person, 'session', preview.frameId, 'me', {}, undefined)?.result).toHaveProperty('name');
    expect(() => pendingBridge(db, person, 'other', preview.frameId, 'me', {}, undefined)).toThrow(/frame_dead/);
    expect(() => pendingBridge(db, person, 'session', preview.frameId, 'save', { collection: 'notes', row: {} }, undefined)).toThrow(/forbidden/);
    expect(db.prepare('SELECT COUNT(*) FROM versions').pluck().get()).toBe(0);
    ready(h, j.id); expect(jobPreviewByToken(db, preview.src.split('/').at(-1)!)).toBeUndefined();
  });
  it('marks interrupted jobs failed on restart and invalidates pending revisions', async () => {
    const { db, h } = setup([ok(plan()), ok(build())]);
    const j = h.start('create', 'A note', 'usr_maya'); await until(h, j.id, 'checking');
    for (const c of h.live.values()) { clearTimeout(c.deadline); clearTimeout(c.previewTimer); }
    const restarted = new Harness(db); expect(restarted.get(j.id).state).toBe('failed'); expect(restarted.get(j.id).pending_revision).toBeNull();
  });
});

describe('logic validation inside the frame', () => {
  it('checks fixed examples, return types, finite nested values and boundaries without guessing business rules', () => {
    const definitions = [{ id: 'total', returns: 'number', examples: [{ ctx: { inputs: { n: 2 } }, expect: 4 }] }];
    const ctx = { inputs: { n: 2 }, rows: { notes: [] }, today: '2026-12-04' };
    expect(checkLogicExamples(definitions, { total: c => c.inputs.n * 2 }, ctx)).toEqual([]);
    expect(checkLogicExamples(definitions, { total: c => c.inputs.n * 3 }, ctx).join(' ')).toContain('fixed expected');
    const boundary = checkLogicExamples(definitions, { total: c => c.inputs.n === 0 ? Infinity : c.inputs.n * 3 }, ctx);
    expect(boundary[0]).toContain('zero inputs: return a finite number');
    expect(boundary[1]).toContain('fixed expected');
    expect(checkLogicExamples(definitions, { total: () => Infinity }, ctx).join(' ')).toContain('finite number');
    expect(checkLogicExamples([{ id: 'x', returns: 'object' }], { x: () => ({ x: NaN }) }, ctx).join(' ')).toContain('finite object');
    expect(checkLogicExamples([{ id: 'x', returns: 'number' }], { x: () => -1 }, ctx)).toEqual([]);
  });
});

it('repairs the custom writer responsible for a hard-rule error, keeping the build and examples fixed', async () => {
  const p = plan(), b = build();
  p.outline = [{ id: 'counter', kind: 'custom', size: 'medium', does: 'the counter' }]; p.custom = [{ id: 'counter', purpose: 'A counter' }];
  b.pieces = [{ id: 'counter', kind: 'custom', size: 'medium', title: 'Counter', purpose: 'A counter' }];
  const invalid = { code: 'function Piece() { fetch("bad"); return <div/>; }' };
  const steps = [ok(p), ok(b), ok(invalid), ok({ code: 'function Piece() { return <div>Fixed</div>; }' })];
  const payloads: unknown[] = [];
  const { h, fixture } = setup([], {}, (i, request) => { payloads.push(request.payload); return steps[i]; });
  const j = h.start('create', 'A counter', 'usr_maya'); await until(h, j.id, 'checking');
  expect(fixture.calls.map(c => c.purpose)).toEqual(['plan', 'build', 'custom_piece', 'repair']);
  expect(payloads.at(-1)).toMatchObject({ untrusted: { source: 'the_app_so_far', app: { title: b.title, pieces: [{ id: 'counter', kind: 'custom' }] }, previous_answer: invalid } });
  expect(fixture.calls.at(-1)?.thinking).toBe('medium'); expect(h.context(j.id).pending!.spec.custom.counter).toContain('Fixed');
});

it('repairs invalid plan example JSON at the plan stage before any build', async () => {
  const p = plan(), b = build();
  p.formulas = [{ id: 'total', inPlainWords: 'One', examples: [{ ctx: '{', expect: '1' }] }];
  b.logic = [{ id: 'total', returns: 'number', body: 'return 1;' }];
  const fixed = structuredClone(p); fixed.formulas[0].examples[0].ctx = '{}';
  const { h, fixture } = setup([ok(p), ok(fixed), ok(b)]);
  const j = h.start('create', 'One', 'usr_maya'); await until(h, j.id, 'checking');
  expect(fixture.calls.map(c => c.purpose)).toEqual(['plan', 'repair', 'build']);
  expect(fixture.calls[1].thinking).toBe('low'); expect(h.context(j.id).pending!.bundle).toContain('examples');
});

it('accepts disjoint code edits atomically but rejects intersecting spans', () => {
  const s = spec(); s.logic = [{ id: 'one', body: 'const a = 1; return a + 2;', returns: 'number', examples: [] }];
  const e = edit(); e.code = [{ in: 'logic', id: 'one', find: 'a = 1', replace: 'a = 2' }, { in: 'logic', id: 'one', find: 'a + 2', replace: 'a + 3' }];
  expect(applyEdit(s, e).logic[0].body).toBe('const a = 2; return a + 3;');
  e.code[1].find = 'const a = 1;'; expect(() => applyEdit(s, e)).toThrow(/overlapping code edits/);
  expect(s.logic[0].body).toBe('const a = 1; return a + 2;');
});

it('retains only intent in the brief and keeps saved row values out of both prompts by default', async () => {
  const payloads: unknown[] = [];
  const { db, h } = setup([], {}, (i, req) => { payloads.push(req.payload); return ok(i === 0 ? keeper() : edit([{ op: 'set_title', title: 'Changed note' }])); });
  const s = spec(); s.collections = [{ id: 'notes', label: 'Notes', fields: [{ id: 'text', type: 'text', label: 'Text' }], sampleRows: 0 }]; s.capabilities.collections = ['notes'];
  const { app } = storedApp(db, s);
  db.prepare('INSERT INTO app_data (id, app_id, collection, row, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run('row_private', app.id, 'notes', '{"text":"PRIVATE_ROW_SENTINEL"}', now(), now());
  const j = h.start('change', 'DEMO Ana Ruiz, DOB 03/04/1961, COPD', 'usr_maya', app.id, true);
  await until(h, j.id, 'checking');
  expect(JSON.stringify(payloads)).not.toContain('PRIVATE_ROW_SENTINEL');
  expect(JSON.stringify(h.context(j.id).pending!.spec.brief)).not.toContain('Ana Ruiz');
  expect((payloads[1] as any).untrusted.data_shape[0]).toMatchObject({ realRows: 1, sampleRows: 0 });
});

it('exhausted credits in the keeper fail immediately without dispatching Flash', async () => {
  const { db, h, fixture } = setup([{ kind: 'error_known_usage', usage, errorCode: 'credits_exhausted' }, ok(edit())]);
  const { app } = storedApp(db); const j = h.start('change', 'Change', 'usr_maya', app.id);
  await until(h, j.id, 'failed'); expect(fixture.calls).toHaveLength(1);
});

it('a keeper clarification can be answered as a new message and fresh job', async () => {
  const { db, h, fixture } = setup([ok(keeper({ type: 'repeat', attempts: 3, ask: 'Which number?' })), ok(keeper()), ok(edit([{ op: 'set_title', title: 'Changed note' }]))]);
  const { app } = storedApp(db); const j = h.start('change', 'Wrong again', 'usr_maya', app.id); await until(h, j.id, 'waiting_for_answers');
  const next = h.answer(j.id, { answers: { message: 'The weekly total' } })!;
  expect(next.id).not.toBe(j.id); expect(h.get(j.id).state).toBe('done');
  await until(h, next.id, 'checking'); expect(fixture.calls.map(c => c.purpose)).toEqual(['keeper', 'keeper', 'build']);
});

it('aborts a hanging edit within an overridden active budget', async () => {
  const { db, h, fixture } = setup([ok(keeper()), { kind: 'hung', ignoreAbort: true }], { budget: { activeLimitMs: 30 } });
  const { app, version } = storedApp(db); const j = h.start('change', 'Change', 'usr_maya', app.id); await until(h, j.id, 'failed');
  expect(fixture.calls.at(-1)?.aborted).toBe(true);
  expect(db.prepare('SELECT draft_version_id FROM apps WHERE id = ?').pluck().get(app.id)).toBe(version.id);
});

it('rechecks the repair time estimate after waiting in the shared queue', async () => {
  let clock = 0, queued = 0;
  const limiter = new ModelLimiter(); vi.spyOn(limiter, 'acquire').mockImplementation(async () => { if (++queued === 3) clock = 44999; });
  const b = build(); b.pieces[0].id = 'wrong';
  const { h, fixture } = setup([], { limiter, budget: { clockMs: () => clock } }, i => { if (i === 1) clock = 10; return ok(i === 0 ? plan() : b); });
  const j = h.start('create', 'Note', 'usr_maya'); await until(h, j.id, 'failed'); expect(fixture.calls).toHaveLength(2);
});

it('preserves AI placement across saves while allowing a later AI move and hiding removed fields without changing rows', () => {
  const s = spec(); s.pieces = [{ id: 'first', kind: 'text', size: 'small', markdown: 'One' }, { id: 'second', kind: 'text', size: 'small', markdown: 'Two' }];
  s.layout = layoutForPieces(s.pieces);
  const first = applyEdit(s, edit([{ op: 'move_piece', id: 'second', at: { position: 'below', of: 'first' } }]));
  expect((first.layout as any).aiPlaced).toContain('second');
  expect(() => applyEdit(first, edit([{ op: 'move_piece', id: 'second', at: { position: 'top' } }]))).not.toThrow();
  s.collections = [{ id: 'notes', label: 'Notes', sampleRows: 0, fields: [{ id: 'text', type: 'text', label: 'Text' }, { id: 'hidden', type: 'text', label: 'Hidden' }] }];
  expect(applyEdit(s, edit([{ op: 'set_collection', collection: { ...s.collections[0], fields: [s.collections[0].fields[0]] } }])).collections[0].fields).toHaveLength(1);
});

it('stores the keeper’s clean intent once instead of also appending the raw change request', async () => {
  const { db, h } = setup([ok(keeper({ brief: [{ op: 'add', list: 'askedFor', line: 'Show overdue tasks' }] })), ok(edit([{ op: 'set_title', title: 'Changed note' }]))]);
  const { app } = storedApp(db);
  const j = h.start('change', 'Please show all the overdue tasks in red', 'usr_maya', app.id);
  await until(h, j.id, 'checking'); ready(h, j.id);
  const saved = getVersion(db, getAppForTest())!;
  expect(JSON.parse(saved.spec).brief.askedFor).toEqual([...JSON.parse(getVersion(db, j.base_version_id!)!.spec).brief.askedFor, 'Show overdue tasks']);
  function getAppForTest() { return db.prepare('SELECT draft_version_id FROM apps WHERE id = ?').pluck().get(app.id) as string; }
});

it('answers questions without allowing model-suggested changes or creating a version', async () => {
  const { db, h } = setup([ok(keeper({ type: 'question' })), ok({ ...edit([{ op: 'set_title', title: 'Should not save' }]), note: 'The note is the text shown on the page.' })]);
  const { app, version } = storedApp(db);
  const j = h.start('change', 'What does this show?', 'usr_maya', app.id);
  await until(h, j.id, 'done');
  expect(JSON.parse(h.get(j.id).result!).answer).toContain('text shown');
  expect(db.prepare('SELECT draft_version_id FROM apps WHERE id = ?').pluck().get(app.id)).toBe(version.id);
  expect(db.prepare('SELECT COUNT(*) FROM versions WHERE app_id = ?').pluck().get(app.id)).toBe(1);
  expect(db.prepare("SELECT text FROM messages WHERE app_id = ? AND role = 'amphion'").pluck().get(app.id)).toContain('text shown');
});
it.each([false, true])('an unchanged edit replies honestly and creates no version (explicit decline: %s)', async decline => {
  const response = decline ? { ...edit(), decline: { reason: 'Moved the totals strip.' } } : edit([{ op: 'set_title', title: 'Note' }]);
  // Without a decline, one retry asks for the change or an explanation; here it still changes nothing.
  const { db, h, fixture } = setup([ok(keeper({ brief: [{ op: 'add', list: 'askedFor', line: 'Same title' }] })), ok(response), ok(response)]);
  const { app, version } = storedApp(db);
  const j = h.start('change', 'Keep the title Note', 'usr_maya', app.id); await until(h, j.id, 'done');
  expect(fixture.calls.map(c => c.purpose)).toEqual(decline ? ['keeper', 'build'] : ['keeper', 'build', 'repair']);
  // A decline keeps its reason after a fixed honest lead; otherwise the fixed sentence (10 Dec).
  const answer = decline ? 'Nothing changed. Moved the totals strip.' : 'Nothing changed. Try saying what to change in a different way.';
  expect(JSON.parse(h.get(j.id).result!)).toMatchObject({ unchanged: true, answer });
  expect(db.prepare("SELECT text FROM messages WHERE job_id = ? AND role = 'amphion'").pluck().get(j.id)).toBe(answer);
  expect(db.prepare("SELECT note FROM messages WHERE job_id = ? AND role = 'person'").pluck().get(j.id)).toBe(answer);
  expect(db.prepare('SELECT draft_version_id FROM apps WHERE id = ?').pluck().get(app.id)).toBe(version.id);
  expect(JSON.parse(getVersion(db, version.id)!.spec).brief.askedFor).not.toContain('Same title');
});


it.each(['explains', 'changes', 'errors'])('an edit that changes nothing gets one retry that %s (10 Dec)', async outcome => {
  const unchanged = edit([{ op: 'set_title', title: 'Note' }]);
  const retry = outcome === 'explains' ? ok({ ...edit(), decline: { reason: 'The title is already Note.' } })
    : outcome === 'changes' ? ok(edit([{ op: 'set_title', title: 'Referral queue' }])) : { kind: 'error_known_usage', errorCode: 'provider_error', usage } as FixtureStep;
  const { db, h, fixture } = setup([ok(keeper()), ok(unchanged), retry]);
  const { app, version } = storedApp(db);
  const j = h.start('change', 'now the queue, full width under the count', 'usr_maya', app.id);
  if (outcome === 'changes') {
    await until(h, j.id, 'checking');
    expect(h.context(j.id).pending!.spec.title).toBe('Referral queue');
  } else {
    await until(h, j.id, 'done');
    const answer = outcome === 'explains' ? 'Nothing changed. The title is already Note.' : 'Nothing changed. Try saying what to change in a different way.';
    expect(JSON.parse(h.get(j.id).result!)).toMatchObject({ unchanged: true, answer });
    expect(db.prepare('SELECT draft_version_id FROM apps WHERE id = ?').pluck().get(app.id)).toBe(version.id);
  }
  expect(fixture.calls.map(c => c.purpose).slice(0, 3)).toEqual(['keeper', 'build', 'repair']);
});

it('a filler decline ("placeholder") is not a refusal: the edit is retried (10 Dec)', async () => {
  const { db, h, fixture } = setup([ok(keeper()), ok({ ...edit(), decline: { reason: 'placeholder' } }), ok(edit([{ op: 'set_title', title: 'Elm live' }]))]);
  const { app } = storedApp(db);
  const j = h.start('change', 'elm went live today', 'usr_maya', app.id);
  await until(h, j.id, 'checking');
  expect(h.context(j.id).pending!.spec.title).toBe('Elm live');
  expect(fixture.calls.map(c => c.purpose)).toEqual(['keeper', 'build', 'repair']);
});

it('a message asking for a change is edited even when the keeper calls it a preference (10 Dec)', async () => {
  const { db, h, fixture } = setup([ok(keeper({ type: 'preference', brief: [{ op: 'add', list: 'saidNoTo', line: 'Churned clinics' }] })), ok(edit([{ op: 'set_title', title: 'Without Fir' }]))]);
  const { app } = storedApp(db);
  const j = h.start('change', 'remove Fir, they churned', 'usr_maya', app.id);
  await until(h, j.id, 'checking');
  expect(h.context(j.id).pending!.spec.title).toBe('Without Fir');
  expect(fixture.calls.map(c => c.purpose)).toEqual(['keeper', 'build']);
});

it('builds with only an Anthropic key: a Gemini choice falls back to Claude Haiku (fresh clone, 10 Dec)', async () => {
  const db = openBuilderDb(':memory:'); seedPeople(db);
  const fixture = new FixtureAiProvider({ steps: [ok(plan()), ok(build())] });
  const claude = new MeasuredAiProvider({ provider: fixture, ledger: new SpendLedger(db), requireOfflineProvider: true });
  const h = new Harness(db, { claude }); resources.push({ db, h });
  const j = h.start('create', 'A note', 'usr_maya');
  await until(h, j.id, 'checking');
  expect(h.context(j.id).choice).toBe('claude-haiku');
  expect(fixture.calls.map(c => c.purpose)).toEqual(['plan', 'build']);
});

it('only numbers from the person\'s prose protect a plan example, not pasted rows or dates (10 Dec)', () => {
  const ex = (expect: number) => ({ ctx: {}, expect });
  const request = 'Track PAs, count items pending more than 14 days. Net should be 55.\nDEMO Pine | E0601 | Dec 2 | Pending\nDEMO Oak\t3\t12';
  expect(expectFromPerson(ex(55), [request])).toBe(true);
  expect(expectFromPerson(ex(14), [request])).toBe(true);
  expect(expectFromPerson(ex(2), [request])).toBe(false);   // only in "Dec 2" and a pasted row
  expect(expectFromPerson(ex(3), [request])).toBe(false);   // only in a tab-separated row
  expect(expectFromPerson(ex(12), ['a, b, c, 12'])).toBe(false);
});

it('a small keeper question before the 3rd attempt becomes a default the edit states, not a stall (10 Dec)', async () => {
  const { db, h, fixture } = setup([ok(keeper({ ask: 'What discount percentage?', attempts: 0 })), ok(edit([{ op: 'set_title', title: 'Annual prepay' }]))]);
  const { app } = storedApp(db);
  const j = h.start('change', 'Add an annual-prepay discount toggle.', 'usr_maya', app.id);
  await until(h, j.id, 'checking');
  expect(h.get(j.id).state).not.toBe('waiting_for_answers');
  expect(fixture.calls.map(c => c.purpose)).toEqual(['keeper', 'build']);
  expect(h.context(j.id).keeper?.note).toContain('Unsure: What discount percentage? Choose the most likely option');
});
