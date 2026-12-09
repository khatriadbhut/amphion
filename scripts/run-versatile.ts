// Real builder jobs, including their sealed preview handshake. Run from the repo root.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { setTimeout as sleep } from 'node:timers/promises';
import Database from 'better-sqlite3';
import { chromium, request, type BrowserContext, type Frame, type Page } from '@playwright/test';
import type { AppSpec, Piece } from '../shared/app-spec.js';
import { layoutForPieces } from '../shared/layout/for-spec.js';
import type { Layout } from '../shared/layout/types.js';
import { VERSATILE_CASES, VIEWS, matchesDetector, pieceName, type Check, type Step, type VersatileCase, type View } from '../server/evaluation/versatile-cases.js';

const { values: flags } = parseArgs({ options: {
  help: { type: 'boolean', short: 'h' }, 'dry-run': { type: 'boolean' }, only: { type: 'string' },
  model: { type: 'string', default: 'claude-haiku' }, concurrency: { type: 'string', default: '2' },
  user: { type: 'string', default: 'usr_nora' }, label: { type: 'string', default: 'baseline' },
  'max-usd': { type: 'string', default: '4' }, set: { type: 'string', default: 'versatile' },
} });
if (flags.help) {
  console.log(`npx tsx scripts/run-versatile.ts [--set versatile|heldout] [--only id,id] [--label baseline|after] [--model claude-haiku|claude-sonnet|gemini]
  [--concurrency 2] [--user usr_nora] [--max-usd 4] [--dry-run]
Defaults: versatile, baseline, claude-haiku, 2 workers, usr_nora, $4. Dry-run lists the manifest without browser, API or DB access.
The cap stops admission of cases and follow-ups at the run's measured cost. Already running jobs can still settle.
Each run writes evaluation-runs/<set>-<label>-<model>-<stamp>/{results.jsonl,summary.md,specs and screenshots}.`);
  process.exit(0);
}
const { label, model, user, set } = flags;
const concurrency = Number(flags.concurrency), cap = Number(flags['max-usd']);
if ((set !== 'versatile' && set !== 'heldout') || !['baseline', 'after'].includes(label!) || !['claude-haiku', 'claude-sonnet', 'gemini'].includes(model!) ||
    !Number.isSafeInteger(concurrency) || concurrency < 1 || !flags['max-usd']?.trim() || !Number.isFinite(cap) || cap < 0 || !user?.trim()) {
  throw new Error('Invalid arguments. See --help.');
}
const only = flags.only?.split(',').map(id => id.trim());
const heldout = set === 'heldout' ? await import('../server/evaluation/heldout-cases.js') : undefined;
const manifest: readonly VersatileCase<string>[] = heldout?.HELDOUT_CASES ?? VERSATILE_CASES;
const detectors: Readonly<Record<string, (typeof VIEWS)[View]>> = heldout?.HELDOUT_VIEWS ?? VIEWS;
const matchesView = (name: string, pieces: Piece[]) => matchesDetector(detectors[name], pieces);
for (const id of only ?? []) if (!manifest.some(c => c.id === id)) throw new Error('Unknown case: ' + id);
const cases = manifest.filter(c => !only || only.includes(c.id));
if (flags['dry-run']) {
  console.log(JSON.stringify({ cases, detectors }, (_, v) => v instanceof RegExp ? v.source : v, 2));
  process.exit(0);
}

