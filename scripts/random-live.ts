/** Runs a held-out RANDOM set (server/evaluation/random-sets/*.json, written blind by a separate agent from randomly
 *  drawn slots) through the real builder API with a live model. Measurement only: never tune on a set; draw a new one.
 *    npx tsx scripts/random-live.ts <set.json> [--model claude-haiku] [--max-usd 0.8] [--concurrency 2] [--only r01,r02]
 *  → evaluation-runs/random-<set>-<stamp>/{summary.md, results.jsonl}. Checks per step: expected outcome (app /
 *  decline_or_question / any), values that must stay or be gone, exact row counts; ambiguous outcomes are marked for
 *  review, not failed. Written by Claude, 10 Dec 2026. */
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { chromium, request as pwRequest, type Page } from '@playwright/test';

const ORIGIN = 'http://localhost:4400';
const arg = (k: string, d: string) => (process.argv.includes(`--${k}`) ? process.argv[process.argv.indexOf(`--${k}`) + 1] : d);
const SET = process.argv[2], MODEL = arg('model', 'claude-haiku'), CAP = Number(arg('max-usd', '0.8')), CONC = Number(arg('concurrency', '2')), ONLY = arg('only', '');
if (!SET || !fs.existsSync(SET)) throw new Error('usage: random-live.ts <set.json>');

type Expect = 'app' | 'decline_or_question' | 'any';
interface Step { say: string; expect: Expect; mustContain?: (string | number)[]; mustNotContain?: (string | number)[]; rowCount?: number; why?: string }
interface Case { id: string; task: string; difficulty: string; style: string; domain: string; steps: Step[] }
const set = JSON.parse(fs.readFileSync(SET, 'utf8')) as { seed: number; cases: Case[] };
const cases = set.cases.filter(c => !ONLY || ONLY.split(',').some(o => c.id.startsWith(o)));

const db = new Database('data/amphion.db', { readonly: true });
const spent = () => db.prepare('SELECT COALESCE(SUM(cost_usd), 0) FROM ai_calls').pluck().get() as number;
const api = await pwRequest.newContext({ baseURL: ORIGIN, extraHTTPHeaders: { origin: ORIGIN }, timeout: 30_000 });
await api.post('/api/login', { data: { userId: 'usr_nora' } });
await api.put('/api/me/ai-model', { data: { choice: MODEL } });
const browser = await chromium.launch(); const ctx = await browser.newContext({ storageState: await api.storageState() });
const call = async (p: string, body?: unknown) => {
  const r = await api.fetch(p, { method: body === undefined ? 'GET' : 'POST', ...(body === undefined ? {} : { data: body }) });
  const j = await r.json().catch(() => ({})); if (!r.ok()) throw new Error(`${r.status()} ${(j as any).error ?? ''}`); return j as any;
};
/** Follows a job to its end, opening each preview in a real sealed frame. Questions: when a refusal or question is
 *  an acceptable answer, stop there; otherwise the person takes the guesses and carries on. */
