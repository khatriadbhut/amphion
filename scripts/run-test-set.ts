/** The live test set (locked item 16): every case, N fresh runs, then its follow-up edit, through the REAL builder
 *  API against `npm run dev` (real Gemini, the project ledger, the sealed preview in a real browser).
 *    npx tsx scripts/run-test-set.ts [--runs 2] [--split all|tuning|held_out] [--only id,id] [--concurrency 2]
 *                                    [--user usr_nora] [--model gemini|claude-haiku|claude-sonnet]  (the person's Settings choice)
 *  Writes test-results/live-<stamp>/{results.jsonl, summary.md, <case>-<run>-<phase>.{json,png}}.
 *  Semantic checks (e.g. "organizes_three_week_tasks") are judged afterwards from the saved specs and screenshots
 *  (decided: Claude judges; the owner spot-checks) — this script records them as "to judge". */
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { chromium, request as pwRequest, type BrowserContext } from '@playwright/test';
import { EVALUATION_CASES, HELD_OUT_CASE_IDS } from '../server/evaluation/cases.js';
import type { EvaluationCase, EvaluationOutcome } from '../server/evaluation/types.js';

const arg = (k: string, d: string) => (process.argv.includes(`--${k}`) ? process.argv[process.argv.indexOf(`--${k}`) + 1] : d);
const RUNS = Number(arg('runs', '2')), SPLIT = arg('split', 'all'), ONLY = arg('only', ''), CONC = Number(arg('concurrency', '2'));
const USER = arg('user', 'usr_nora'), MODEL = arg('model', '');
const ORIGIN = 'http://localhost:4400';
const OUT = path.join('evaluation-runs', `live-${MODEL ? `${MODEL}-` : ''}${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}`);
fs.mkdirSync(OUT, { recursive: true });
const held = new Set<string>(HELD_OUT_CASE_IDS);
const cases = EVALUATION_CASES.filter((c) => (ONLY ? ONLY.split(',').includes(c.id) : SPLIT === 'all' || (SPLIT === 'held_out') === held.has(c.id)));
const db = new Database('data/amphion.db', { readonly: true });

interface Phase { case: string; split: string; run: number; phase: 'create' | 'edit'; prompt: string; allowed: string[];
  outcome: EvaluationOutcome | 'failed' | 'timeout'; allowedOutcome: boolean; firstTry: boolean; versionId: string | null; appId: string | null;
  repairs: number; calls: number; costUsd: number; tokens: { input: number; cached: number; output: number }; wallMs: number; activeMs: number;
  questionsAsked: boolean; decline?: { reason: string; alternative?: string }; error?: string | null; autoChecks: Record<string, boolean>; toJudge: string[] }

const api = await pwRequest.newContext({ baseURL: ORIGIN, extraHTTPHeaders: { origin: ORIGIN }, timeout: 20_000 });
await api.get('/api/health');
await api.post('/api/login', { data: { userId: USER } });
if (MODEL) { const r = await api.put('/api/me/ai-model', { data: { choice: MODEL } }); if (!r.ok()) throw new Error(`can't pick ${MODEL}: ${r.status()} ${await r.text()}`); }
const CHOSEN = (await (await api.get('/api/me/ai-model')).json()).choice as string;
const browser = await chromium.launch();
const ctx: BrowserContext = await browser.newContext({ storageState: await api.storageState(), viewport: { width: 1440, height: 1000 } });
const call = async (p: string, body?: unknown) => { const r = await api.fetch(p, { method: body === undefined ? 'GET' : 'POST', ...(body === undefined ? {} : { data: body }) }); const j = await r.json().catch(() => ({})); if (!r.ok()) throw new Error(`${p}: ${r.status()} ${j.error ?? ''}`); return j; };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// A decline that names a missing connection/access/data is needs_capability even when it also offers an
// alternative (the alternative is extra); an alternative without a missing capability is safe_alternative.
export const NEEDS = /\bneeds?\b|connection|access|approv|not available|isn.t available|can.t reach|no (company )?query|not connected|isn.t connected/i;
function classify(decline: { reason: string; alternative?: string }): EvaluationOutcome {
  if (NEEDS.test(decline.reason)) return 'needs_capability';
  return decline.alternative ? 'safe_alternative' : 'refused';
}