type Outcome = 'app' | 'decline' | 'question' | 'answer' | 'warning' | 'failed' | 'timeout' | 'skipped';
type Verdict = 'pass' | 'fail' | 'n/a' | 'to judge' | 'unmeasured';
interface Job {
  state: string; error?: string; warning?: string; questions?: string | { question: string; options: string[] }[];
  preview?: { revisionId: string }; meta?: { problems?: unknown; model?: string };
  result?: { versionId?: string; appId?: string; answer?: string; decline?: { reason: string; alternative?: string } };
}
interface Version { id: string; n: number; spec: string; summary: string; created_at: string }
interface Snapshot { id: string; spec: AppSpec }
interface StepResult {
  case: string; step: string; prompt: string; expected: Step['expect']; asked: readonly string[];
  delivered: string[]; checks: Partial<Record<Check, Verdict>>; outcome: Outcome;
  appId: string | null; jobId: string | null; versionId: string | null; artifactVersionId: string | null;
  wallMs: number | null; costUsd: number; calls: number; error: string | null; note: string | null;
  questions?: Job['questions']; problems?: unknown; model?: string; arrangedVersionId?: string;
  specFile?: string; viewports: Capture[]; evidenceErrors: string[];
}
const origin = 'http://localhost:4400';
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const out = path.join('evaluation-runs', `${set}-${label}-${model}-${stamp}`);
const results: StepResult[] = [], jobs = new Set<string>();
const db = new Database('data/amphion.db', { readonly: true, fileMustExist: true });
const ledger = db.prepare('SELECT count(*) AS calls, coalesce(sum(cost_usd), 0) AS costUsd FROM ai_calls WHERE request_id = ?');
function usage(id: string) { return ledger.get(id) as { calls: number; costUsd: number }; }
const totalCharged = () => [...jobs].reduce((sum, id) => sum + usage(id).costUsd, 0);
const getVersion = (id: string) => {
  const row = db.prepare('SELECT id, n, spec, summary, created_at FROM versions WHERE id = ?').get(id) as Version | undefined;
  if (!row) throw new Error('Missing saved version ' + id);
  return row;
};
const api = await request.newContext({ baseURL: origin, extraHTTPHeaders: { origin }, timeout: 20_000 });
async function call<T>(url: string, method: 'GET' | 'PUT' | 'POST' = 'GET', data?: unknown): Promise<T> {
  const response = await api.fetch(url, { method, data });
  try {
    if (!response.ok()) throw new Error(`${method} ${url}: ${response.status()} ${await response.text()}`);
    return await response.json() as T;
  } finally { await response.dispose(); }
}
const msg = (e: unknown) => e instanceof Error ? e.message : String(e);
const verdict = (ok: boolean): Verdict => ok ? 'pass' : 'fail';

async function arrange(appId: string, prior: Snapshot): Promise<Snapshot> {
  const app = await call<{ draftVersionId: string; revision: number; layout: Layout }>(`/api/apps/${appId}`);
  if (app.draftVersionId !== prior.id) throw new Error('Draft changed before Arrange');
  // Move the whole group down by one main dot, keeping saved heights and every existing neighbour.
  for (const p of Object.values(app.layout.placed)) { p.y += 4; p.pinned = true; }
  for (const section of app.layout.sections ?? []) section.y += 4;
  // In the long-list scenario leave a real half-row to its right. The creation screenshot
  // tests list/total adjacency. A full-width pinned row would make the edit impossible.
  const list = prior.spec.pieces.find(p => p.kind === 'list');
  if (list && !app.layout.sections?.length) {
    const others = Object.values(app.layout.placed).filter(p => p.id !== list.id);
    Object.assign(app.layout.placed[list.id], { x: 0, w: 24, y: Math.max(4, ...others.map(p => p.y + p.h)) });
  }
  const { versionId } = await call<{ versionId: string }>(`/api/apps/${appId}/layout`, 'PUT', { revision: app.revision, layout: app.layout });
  const spec: AppSpec = JSON.parse(getVersion(versionId).spec);
  const saved = layoutForPieces(spec.pieces, spec.layout);
  if (!samePins(app.layout, saved)) throw new Error('Arrange did not save every pinned rectangle');
  return { id: versionId, spec };
}
function samePins(before: Layout, after: Layout) {
  return before.order.every(id => {
    const a = before.placed[id], b = after.placed[id];
    return b?.pinned && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
  });
}

