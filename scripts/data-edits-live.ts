/** New apps from the person's own numbers, then small data edits, through the real builder API with a live model.
 *    npx tsx scripts/data-edits-live.ts [--model claude-haiku] [--max-usd 0.6] [--only id,id] [--dry-run]   (against `npm start`)
 *  → evaluation-runs/data-edits-<stamp>.md. Checks the stored draft rows and the spec, not only the reply:
 *  a new app must not be refused or fail, must keep the values the person typed (no made-up rows in their place),
 *  and a small edit (change a value, add or remove a row, add or rename a field, add a missing piece) must land.
 *  Prompts are written the way staff type, good and sloppy. Written by Claude, 10 Dec 2026. */
import fs from 'node:fs';
import Database from 'better-sqlite3';
import { chromium, request as pwRequest, type Page } from '@playwright/test';

const ORIGIN = 'http://localhost:4400';
const arg = (k: string, d: string) => (process.argv.includes(`--${k}`) ? process.argv[process.argv.indexOf(`--${k}`) + 1] : d);
const MODEL = arg('model', 'claude-haiku'), CAP = Number(arg('max-usd', '0.6')), DRY = process.argv.includes('--dry-run'), ONLY = arg('only', '');

type Row = Record<string, unknown>;
interface State { state: string; reply: string; spec?: any; rows: Row[] }
interface Step { say: string; expect: string; check: (s: State) => string[] }
interface Case { id: string; steps: Step[] }

const GENERIC = /try saying what to change in a different way/i;
const text = (rows: Row[]) => JSON.stringify(rows).toLowerCase();
const nums = (rows: Row[]) => new Set(rows.flatMap(r => Object.values(r)).flatMap(v => (typeof v === 'number' ? [v] : typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim()) ? [Number(v)] : [])));
const has = (rows: Row[], ...words: string[]) => words.filter(w => !text(rows).includes(w.toLowerCase())).map(w => `missing "${w}"`);
const hasNums = (rows: Row[], ...ns: number[]) => ns.filter(n => !nums(rows).has(n)).map(n => `missing value ${n}`);
const count = (rows: Row[], n: number) => (rows.length === n ? [] : [`${rows.length} rows, expected ${n}`]);
const built = (s: State) => (s.state === 'done' ? [] : [`ended ${s.state}: ${s.reply.slice(0, 80)}`]);
const kinds = (s: State) => (s.spec?.pieces ?? []).map((p: any) => (p.kind === 'chart' ? `chart.${p.chart}` : p.kind)) as string[];
const fieldLabels = (s: State) => (s.spec?.collections ?? []).flatMap((c: any) => c.fields.map((f: any) => String(f.label).toLowerCase())) as string[];
// Whole-word match, so "Fir" doesn't match "first".
const rowFor = (rows: Row[], name: string) => rows.find(r => new RegExp(`\\b${name}\\b`, 'i').test(JSON.stringify(r)));