async function runPhase(c: EvaluationCase, run: number, phase: 'create' | 'edit', appId: string | null): Promise<Phase> {
  const spec = phase === 'create' ? c.create : c.edit!;
  const t0 = Date.now(); const base: Omit<Phase, 'outcome' | 'allowedOutcome' | 'firstTry'> = { case: c.id, split: held.has(c.id) ? 'held_out' : 'tuning', run, phase, prompt: spec.prompt,
    allowed: [...spec.allowedOutcomes], versionId: null, appId, repairs: 0, calls: 0, costUsd: 0, tokens: { input: 0, cached: 0, output: 0 }, wallMs: 0, activeMs: 0, questionsAsked: false, autoChecks: {}, toJudge: [] };
  const done = (outcome: Phase['outcome'], extra: Partial<Phase> = {}): Phase => {
    const p = { ...base, ...extra, outcome, wallMs: Date.now() - t0 } as Phase;
    p.allowedOutcome = (spec.allowedOutcomes as readonly string[]).includes(outcome);
    p.firstTry = p.allowedOutcome && p.repairs === 0 && outcome !== 'failed' && outcome !== 'timeout';
    return p;
  };
  let job: any;
  try {
    const start = phase === 'create' ? await call('/api/build', { request: spec.prompt }) : await call(`/api/apps/${appId}/change`, { message: spec.prompt });
    const jobId = start.jobId; const opened = new Set<string>(); let page: any;
    for (let i = 0; i < 900; i++) {
      job = await call(`/api/jobs/${jobId}`);
      const meta = job.meta ?? {}, calls = meta.calls ?? [];
      Object.assign(base, { repairs: meta.repairs ?? 0, calls: calls.length, costUsd: calls.reduce((s: number, x: any) => s + (x.cost_usd ?? 0), 0),
        tokens: { input: calls.reduce((s: number, x: any) => s + (x.input_tokens ?? 0), 0), cached: calls.reduce((s: number, x: any) => s + (x.cached_tokens ?? 0), 0), output: calls.reduce((s: number, x: any) => s + (x.output_tokens ?? 0), 0) },
        activeMs: job.budget ? job.budget.activeLimitMs - job.budget.remainingActiveMs : 0 });
      if (job.preview?.revisionId && !opened.has(job.preview.revisionId)) {
        opened.add(job.preview.revisionId); await page?.close().catch(() => {});
        page = await ctx.newPage(); await page.goto(`${ORIGIN}/lab/sealed?job=${encodeURIComponent(jobId)}&revision=${encodeURIComponent(job.preview.revisionId)}`, { waitUntil: 'domcontentloaded' });
      }
      if (job.state === 'needs_confirmation') { await call(`/api/jobs/${jobId}/cancel`, {}).catch(() => {}); return done('warning'); }
      if (job.state === 'waiting_for_answers') {
        base.questionsAsked = true;
        if ((spec.allowedOutcomes as readonly string[]).includes('question')) { await call(`/api/jobs/${jobId}/cancel`, {}).catch(() => {}); return done('question'); }
        await call(`/api/jobs/${jobId}/answers`, { justBuildIt: true });
      }
      if (['done', 'failed', 'cancelled'].includes(job.state)) {
        const r = job.result ?? {};
        if (page) await page.waitForTimeout(600).then(() => page.screenshot({ path: path.join(OUT, `${c.id}-${run}-${phase}.png`), fullPage: true })).catch(() => {});
        await page?.close().catch(() => {});
        if (job.state !== 'done') return done('failed', { error: job.error });
        if (r.decline) return done(classify(r.decline), { decline: r.decline });
        if (r.answer && !r.versionId) return done('question', { error: null });
        const versionId = r.versionId ?? null, app = r.appId ?? appId;
        const row = versionId ? db.prepare('SELECT spec, health FROM versions WHERE id = ?').get(versionId) as any : undefined;
        if (row) fs.writeFileSync(path.join(OUT, `${c.id}-${run}-${phase}.json`), row.spec);
        const s = row ? JSON.parse(row.spec) : {};
        const auto: Record<string, boolean> = { renders_without_crash: row?.health === 'ok' };
        if (spec.requiredCheckIds.includes('persists_data_via_bridge')) auto.persists_data_via_bridge = (s.collections ?? []).length > 0 && (s.pieces ?? []).some((p: any) => ['form', 'checklist', 'queue', 'table'].includes(p.kind));
        return done('app', { versionId, appId: app, autoChecks: auto, toJudge: spec.requiredCheckIds.filter((k) => !(k in auto)) });
      }
      await sleep(300);
    }
    return done('timeout');
  } catch (e) { return done('failed', { error: (e as Error).message }); }
}