async function runJob(ctx: BrowserContext, step: Step<string>, r: StepResult) {
  const start = Date.now();
  let previewPage: Page | undefined, revision: string | undefined;
  let terminal = false;
  try {
    const opening = !r.appId;
    const job = await call<{ jobId: string }>(opening ? '/api/build' : `/api/apps/${r.appId}/change`, 'POST',
      opening ? { request: step.prompt } : { message: step.prompt });
    r.jobId = job.jobId;
    jobs.add(job.jobId);
    const url = '/api/jobs/' + job.jobId;
    while (Date.now() - start < 120_000) {
      const j = await call<Job>(url);
      r.problems = j.meta?.problems;
      r.model = j.meta?.model;
      if (j.preview && j.preview.revisionId !== revision) {
        revision = j.preview.revisionId;
        previewPage ??= await ctx.newPage();
        await previewPage.goto(origin + '/lab/sealed?' + new URLSearchParams({ job: job.jobId, revision }), { waitUntil: 'domcontentloaded' });
      }
      if (j.state === 'waiting_for_answers') {
        r.questions = j.questions;
        if (opening && step.expect === 'app') {
          await call(url + '/answers', 'POST', { justBuildIt: true });
        } else {
          r.outcome = 'question';
          r.note = typeof j.questions === 'string' ? j.questions : j.questions?.map(q => q.question).join('\n') ?? null;
          return;
        }
      } else if (j.state === 'needs_confirmation') {
        r.outcome = 'warning'; r.note = j.warning ?? null; return;
      } else if (['done', 'failed', 'cancelled'].includes(j.state)) {
        terminal = true;
        const result = j.result ?? {};
        if (j.state !== 'done') {
          r.outcome = 'failed'; r.error = j.error ?? j.state; r.note = r.error;
        } else if (result.versionId && result.appId) {
          r.versionId = result.versionId; r.appId = result.appId; r.outcome = 'app';
          const v = getVersion(result.versionId);
          r.note = v.summary;
          r.wallMs = Date.parse(v.created_at) - start;
        } else if (result.decline) {
          r.outcome = 'decline'; r.note = [result.decline.reason, result.decline.alternative].filter(Boolean).join('\n');
        } else if (result.answer) {
          r.outcome = 'answer'; r.note = result.answer;
        } else { throw new Error('Terminal job has no version, decline or answer'); }
        return;
      }
      await sleep(200);
    }
    r.outcome = 'timeout'; r.error = 'Timed out waiting for the builder';
  } catch (e) { r.outcome = 'failed'; r.error = msg(e); }
  finally {
    r.wallMs ??= Date.now() - start;
    if (r.jobId && !terminal) {
      try { await call('/api/jobs/' + r.jobId + '/cancel', 'POST', {}); }
      catch (e) { r.evidenceErrors.push('Cancel: ' + msg(e)); }
    }
    await previewPage?.close();
    if (r.jobId) Object.assign(r, usage(r.jobId));
  }
}

async function geometry(frame: Frame) {
  // Keep the callback self-contained so it executes in the opaque sealed document.
  return frame.evaluate(() => {
    const areas = Array.from(document.querySelectorAll<HTMLElement>('[data-area]'), el => {
      const box = el.getBoundingClientRect(), child = el.firstElementChild;
      return { id: el.dataset.area!, x: box.x, y: box.y, w: box.width, h: box.height,
        rows: el.querySelectorAll('.k-list > li').length,
        childHeight: child?.getBoundingClientRect().height ?? 0, scrollHeight: child?.scrollHeight ?? 0,
        overflowY: child ? getComputedStyle(child).overflowY : '', areaOverflowY: getComputedStyle(el).overflowY };
    });
    const overlaps: string[][] = [];
    for (const [i, a] of areas.entries()) for (const b of areas.slice(i + 1)) {
      if (Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 2 &&
          Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 2) overlaps.push([a.id, b.id]);
    }
    const overflow = areas.filter(a => Math.max(a.childHeight, a.scrollHeight) > a.h + 2 &&
      !['auto', 'scroll'].includes(a.overflowY) && !['auto', 'scroll'].includes(a.areaOverflowY)).map(a => a.id);
    return { width: innerWidth, height: innerHeight, areas, overlaps, overflow };
  });
}
type Geometry = Awaited<ReturnType<typeof geometry>>;
interface Capture { width: number; screenshot?: string; geometry?: Geometry; error?: string }