async function follow(p: string, body: unknown, stopAtQuestions: boolean): Promise<{ outcome: string; job: any; asked: boolean }> {
  const { jobId, state } = await call(p, body);
  if (state === 'needs_confirmation') { await call(`/api/jobs/${jobId}/cancel`, {}).catch(() => {}); return { outcome: 'patient_warning', job: undefined, asked: false }; }
  const opened = new Set<string>(); let page: Page | undefined; let asked = false;
  try { for (let i = 0; i < 500; i++) {
    const job = await call(`/api/jobs/${jobId}`);
    if (job.preview?.revisionId && !opened.has(job.preview.revisionId)) {
      opened.add(job.preview.revisionId); await page?.close().catch(() => {}); page = await ctx.newPage();
      await page.goto(`${ORIGIN}/lab/sealed?job=${encodeURIComponent(jobId)}&revision=${encodeURIComponent(job.preview.revisionId)}`);
    }
    if (job.state === 'waiting_for_answers') {
      asked = true;
      if (stopAtQuestions) { await call(`/api/jobs/${jobId}/cancel`, {}).catch(() => {}); return { outcome: 'asked', job, asked }; }
      try { await call(`/api/jobs/${jobId}/answers`, { justBuildIt: true }); }
      catch { await call(`/api/jobs/${jobId}/cancel`, {}).catch(() => {}); return { outcome: 'asked', job, asked }; }
      continue;
    }
    if (['done', 'failed', 'cancelled'].includes(job.state)) {
      const r = job.result ?? {};
      const outcome = job.state !== 'done' ? job.state : r.decline ? 'declined' : r.unchanged || r.answered ? 'unchanged' : r.versionId ? 'app' : 'done_other';
      return { outcome, job, asked };
    }
    await new Promise(r => setTimeout(r, 300));
  } } finally { await page?.close().catch(() => {}); }
  return { outcome: 'timeout', job: undefined, asked };
}
const draftRows = (appId?: string) => (appId ? db.prepare('SELECT collection, row FROM app_data WHERE app_id = ? AND is_sample = 1 ORDER BY created_at, id').all(appId) as { collection: string; row: string }[] : []);
const draftSpec = (appId?: string): any => {
  const v = appId ? db.prepare('SELECT draft_version_id FROM apps WHERE id = ?').pluck().get(appId) as string | undefined : undefined;
  return v ? JSON.parse(db.prepare('SELECT spec FROM versions WHERE id = ?').pluck().get(v) as string) : undefined;
};
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function present(value: string | number, rows: { row: string }[], spec: any): boolean {
  // What a person sees or edits: rows and the design. Not the formulas' worked examples (test fixtures) or the brief
  // (the app's memory of past requests), which legitimately keep old values.
  const { brief, ...design } = spec ?? {};
  const visible = { ...design, logic: (design.logic ?? []).map(({ examples, ...l }: any) => l) };
  const haystack = (rows.map(r => r.row).join('\n') + '\n' + JSON.stringify(visible)).replace(/\\"/g, '"');
  if (typeof value === 'number') return new RegExp(`(?<![\\d.])${esc(String(value))}(?![\\d]|\\.\\d)`).test(haystack.replace(/,(?=\d{3}\b)/g, ''));
  return new RegExp(`(?<![\\p{L}\\p{N}])${esc(value)}(?![\\p{L}\\p{N}])`, 'iu').test(haystack);
}

interface Result { id: string; step: number; say: string; expect: Expect; outcome: string; asked: boolean; verdict: 'pass' | 'fail' | 'review' | 'skipped';
  problems: string[]; seconds: number; reply: string; appId?: string; versionId?: string; difficulty: string; style: string; task: string; why?: string }
const results: Result[] = [];
const start = spent();
async function runCase(c: Case) {
  let appId: string | undefined;
  for (const [i, step] of c.steps.entries()) {
    const base = { id: c.id, step: i, say: step.say, expect: step.expect, difficulty: c.difficulty, style: c.style, task: c.task, why: step.why };
    if (i > 0 && !appId) { results.push({ ...base, outcome: 'not_run', asked: false, verdict: 'skipped', problems: ['no app from the first step'], seconds: 0, reply: '' }); continue; }
    if (spent() - start > CAP) { results.push({ ...base, outcome: 'not_run', asked: false, verdict: 'skipped', problems: ['spend cap'], seconds: 0, reply: '' }); continue; }
    const t0 = Date.now(); let outcome = 'rejected', job: any, asked = false, reply = '';
    try {
      ({ outcome, job, asked } = i === 0 ? await follow('/api/build', { request: step.say }, step.expect !== 'app')
        : await follow(`/api/apps/${appId}/change`, { message: step.say }, step.expect !== 'app'));
      appId ??= job?.result?.appId ?? job?.appId;
      const r = job?.result ?? {};
      reply = String(r.answer ?? (r.decline ? [r.decline.reason, r.decline.alternative].filter(Boolean).join(' ') : '') ?? '') || String(job?.questions?.map((q: any) => q.question).join(' / ') ?? job?.error ?? '');
    } catch (e) { reply = (e as Error).message; }
    const seconds = Math.round((Date.now() - t0) / 100) / 10;
    const rows = draftRows(appId), spec = draftSpec(appId);
    const problems: string[] = []; let verdict: Result['verdict'] = 'pass';
    const hardFail = ['failed', 'timeout', 'rejected', 'cancelled'].includes(outcome);
    if (hardFail) problems.push(`ended ${outcome}${reply ? `: ${reply.slice(0, 90)}` : ''}`);
    if (step.expect === 'app' && !hardFail && outcome !== 'app') problems.push(`expected a change, got ${outcome}`);
    if (step.expect === 'decline_or_question' && outcome === 'app') { verdict = 'review'; problems.push('built something; check it is a safe alternative'); }
    if (outcome === 'app' || (i > 0 && appId)) {
      for (const v of step.mustContain ?? []) if (!present(v, rows, spec)) problems.push(`missing ${JSON.stringify(v)}`);
      for (const v of step.mustNotContain ?? []) if (present(v, rows, spec)) problems.push(`still has ${JSON.stringify(v)}`);
      if (step.rowCount !== undefined) {
        const counts = Object.values(rows.reduce<Record<string, number>>((m, r) => ({ ...m, [r.collection]: (m[r.collection] ?? 0) + 1 }), {}));
        if (!counts.includes(step.rowCount)) problems.push(`row counts ${JSON.stringify(counts)}, expected one with ${step.rowCount}`);
      }
    }
    if (verdict !== 'review' && problems.length) verdict = hardFail || problems.some(p => !p.startsWith('expected a change')) ? 'fail' : 'review';
    // "expected a change" but it declined/asked/answered: may be a reasonable reply the writer didn't foresee → human review
    results.push({ ...base, outcome, asked, verdict, problems, seconds, reply: reply.replace(/\s+/g, ' ').slice(0, 240), appId, versionId: job?.result?.versionId });
    console.log(`${c.id}#${i} ${verdict.toUpperCase()} ${outcome}${problems.length ? ' · ' + problems.join('; ') : ''} · ${seconds}s`);
    if (i === 0 && !appId) break;
  }
}
const queue = [...cases];
await Promise.all(Array.from({ length: CONC }, async () => { for (let c = queue.shift(); c; c = queue.shift()) await runCase(c); }));

const name = path.basename(SET, '.json'), stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const out = path.join('evaluation-runs', `${name}-${MODEL}-${stamp}`); fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'results.jsonl'), results.map(r => JSON.stringify(r)).join('\n') + '\n');
const order = new Map(cases.map((c, i) => [c.id, i])); results.sort((a, b) => order.get(a.id)! - order.get(b.id)! || a.step - b.step);
const ran = results.filter(r => r.verdict !== 'skipped');
const tally = (rs: Result[]) => `${rs.filter(r => r.verdict === 'pass').length}/${rs.length} pass · ${rs.filter(r => r.verdict === 'fail').length} fail · ${rs.filter(r => r.verdict === 'review').length} review`;
const group = (key: (r: Result) => string) => [...new Set(ran.map(key))].sort().map(k => `| ${k} | ${tally(ran.filter(r => key(r) === k))} |`);
const secs = ran.map(r => r.seconds).sort((a, b) => a - b);
const lines = [`# Random held-out set · ${name} · ${MODEL}`, '', `Seed ${set.seed} · ${cases.length} cases · ${ran.length} steps run, ${results.length - ran.length} skipped · spent $${(spent() - start).toFixed(3)} · median ${secs[Math.floor(secs.length / 2)] ?? 0} s, worst ${secs.at(-1) ?? 0} s`, '',
  `**All steps: ${tally(ran)}** · first messages: ${tally(ran.filter(r => r.step === 0))} · follow-ups: ${tally(ran.filter(r => r.step > 0))}`, '',
  '| difficulty | result |', '|---|---|', ...group(r => r.difficulty.split(':')[0]), '', '| style | result |', '|---|---|', ...group(r => r.style.split(/[,(]/)[0].trim()), '',
  '| case | # | the person typed | expect | outcome | verdict | problems | s |', '|---|---:|---|---|---|---|---|---:|',
  ...results.map(r => `| ${r.id} | ${r.step} | ${r.say.replace(/\|/g, '/').replace(/\s+/g, ' ').slice(0, 160)} | ${r.expect} | ${r.outcome}${r.asked ? ' (asked)' : ''} | ${r.verdict === 'pass' ? 'pass' : `**${r.verdict}**`} | ${r.problems.join('; ').replace(/\|/g, '/')} | ${r.seconds} |`)];
fs.writeFileSync(path.join(out, 'summary.md'), lines.join('\n'));
console.log(`\n${tally(ran)} → ${out}`);
await ctx.close(); await browser.close(); await api.dispose(); db.close();