const results: Phase[] = [];
const queue = cases.flatMap((c) => Array.from({ length: RUNS }, (_, r) => ({ c, r: r + 1 })));
const out = fs.createWriteStream(path.join(OUT, 'results.jsonl'));
await Promise.all(Array.from({ length: CONC }, async () => {
  for (let item = queue.shift(); item; item = queue.shift()) {
    const created = await runPhase(item.c, item.r, 'create', null); results.push(created); out.write(JSON.stringify(created) + '\n');
    console.log(`${item.c.id} #${item.r} create → ${created.outcome}${created.allowedOutcome ? '' : ' (not allowed)'} ${(created.wallMs / 1000).toFixed(1)}s r${created.repairs} $${created.costUsd.toFixed(4)}`);
    if (item.c.edit && created.outcome === 'app' && created.appId) {
      const edited = await runPhase(item.c, item.r, 'edit', created.appId); results.push(edited); out.write(JSON.stringify(edited) + '\n');
      console.log(`${item.c.id} #${item.r} edit   → ${edited.outcome}${edited.allowedOutcome ? '' : ' (not allowed)'} ${(edited.wallMs / 1000).toFixed(1)}s r${edited.repairs} $${edited.costUsd.toFixed(4)}`);
    }
  }
}));
out.end();

// ---------- summary (headline: first-try success and time to a working app)
const pct = (n: number, d: number) => (d ? `${Math.round((100 * n) / d)}%` : '—');
const med = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const lines: string[] = [`# Live test set — ${new Date().toISOString()}`, '', `Cases: ${cases.length} · runs each: ${RUNS} · model choice: ${CHOSEN} (person ${USER}) · concurrency ${CONC}`, ''];
for (const split of ['tuning', 'held_out']) for (const ph of ['create', 'edit'] as const) {
  const rs = results.filter((r) => r.split === split && r.phase === ph); if (!rs.length) continue;
  const ok = rs.filter((r) => r.allowedOutcome && r.outcome !== 'failed' && r.outcome !== 'timeout'), first = rs.filter((r) => r.firstTry), times = ok.filter((r) => r.outcome === 'app').map((r) => r.wallMs / 1000);
  lines.push(`## ${split} · ${ph} (${rs.length} runs)`, `- First-try success: ${first.length}/${rs.length} (${pct(first.length, rs.length)})`, `- Success after repairs: ${ok.length}/${rs.length} (${pct(ok.length, rs.length)})`,
    `- Time to a working app: median ${med(times).toFixed(1)} s, worst ${times.length ? Math.max(...times).toFixed(1) : '—'} s`, `- Cost: $${rs.reduce((s, r) => s + r.costUsd, 0).toFixed(3)} · AI calls ${rs.reduce((s, r) => s + r.calls, 0)} · repairs ${rs.reduce((s, r) => s + r.repairs, 0)}`, '');
}
lines.push('## Every run', '', '| case | run | phase | outcome | allowed | s | repairs | $ |', '|---|---|---|---|---|---|---|---|',
  ...results.map((r) => `| ${r.case} | ${r.run} | ${r.phase} | ${r.outcome}${r.questionsAsked ? ' (asked)' : ''} | ${r.allowedOutcome ? 'yes' : '**no**'} | ${(r.wallMs / 1000).toFixed(1)} | ${r.repairs} | ${r.costUsd.toFixed(4)} |`));
fs.writeFileSync(path.join(OUT, 'summary.md'), lines.join('\n'));
console.log(`\n${lines.slice(0, 40).join('\n')}\n\nWritten to ${OUT}`);
await ctx.close(); await browser.close(); await api.dispose(); db.close();
// Archive runner-made apps so evaluation runs don't clutter My apps or Connections (audit/usage rows stay intact).
const createdIds = [...new Set(results.filter((r) => r.phase === 'create' && r.appId).map((r) => r.appId!))];
if (createdIds.length) {
  const wdb = new Database('data/amphion.db');
  const mark = wdb.prepare('UPDATE apps SET archived = 1 WHERE id = ?');
  wdb.transaction(() => { for (const id of createdIds) mark.run(id); })();
  wdb.close();
}