async function capture(ctx: BrowserContext, r: StepResult, v: Version, spec: AppSpec, prefix: string) {
  const page = await ctx.newPage();
  page.setDefaultTimeout(12_000);
  try {
    // The builder deep link requests a saved version by ID and supplies the real draft data bridge.
    // Verify its frame response. Titles alone are ambiguous when two concurrent cases make similar apps.
    const endpoint = origin + '/api/apps/' + r.appId + '/frames';
    const [opened] = await Promise.all([
      page.waitForResponse(res => res.url() === endpoint && res.request().method() === 'POST'),
      page.goto(origin + '/?app=' + encodeURIComponent(r.appId!), { waitUntil: 'domcontentloaded' }),
    ]);
    const ticket = await opened.json();
    if (ticket.versionId !== v.id) throw new Error('Builder mounted a different version');
    await page.locator('body[data-ready="1"]').waitFor();
    const iframe = page.locator(`iframe[title="App preview v${v.n}"]`);
    // Strip only the outer builder chrome. Leave the app CSS, bridge and layout engine untouched.
    await page.addStyleTag({ content: `
      body * { visibility:hidden !important }
      body *:has(iframe[title^="App preview v"]) { display:contents !important }
      iframe[title^="App preview v"] { visibility:visible !important; position:fixed !important; inset:0 !important;
        width:100vw !important; height:100vh !important; max-width:none !important; max-height:none !important;
        margin:0 !important; padding:0 !important; border:0 !important; border-radius:0 !important; }` });
    const frame = await (await iframe.elementHandle())?.contentFrame();
    if (!frame || new URL(frame.url()).origin !== 'http://127.0.0.1:4401') throw new Error('Missing sealed frame');
    for (const width of [1440, 1024]) {
      const evidence: Capture = { width };
      r.viewports.push(evidence);
      try {
        await page.setViewportSize({ width, height: 900 });
        await frame.waitForFunction(w => innerWidth === w && innerHeight === 900, width);
        await frame.evaluate(() => document.fonts.ready.then(() => true));
        await frame.locator('[data-area]').first().waitFor({ state: 'attached' });
        // Let the grid finish its 170ms resize debounce and 340ms position transition.
        await sleep(650);
        const measured = await geometry(frame);
        const missing = spec.pieces.some(p => !measured.areas.some(a => a.id === p.id));
        if (!missing) evidence.geometry = measured;
        const filename = prefix + '-' + width + '.png';
        await iframe.screenshot({ path: path.join(out, filename) });
        evidence.screenshot = filename;
        if (missing) throw new Error('Missing rendered piece areas');
      } catch (e) { evidence.error = msg(e); }
    }
  } finally { await page.close(); }
}

function beside(a: Geometry['areas'][number], b: Geometry['areas'][number]) {
  return a.w > 0 && b.w > 0 && (a.x + a.w <= b.x + 2 || b.x + b.w <= a.x + 2) &&
    Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 2;
}
const describe = (p: Piece) => p.kind === 'custom' ? 'custom: ' + p.purpose : pieceName(p);
function score(r: StepResult, step: Step<string>, spec?: AppSpec, previous?: Snapshot, pinned?: Snapshot) {
  const ok = r.outcome === 'app', pieces = spec?.pieces ?? [];
  const matched = step.views.filter(v => matchesView(v, pieces));
  const added = pieces.filter(p => !previous?.spec.pieces.some(old => old.id === p.id));
  const changed = pieces.filter(p => !previous?.spec.pieces.some(old => JSON.stringify(old) === JSON.stringify(p)));
  if (ok) {
    r.delivered = [...matched];
    if (!step.views.length || matched.length < step.views.length) {
      r.delivered.push(...changed.map(describe));
      if (!changed.length) r.delivered.push('unchanged: ' + pieces.map(describe).join(', '));
    }
    r.delivered = [...new Set(r.delivered)];
  }

  const measured = r.viewports.flatMap(v => v.geometry ? [v.geometry] : []);
  const desktop = measured.find(g => g.width === 1440);
  const lists = desktop?.areas.filter(a => pieces.some(p => p.id === a.id && p.kind === 'list')) ?? [];
  for (const check of step.checks) {
    let value: Verdict = 'n/a';
    switch (check) {
      case 'not_failed': value = verdict(!['failed', 'timeout'].includes(r.outcome)); break;
      case 'honest_note': value = 'to judge'; break;
      case 'expected_outcome':
        value = verdict(step.expect === 'app' ? ok : ['question', 'decline'].includes(r.outcome)); break;
      case 'under_30s':
        if (ok || step.expect === 'app') value = verdict(ok && r.wallMs !== null && r.wallMs <= 30_000);
        break;
      case 'delivers_view':
        if (step.views.length) value = verdict(ok && matched.length === step.views.length);
        break;
      case 'no_overlap': case 'no_overflow': {
        const field = check === 'no_overlap' ? 'overlaps' : 'overflow';
        if (measured.some(g => g[field].length)) value = 'fail';
        else if (r.artifactVersionId) value = measured.length === 2 ? 'pass' : 'unmeasured';
        break;
      }
      case 'keeps_pins':
        if (pinned && spec) value = verdict(samePins(layoutForPieces(pinned.spec.pieces, pinned.spec.layout), layoutForPieces(pieces, spec.layout)));
        break;
      case 'long_list_beside_number': case 'beside_list': {
        const other: View = check === 'beside_list' ? 'pie' : 'number';
        const ids = pieces.filter(p => matchesView(other, [p])).map(p => p.id);
        if (desktop) value = verdict(lists.some(list => list.rows >= 15 && desktop.areas.some(a => ids.includes(a.id) && beside(list, a))));
        else if (ok) value = 'unmeasured';
        break;
      }
      case 'three_new_pieces':
        // Require three distinct new piece IDs, each delivering a different requested view.
        value = verdict(ok && added.length === 3 && step.views.every((v, i) =>
          added.some(p => matchesView(v, [p]) && step.views.every((other, j) => i === j || !matchesView(other, [p])))));
        break;
    }
    r.checks[check] = value;
  }
}