const CASES: Case[] = [
  { id: 'spend-variance', steps: [
    { say: 'Q4 spend check. Software: budget 1200, spent 1350. Travel: budget 800, spent 620. Training: budget 500, spent 540. Show over/under per line and the total difference.',
      expect: 'built from their three lines, not made-up ones', check: s => [...built(s), ...hasNums(s.rows, 1200, 1350, 800, 620, 500, 540), ...count(s.rows, 3)] },
    { say: 'travel spend was actually 660', expect: 'travel now 660, other lines unchanged',
      check: s => [...built(s), ...hasNums(s.rows, 660, 1350, 540), ...(nums(s.rows).has(620) ? ['620 still there'] : []), ...count(s.rows, 3)] },
  ] },
  { id: 'pilot-clinics', steps: [
    { say: 'Track our 4 pilot clinics: DEMO Oak (live), DEMO Elm (training), DEMO Ash (contract), DEMO Fir (live)',
      expect: 'four clinics with their stages', check: s => [...built(s), ...has(s.rows, 'DEMO Oak', 'DEMO Elm', 'DEMO Ash', 'DEMO Fir'), ...count(s.rows, 4)] },
    { say: 'elm went live today', expect: 'Elm marked live, still 4 rows',
      check: s => [...built(s), ...count(s.rows, 4), ...(/live/i.test(JSON.stringify(rowFor(s.rows, 'Elm') ?? {})) ? [] : ['Elm not live'])] },
    { say: 'add DEMO Birch, they just signed the contract', expect: 'a 5th row for Birch',
      check: s => [...built(s), ...has(s.rows, 'DEMO Birch'), ...count(s.rows, 5)] },
    { say: 'remove Fir, they churned', expect: 'Fir gone, 4 rows', check: s => [...built(s), ...(rowFor(s.rows, 'Fir') ? ['Fir still there'] : []), ...count(s.rows, 4)] },
    { say: 'add a column for the CS owner', expect: 'an owner field; rows kept',
      check: s => [...built(s), ...(fieldLabels(s).some(l => /owner|cs/.test(l)) ? [] : ['no owner field']), ...count(s.rows, 4)] },
    { say: 'call the status column Stage', expect: 'the field label reads Stage',
      check: s => [...(['done', 'declined'].includes(s.state) ? [] : [`ended ${s.state}`]), ...(fieldLabels(s).includes('stage') ? [] : [`labels: ${fieldLabels(s).join(', ')}`]), ...count(s.rows, 4)] },
  ] },
  { id: 'fax-backlog-sloppy', steps: [
    { say: 'need smth for fax backlog by day mon 42 tue 37 wed 51 thu 29', expect: 'built with their four days',
      check: s => [...built(s), ...hasNums(s.rows, 42, 37, 51, 29), ...count(s.rows, 4)] },
    { say: 'fri 33', expect: 'Friday added', check: s => [...built(s), ...hasNums(s.rows, 42, 37, 51, 29, 33), ...count(s.rows, 5)] },
  ] },
  { id: 'denials-pie', steps: [
    { say: 'pie chart of denials by reason: missing auth 12, wrong code 7, eligibility 5', expect: 'a pie with their three reasons',
      check: s => [...built(s), ...hasNums(s.rows, 12, 7, 5), ...count(s.rows, 3), ...(kinds(s).some(k => /pie|donut|custom/.test(k)) ? [] : [`pieces: ${kinds(s).join(', ')}`])] },
    { say: 'wrong code is 9 not 7', expect: 'wrong code now 9',
      check: s => [...built(s), ...hasNums(s.rows, 12, 9, 5), ...(nums(s.rows).has(7) ? ['7 still there'] : []), ...count(s.rows, 3)] },
  ] },
  { id: 'count-then-queue', steps: [
    { say: 'referral pile on the huddle screen, how many still open?', expect: 'builds something with a count', check: s => built(s) },
    { say: 'now the actual queue too, full width under the count', expect: 'a list/queue/table added',
      check: s => [...built(s), ...(kinds(s).some(k => /queue|list|table|kanban/.test(k)) ? [] : [`pieces: ${kinds(s).join(', ')}`]), ...(GENERIC.test(s.reply) ? ['generic "nothing changed"'] : [])] },
  ] },
  { id: 'already-true', steps: [
    { say: 'Onboarding checklist for a new DME customer: contract signed, fax line set up, Brightree access, staff training, go-live call',
      expect: 'their five steps (per customer is fine)', check: s => [...built(s), ...has(s.rows, 'Contract signed', 'Fax line', 'Brightree', 'training', 'Go-live call'), ...(s.rows.length % 5 === 0 && s.rows.length ? [] : [`${s.rows.length} rows, not a multiple of 5`])] },
    { say: 'make sure brightree access is on the list', expect: 'says it is already there, or keeps it; never the generic reply',
      check: s => [...(['done', 'declined'].includes(s.state) ? [] : [`ended ${s.state}`]), ...has(s.rows, 'Brightree'), ...(GENERIC.test(s.reply) ? ['generic "nothing changed"'] : [])] },
  ] },
  { id: 'calculator-numbers', steps: [
    { say: 'seat price calculator, 49 per seat per month, 10% off if they pay yearly', expect: 'built, no refusal',
      check: s => [...built(s), ...(JSON.stringify(s.spec ?? {}).includes('49') ? [] : ['49 not in the app'])] },
    { say: 'price went up to 59', expect: '59 used, 49 gone',
      check: s => [...built(s), ...(JSON.stringify(s.spec ?? {}).includes('59') ? [] : ['59 not in the app'])] },
  ] },
];

