import { afterEach, expect, it, vi } from 'vitest';
import { createBuilderApp, createAppsApp } from '../server/app.js';
import { builderOrigin, config } from '../server/config.js';
import { openBuilderDb } from '../server/db/index.js';
import { seedPeople } from '../server/auth/people.js';
import { FixtureAiProvider, type FixtureStep } from '../server/ai/fixture.js';
import { MeasuredAiProvider } from '../server/ai/measured-provider.js';
import { SpendLedger } from '../server/ai/ledger.js';
import type { Harness } from '../server/harness/jobs.js';
import { mountSealedFrame, type HostOptions } from '../client/bridge/host.js';
import { mountPendingPreview } from '../client/lab/pending.js';
import { parseArgs, runBuildDriver, type DriverIO, type JobStatus } from '../scripts/lib/e2e-build.js';
import { inject } from './helpers/http.js';

vi.mock('../client/bridge/host.js', () => ({ mountSealedFrame: vi.fn(() => ({})) }));
const usage = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 };
const ok = (content: unknown): FixtureStep => ({ kind: 'ok', content, usage });
const plan = { understood: "I'll build a note.", brief: { purpose: 'A note', keepsData: true, source: 'own_records', whoSees: 'harmony', outcome: 'Read it' }, guesses: [], questions: [{ id: 'who', header: 'Audience', question: 'Who sees it?', options: [{ label: 'Harmony', description: 'Only Harmony staff open it.' }, { label: 'Prospects', description: 'Shared with people outside Harmony.' }], guess: 1 }], outline: [{ id: 'note', kind: 'text', size: 'full', does: 'the note' }], queries: [], formulas: [], custom: [] };
const build = { schema: 1, title: 'Note', pieces: [{ id: 'note', kind: 'text', title: 'Note', size: 'full', markdown: 'Hello' }], collections: [{ id: 'notes', label: 'Notes', sampleRows: 4, fields: [{ id: 'text', type: 'text', label: 'Text' }] }], logic: [], sample: [{ collection: 'notes', rows: ['{"text":"First"}', '{"text":"Second"}', '{"text":"Third"}', 'invalid JSON'] }] };
const keeper = { type: 'new', repeats: [], attempts: 0, brief: [], show: [], note: '' };
const edit = { ops: [{ op: 'set_title', title: 'Updated' }], code: [], custom: [], note: 'Changed title' };
const resources: { db: ReturnType<typeof openBuilderDb>; h: Harness }[] = [];
afterEach(() => {
  vi.clearAllMocks();
  for (const { db, h } of resources.splice(0)) { for (const c of h.live.values()) h.cancel(c.row.id); db.close(); }
});

function setup(steps: FixtureStep[], crashFirst = false) {
  const db = openBuilderDb(':memory:'); seedPeople(db);
  const fixture = new FixtureAiProvider({ steps });
  const app = createBuilderApp(db, { provider: new MeasuredAiProvider({ provider: fixture, ledger: new SpendLedger(db), requireOfflineProvider: true }) });
  const apps = createAppsApp(db);
  const h = app.locals.harness as Harness; resources.push({ db, h });
  let cookie = '';
  const requests: { path: string; body?: unknown }[] = [];
  const previews: string[] = [];
  const io: DriverIO = {
    request: async <T>(path: string, body?: unknown): Promise<T> => {
      requests.push({ path, body });
      const res = await inject(app, { path, method: body === undefined ? 'GET' : 'POST', body,
        headers: { host: `${config.builder.host}:${config.builder.port}`, origin: builderOrigin(), cookie } });
      const value = JSON.parse(res.body);
      if (res.status >= 400) throw new Error(value.error);
      if (res.headers['set-cookie']) cookie = String(res.headers['set-cookie'][0]).split(';')[0];
      return value as T;
    },
    openPreview: async (jobId, revisionId) => {
      previews.push(revisionId);
      const job = await io.request<JobStatus>(`/api/jobs/${jobId}`);
      const token = job.preview!.src.split('/').at(-1)!;
      const frame = await inject(apps, { path: `/frame/${token}`, headers: { host: `${config.apps.host}:${config.apps.port}` } });
      expect(frame.status).toBe(200);
      expect(frame.headers['content-security-policy']).toContain('sandbox allow-scripts');
      let report!: Promise<unknown>;
      mountPendingPreview({ dataset: {} } as HTMLElement, jobId, job.preview!, body => {
        report = io.request(`/api/jobs/${jobId}/preview`, body); return report.then(() => {});
      }, error => { throw error; });
      const opts = vi.mocked(mountSealedFrame).mock.calls.at(-1)![2] as HostOptions;
      if (crashFirst && previews.length === 1) opts.onError!('piece "note": render crashed');
      else opts.onReady!();
      // A ready report after an error must never save the failing revision.
      opts.onReady!();
      await report;
    },
    wait: () => new Promise(resolve => setTimeout(resolve, 2)),
    now: () => Date.now(),
  };
  return { io, fixture, db, h, requests, previews };
}