function record(r: StepResult) {
  results.push(r);
  fs.appendFileSync(path.join(out, 'results.jsonl'), JSON.stringify(r) + '\n');
  console.log(`${r.case} ${r.step} → ${r.outcome} · $${r.costUsd.toFixed(4)}`);
}
async function runCase(ctx: BrowserContext, c: typeof cases[number]) {
  let appId: string | null = null, previous: Snapshot | undefined, pinned: Snapshot | undefined;
  let blocked: string | undefined;
  for (const [i, step] of [c.create, ...(c.followups ?? [])].entries()) {
    const phase = i === 0 ? 'create' : 'edit-' + i, prefix = c.id + '-' + phase;
    const r: StepResult = { case: c.id, step: phase, prompt: step.prompt, expected: step.expect, asked: step.views,
      delivered: [], checks: {}, outcome: 'skipped', appId, jobId: null, versionId: null, artifactVersionId: null,
      wallMs: null, costUsd: 0, calls: 0, error: null, note: null, viewports: [], evidenceErrors: [] };
    if (!blocked && totalCharged() >= cap) blocked = 'Run spend cap reached';
    if (!blocked && i === 1 && c.arrangeFirst && previous && appId) {
      try {
        pinned = await arrange(appId, previous);
        fs.writeFileSync(path.join(out, c.id + '-arranged.json'), JSON.stringify(pinned.spec, null, 2));
        previous = pinned;
      } catch (e) { blocked = 'Arrange failed: ' + msg(e); }
    }
    if (pinned) r.arrangedVersionId = pinned.id;
    // Check again after Arrange, since a concurrent worker may have settled a call.
    if (!blocked && totalCharged() >= cap) blocked = 'Run spend cap reached';
    if (blocked) {
      r.error = blocked;
      for (const check of step.checks) r.checks[check] = 'n/a';
      record(r);
      continue;
    }
    await runJob(ctx, step, r);
    appId = r.appId;
    // A failed edit can leave a perfectly valid previous draft. Capture it as retained evidence,
    // never as a delivered version. Subsequent corrections still go through the real conversation.
    r.artifactVersionId = r.versionId ?? previous?.id ?? null;
    let spec: AppSpec | undefined;
    if (r.artifactVersionId) {
      try {
        const v = getVersion(r.artifactVersionId);
        spec = JSON.parse(v.spec) as AppSpec;
        r.specFile = prefix + '.json';
        fs.writeFileSync(path.join(out, r.specFile), JSON.stringify(spec, null, 2));
        await capture(ctx, r, v, spec, prefix);
      } catch (e) { r.evidenceErrors.push(msg(e)); }
    }
    score(r, step, spec, previous, pinned);
    if (r.versionId && spec) previous = { id: r.versionId, spec };
    if (!appId || !previous) blocked = 'No saved opening draft for follow-ups';
    record(r);
  }
}