if (DRY) { for (const c of CASES) for (const s of c.steps) console.log(`${c.id}\t${s.say}\t→ ${s.expect}`); process.exit(0); }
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
async function follow(path: string, body: unknown): Promise<{ state: string; job: any }> {
  const { jobId, state } = await call(path, body);
  if (state === 'needs_confirmation') { await call(`/api/jobs/${jobId}/cancel`, {}).catch(() => {}); return { state: 'warning', job: undefined }; }
  const opened = new Set<string>(); let page: Page | undefined;
  try { for (let i = 0; i < 400; i++) {
    const job = await call(`/api/jobs/${jobId}`);
    if (job.preview?.revisionId && !opened.has(job.preview.revisionId)) {
      opened.add(job.preview.revisionId); await page?.close().catch(() => {}); page = await ctx.newPage();
      await page.goto(`${ORIGIN}/lab/sealed?job=${encodeURIComponent(jobId)}&revision=${encodeURIComponent(job.preview.revisionId)}`);
    }
    // a person who typed everything they know takes the guesses ("Build with these")
    if (job.state === 'waiting_for_answers') { await call(`/api/jobs/${jobId}/answers`, { justBuildIt: true }); continue; }
    if (['done', 'failed', 'cancelled'].includes(job.state)) return { state: job.result?.decline ? 'declined' : job.state, job };
    await new Promise(r => setTimeout(r, 300));
  } } finally { await page?.close().catch(() => {}); }
  return { state: 'timeout', job: undefined };
}
const draftRows = (appId?: string): Row[] => (appId ? (db.prepare('SELECT row FROM app_data WHERE app_id = ? AND is_sample = 1 ORDER BY created_at, id').pluck().all(appId) as string[]).map(r => JSON.parse(r)) : []);
const draftSpec = (appId?: string) => {
  const v = appId ? db.prepare('SELECT draft_version_id FROM apps WHERE id = ?').pluck().get(appId) as string | undefined : undefined;
  return v ? JSON.parse(db.prepare('SELECT spec FROM versions WHERE id = ?').pluck().get(v) as string) : undefined;
};

const start = spent();
const lines = ['# New apps from the person\'s numbers, then small data edits (live model)', '', `Run ${new Date().toISOString()} · ${MODEL} · cap $${CAP}`, '',
  '| case | step | the person typed | expected | what happened | s | pass |', '|---|---:|---|---|---|---:|---|'];
let passed = 0, ran = 0;
for (const c of CASES) {
  if (ONLY && !ONLY.split(',').includes(c.id)) continue;
  let appId: string | undefined;
  for (const [i, step] of c.steps.entries()) {
    if (spent() - start > CAP) { lines.push(`| ${c.id} | ${i} | skipped: spend cap reached | | | | |`); break; }
    const t0 = Date.now();
    let s: State = { state: 'rejected', reply: '', rows: [] };
    try {
      const { state, job } = i === 0 ? await follow('/api/build', { request: step.say }) : await follow(`/api/apps/${appId}/change`, { message: step.say });
      appId ??= job?.result?.appId ?? job?.appId;
      const reply = job?.result?.answer ?? job?.result?.decline?.reason ?? job?.result?.note ?? job?.error ?? '';
      s = { state, reply: String(reply), spec: draftSpec(appId), rows: draftRows(appId) };
    } catch (e) { s.reply = (e as Error).message; }
    const seconds = Math.round((Date.now() - t0) / 100) / 10;
    const problems = step.check(s); ran++; if (!problems.length) passed++;
    const what = `${s.state}, ${s.rows.length} rows: ${s.reply.replace(/\s+/g, ' ').slice(0, 140)}`;
    lines.push(`| ${c.id} | ${i} | ${step.say.replace(/\|/g, '/')} | ${step.expect} | ${what.replace(/\|/g, '/')}${problems.length ? ` **(${problems.join('; ')})**` : ''} | ${seconds} | ${problems.length ? '**no**' : 'yes'} |`);
    console.log(`${c.id}#${i}: ${problems.length ? 'FAIL ' + problems.join('; ') : 'pass'} · ${what.slice(0, 120)} · ${seconds}s`);
    if (!appId) break;
  }
}
lines.splice(3, 0, `**${passed} of ${ran} steps passed** · spent $${(spent() - start).toFixed(3)}`, '');
const out = `evaluation-runs/data-edits-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.md`;
fs.writeFileSync(out, lines.join('\n')); console.log(`\n${passed}/${ran} → ${out}`);
await ctx.close(); await browser.close(); await api.dispose(); db.close();