it('parses create/edit/existing-app arguments and rejects ambiguous flags', () => {
  expect(parseArgs(['A note', '--edit', 'Add a date', '--app-id', 'app_x'])).toEqual({ request: 'A note', edit: 'Add a date', appId: 'app_x' });
  for (const args of [[], ['--edit', 'change'], ['request', '--edit'], ['request', '--unknown', 'x'], ['request', '--app-id', 'a', '--app-id', 'b']]) expect(() => parseArgs(args)).toThrow();
});

it('drives the real offline harness through guessed answers, a preview repair, save and edit', async () => {
  const repaired = { ...build, pieces: [{ ...build.pieces[0], markdown: 'Hello from the repaired note' }] };
  const { io, fixture, db, requests, previews } = setup([ok(plan), ok(build), ok(repaired), ok(keeper), ok(edit)], true);
  const summary = await runBuildDriver({ request: 'A note', edit: 'Change its title' }, io);
  expect(summary.state).toBe('done'); expect(summary.error).toBeNull();
  expect(summary.jobs).toHaveLength(2); expect(summary.aiCalls).toHaveLength(5); expect(summary.repairs).toBe(1);
  expect(summary.appId).toMatch(/^app_/); expect(summary.versionId).toMatch(/^ver_/);
  expect(summary.seedReport).toEqual([{ collection: 'notes', used: 'seed' }]);
  expect(summary.timingsMs).toHaveProperty('planning'); expect(summary.timingsMs).toHaveProperty('checking');
  expect(previews).toHaveLength(3); expect(new Set(previews).size).toBe(3);
  expect(fixture.calls.map(c => c.purpose)).toEqual(['plan', 'build', 'repair', 'keeper', 'build']);
  expect(requests[0]).toEqual({ path: '/api/login', body: { userId: 'usr_nora' } });
  expect(requests.find(r => r.path.endsWith('/answers'))?.body).toEqual({ justBuildIt: true });
  expect(JSON.parse(db.prepare('SELECT answers FROM jobs WHERE kind = ?').pluck().get('create') as string)).toEqual([{ question: 'Who sees it?', answer: 'Prospects' }]);
  expect(db.prepare('SELECT COUNT(*) FROM versions').pluck().get()).toBe(2);
  expect(JSON.stringify(summary)).not.toContain('"text":"First"');
  const existing = await runBuildDriver({ request: 'DEMO Ana Ruiz, DOB 03/04/1961', appId: summary.appId! }, io);
  expect(existing.state).toBe('needs_confirmation');
  expect(requests.at(-2)?.path).toBe(`/api/apps/${summary.appId}/change`);
  expect(fixture.calls).toHaveLength(5);
});

it('prints the patient warning and stops without confirming, building or editing', async () => {
  const { io, requests, fixture, previews } = setup([]);
  const result = await runBuildDriver({ request: 'DEMO Ana Ruiz, DOB 03/04/1961', edit: 'Add notes' }, io);
  expect(result.state).toBe('needs_confirmation'); expect(result.error).toContain('patient');
  expect(result.aiCalls).toEqual([]); expect(previews).toEqual([]); expect(fixture.calls).toEqual([]);
  expect(requests.some(r => r.path.endsWith('/answers'))).toBe(false);
});

