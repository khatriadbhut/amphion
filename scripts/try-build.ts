/** Dev tuning: one request → plan → build on REAL Gemini (through the project ledger) → our checks → a lab app.
 *  npx tsx scripts/try-build.ts <case-id | "free text"> [--out dir]
 *  Not the harness (Codex builds that): no repairs, "Just build it" on questions, first-try quality only.
 *  Never use the held-out cases for tuning. */
import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'dotenv';
import { GoogleGenAI } from '@google/genai';
import { GeminiProvider, MeasuredAiProvider, MeasuredAiError, RequestBudget, SpendLedger } from '../server/ai/index.js';
import { openBuilderDb, newId, now } from '../server/db/index.js';
import { BuildSchema, PlanSchema, geminiSchema, type Plan } from '../server/harness/contract.js';
import { buildPrompt, planPrompt, type PromptParts } from '../server/harness/prompts.js';
import { generateSource, parseSpec, SpecError } from '../server/apps/generator.js';
import { checkSpecCode } from '../server/apps/checks.js';
import { compileApp } from '../server/apps/compile.js';
import { guardSeedRows } from '../server/apps/sample-data.js';
import { createApp } from '../server/apps/store.js';
import { EVALUATION_CASES, HELD_OUT_CASE_IDS } from '../server/evaluation/cases.js';

const arg = process.argv[2];
const out = process.argv.includes('--out') ? process.argv[process.argv.indexOf('--out') + 1] : 'data/tries';
if (!arg) throw new Error('usage: try-build <case-id | "request">');
if ((HELD_OUT_CASE_IDS as readonly string[]).includes(arg)) throw new Error('held-out case: never used for tuning');
const kase = EVALUATION_CASES.find((c) => c.id === arg);
const request = kase ? kase.create.prompt : arg;
const tag = kase ? arg : 'free';

const apiKey = parse(fs.readFileSync('.env')).GEMINI_API_KEY!.trim();
const db = openBuilderDb();
const ai = new MeasuredAiProvider({ provider: new GeminiProvider(new GoogleGenAI({ apiKey })), ledger: new SpendLedger(db, 8) });
// --slow lifts the 30 s deadline for QUALITY tuning (times are still recorded); --plan-thinking low|medium
const slow = process.argv.includes('--slow');
const planThinking = (process.argv.includes('--plan-thinking') ? process.argv[process.argv.indexOf('--plan-thinking') + 1] : 'medium') as 'low' | 'medium';
const budget = new RequestBudget({ kind: 'create', ...(slow ? { activeLimitMs: 180_000 } : {}) });
const t0 = Date.now();
const log: Record<string, unknown> = { request };
fs.mkdirSync(out, { recursive: true });
const save = (name: string, v: unknown) => fs.writeFileSync(path.join(out, `${tag}.${name}.json`), JSON.stringify(v, null, 2));

async function call(purpose: 'plan' | 'build', parts: PromptParts, schema: Record<string, unknown>, thinking: 'low' | 'medium', maxOut: number) {
  const s = Date.now();
  try {
    const r = await ai.execute({ requestId: `try_${tag}_${t0}`, purpose, model: 'gemini-3.8-flash', maxInputTokens: 30000, maxOutputTokens: maxOut, thinking, payload: { ...parts, responseSchema: schema } }, { budget });
    log[purpose] = { ms: Date.now() - s, usage: r.usage, usd: r.costNano / 1e9 };
    return typeof r.content === 'string' ? JSON.parse(r.content) : r.content;
  } catch (e) {
    log[purpose] = { ms: Date.now() - s, error: e instanceof MeasuredAiError ? `${e.errorCode} ${e.diagnostic ?? ''}` : String(e) };
    throw e;
  }
}