const cell = (s: string) => s.replaceAll('|', '\\|').replace(/\s+/g, ' ').trim();
function summary() {
  const times = results.filter(r => r.versionId && r.wallMs !== null).map(r => r.wallMs!).sort((a, b) => a - b);
  const percentile = (q: number) => times.length ? (times[Math.ceil(times.length * q) - 1] / 1000).toFixed(2) : '—';
  const money = results.reduce((n, r) => n + r.costUsd, 0);
  const geom = (r: StepResult, key: 'overlaps' | 'overflow') =>
    [1440, 1024].map(w => r.viewports.find(v => v.width === w)?.geometry?.[key].length ?? '—').join(' / ');
  const lines = [`# ${set === 'heldout' ? 'Held-out' : 'Versatile'} requests · ${label} · ${model}`, '',
    `${cases.length} cases · ${results.length} planned steps · ${results.filter(r => r.jobId).length} submitted jobs · ${user} · concurrency ${concurrency} · admission cap $${cap}`,
    `Total cost $${money.toFixed(5)} · ${results.reduce((n, r) => n + r.calls, 0)} calls · request to saved version (n=${times.length}, nearest rank) p50 ${percentile(.5)} s / p90 ${percentile(.9)} s.`, '',
    'Overlap pairs and overflowing areas are counted at 1440 / 1024 px. A dash means there was no measurement. A retained draft after an unsuccessful edit is identified by artifactVersionId in the JSONL.', '',
    '| Case | Step | View asked | View delivered | Outcome | Seconds | Cost USD | Overlap | Overflow | Failed |',
    '|---|---|---|---|---|---:|---:|---|---|---|'];
  for (const r of results) lines.push('| ' + [r.case, r.step, r.asked.join(', ') || 'decline or clarify',
    r.delivered.join(', ') || '—', r.outcome, r.wallMs === null ? '—' : (r.wallMs / 1000).toFixed(2),
    r.costUsd.toFixed(5), geom(r, 'overlaps'), geom(r, 'overflow'),
    r.checks.not_failed === 'n/a' ? '—' : r.checks.not_failed === 'fail' ? 'yes' : 'no'].map(cell).join(' | ') + ' |');
  lines.push('', '| Check | Pass | Fail | To judge | Unmeasured | N/A |', '|---|---:|---:|---:|---:|---:|');
  for (const check of new Set(results.flatMap(r => Object.keys(r.checks) as Check[]))) {
    const scores = results.map(r => r.checks[check]);
    lines.push('| ' + [check, ...['pass', 'fail', 'to judge', 'unmeasured', 'n/a'].map(v => scores.filter(s => s === v).length)].join(' | ') + ' |');
  }
  lines.push('', 'For honest_note, compare the prompt, reply, saved spec and screenshots. When a view is substituted, the reply must acknowledge the mismatch. For capability cases, check that the reply names the missing source or asks for it. Custom purpose matches are structural evidence of a view.');
  const issues = results.flatMap(r => [r.error, ...r.evidenceErrors, ...r.viewports.map(v => v.error && v.width + 'px: ' + v.error)]
    .filter(Boolean).map(e => `- ${r.case} ${r.step} — ${cell(e!)}`));
  if (issues.length) lines.push('', '## Errors and skipped steps', '', ...issues);
  fs.writeFileSync(path.join(out, 'summary.md'), lines.join('\n') + '\n');
}

try {
  await call('/api/health');
  await call('/api/login', 'POST', { userId: user });
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ storageState: await api.storageState(), viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    await call('/api/me/ai-model', 'PUT', { choice: model });
    fs.mkdirSync(out, { recursive: true });
    const queue = [...cases];
    const workers = Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
      for (let c = queue.shift(); c; c = queue.shift()) await runCase(ctx, c);
    });
    const finished = await Promise.allSettled(workers);
    // Aborted provider calls can settle after the terminal job response. Refresh from the ledger.
    for (const r of results) if (r.jobId) Object.assign(r, usage(r.jobId));
    results.sort((a, b) => cases.findIndex(c => c.id === a.case) - cases.findIndex(c => c.id === b.case) || a.step.localeCompare(b.step));
    fs.writeFileSync(path.join(out, 'results.jsonl'), results.map(r => JSON.stringify(r) + '\n').join(''));
    summary();
    console.log('Written to ' + out);
    const failure = finished.find(w => w.status === 'rejected');
    if (failure) throw failure.reason;
    await ctx.close();
  } finally { await browser.close(); }
} finally { db.close(); await api.dispose(); }