it('preserves failure metrics and a decline, and never follows either with an edit', async () => {
  const failed = setup([{ kind: 'error_known_usage', errorCode: 'credits_exhausted', usage }]);
  const result = await runBuildDriver({ request: 'A note', edit: 'Add notes' }, failed.io);
  expect(result.state).toBe('failed'); expect(result.error).toContain('The AI budget is used up'); expect(result.aiCalls).toHaveLength(1);
  const declined = setup([ok({ ...plan, outline: [], decline: { reason: 'Cannot send messages' } })]);
  const decline = await runBuildDriver({ request: 'Send messages', edit: 'Add notes' }, declined.io);
  expect(decline.error).toBe('Cannot send messages'); expect(decline.versionId).toBeNull(); expect(decline.jobs).toHaveLength(1);
});

it('stops on a keeper clarification without guesses, keeping the saved app and version', async () => {
  const { io, requests } = setup([ok(plan), ok(build), ok({ ...keeper, ask: 'Which total?', type: 'repeat', attempts: 3 })]);
  const result = await runBuildDriver({ request: 'A note', edit: 'Fix total' }, io);
  expect(result.state).toBe('waiting_for_answers'); expect(result.error).toBe('Which total?');
  expect(result.appId).toMatch(/^app_/); expect(result.versionId).toMatch(/^ver_/);
  expect(requests.filter(r => r.path.endsWith('/answers'))).toHaveLength(1); // create guesses only
});

it('keeps measured metrics when Chromium or the preview page cannot open', async () => {
  const { io } = setup([ok(plan), ok(build)]);
  io.openPreview = async () => { throw new Error('Chromium launch failed'); };
  const result = await runBuildDriver({ request: 'A note' }, io);
  expect(result.state).toBe('driver_error'); expect(result.error).toBe('Chromium launch failed'); expect(result.aiCalls).toHaveLength(2);
});

it('opens each revision once even across repeated polls, and sums repeated stage timings', async () => {
  let reads = 0;
  const preview = { revisionId: 'rev_one', frameId: 'frm_one', src: 'http://127.0.0.1/frame/token' };
  const openPreview = vi.fn(async () => {});
  const result = await runBuildDriver({ request: 'A note' }, {
    request: async <T>(path: string): Promise<T> => {
      if (!path.startsWith('/api/jobs/')) return { jobId: 'job_one' } as T;
      return { jobId: 'job_one', kind: 'create', state: ++reads < 3 ? 'checking' : 'cancelled', preview,
        budget: { repairsUsed: 1 }, meta: { calls: [{ purpose: 'repair' }] },
        events: [{ stage: 'building', at: '2026-12-07T00:00:00Z' }, { stage: 'checking', at: '2026-12-07T00:00:01Z' },
          { stage: 'building', at: '2026-12-07T00:00:02Z' }, { stage: 'cancelled', at: '2026-12-07T00:00:04Z' }] } as T;
    }, openPreview, wait: async () => {}, now: () => 0,
  });
  expect(openPreview).toHaveBeenCalledExactlyOnceWith('job_one', 'rev_one');
  expect(result.timingsMs).toEqual({ building: 3000, checking: 1000 }); expect(result.state).toBe('cancelled');
});

it('reports bridge death once with the captured revision, and surfaces report failures', async () => {
  const report = vi.fn(async () => { throw new Error('HTTP 409'); }), onError = vi.fn();
  const preview = { revisionId: 'rev_old', frameId: 'frm_one', src: 'http://127.0.0.1/frame/token' };
  const container = { dataset: {} } as HTMLElement;
  mountPendingPreview(container, 'job_one', preview, report, onError);
  expect(mountSealedFrame).toHaveBeenCalledWith(container, preview, expect.any(Object));
  const opts = vi.mocked(mountSealedFrame).mock.calls.at(-1)![2]!;
  opts.onDead!('Frame closed'); opts.onError!('later'); opts.onReady!();
  await vi.waitFor(() => expect(onError).toHaveBeenCalled());
  expect(report).toHaveBeenCalledExactlyOnceWith({ revisionId: 'rev_old', ok: false, error: 'Frame closed' });
});