try {
  const planRaw = await call('plan', planPrompt({ request }), geminiSchema(PlanSchema), planThinking, 6000);
  save('plan', planRaw);
  const pp = PlanSchema.safeParse(planRaw);
  if (!pp.success) { log.planProblems = pp.error.issues.slice(0, 8).map((i) => `${i.path.join('.')}: ${i.message}`); throw new Error('plan invalid'); }
  const plan: Plan = pp.data;
  log.questions = plan.questions.map((q) => `${q.question} [${q.options.join(' | ')}] guess=${q.options[q.guess]}`);
  log.guesses = plan.guesses;
  if (plan.decline) { log.decline = plan.decline; throw new Error('declined'); }
  const answers = plan.questions.map((q) => ({ question: q.question, answer: (q.options[q.guess] ?? q.options[0]).label })); // "Just build it"

  const buildRaw = await call('build', buildPrompt({ request, plan, answers }), geminiSchema(BuildSchema), 'low', 12000);
  save('build', buildRaw);
  const bp = BuildSchema.safeParse(buildRaw);
  const problems: string[] = bp.success ? [] : bp.error.issues.slice(0, 10).map((i) => `${i.path.join('.')}: ${i.message}`);
  const b: any = bp.success ? bp.data : buildRaw;
  // minimal assembly (the real one is Codex's assemble.ts): derived capabilities, plan examples, server brief
  const queries = [...new Set((b.pieces ?? []).map((p: any) => p.source?.query).filter(Boolean))] as string[];
  const ex = new Map(plan.formulas.map((f) => [f.id, f.examples.map((e) => ({ ctx: JSON.parse(e.ctx), expect: JSON.parse(e.expect), ...(e.tolerance !== undefined ? { tolerance: e.tolerance } : {}) }))]));
  const candidate = {
    ...b, schema: 1,
    capabilities: { collections: (b.collections ?? []).map((c: any) => c.id), queries, actions: [], connections: [], files: false },
    logic: (b.logic ?? []).map((l: any) => ({ ...l, examples: ex.get(l.id) ?? [] })),
    custom: {}, brief: { purpose: [plan.brief.purpose], askedFor: [plan.understood], saidNoTo: [] },
  };
  delete candidate.sample;
  const outlineIds = plan.outline.map((o) => `${o.id}:${o.kind}`).join(',');
  const builtIds = (b.pieces ?? []).map((p: any) => `${p.id}:${p.kind}`).join(',');
  if (outlineIds !== builtIds) problems.push(`build does not follow the plan: plan ${outlineIds} vs build ${builtIds}`);
  let spec;
  try { spec = parseSpec(candidate); } catch (e) { problems.push(...(e instanceof SpecError ? e.problems : [String(e)])); }
  if (spec) problems.push(...checkSpecCode(spec).map((i) => `${i.where}: ${i.message}`));
  log.problems = problems;
  if (spec && !problems.length) {
    const source = generateSource(spec);
    const bundle = await compileApp(source);
    const title = `Try · ${spec.title}`;
    const { app } = createApp(db, { title, ownerId: 'usr_nora', access: { use: ['implementation', 'intake-ops', 'customer-success', 'sales', 'compliance', 'engineering', 'founders'], edit: ['engineering'] },
      first: { kind: 'generate', prompt: request, summary: 'Tuning try', spec, source, bundle, createdBy: 'usr_nora' } });
    const seeds = (b.sample ?? []).map((x: any) => ({ collection: x.collection, rows: x.rows.map((r: string) => { try { return JSON.parse(r); } catch { return null; } }) }));
    const { rows, report } = guardSeedRows(spec, app.id, seeds);
    log.seed = report;
    const ins = db.prepare(`INSERT INTO app_data (id, app_id, collection, row, rev, is_sample, created_by, created_at, updated_by, updated_at) VALUES (?, ?, ?, ?, 1, 1, 'usr_nora', ?, 'usr_nora', ?)`);
    for (const [col, list] of Object.entries(rows)) for (const r of list) ins.run(newId('row'), app.id, col, JSON.stringify(r), now(), now());
    log.app = title;
  }
} catch (e) {
  log.stopped = String((e as Error).message ?? e);
} finally {
  log.totalMs = Date.now() - t0;
  console.log(JSON.stringify(log, null, 2));
  db.close();
}
