import { afterEach, expect, it, vi } from 'vitest';
import { createBuilderApp, createAppsApp } from '../server/app.js';
import { config, builderOrigin } from '../server/config.js';
import { openBuilderDb } from '../server/db/index.js';
import { seedPeople, PEOPLE } from '../server/auth/people.js';
import { FixtureAiProvider, type FixtureStep } from '../server/ai/fixture.js';
import { SpendLedger } from '../server/ai/ledger.js';
import { MeasuredAiProvider } from '../server/ai/measured-provider.js';
import { Harness } from '../server/harness/jobs.js';
import { inject } from './helpers/http.js';

const usage = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 };
const plan = { understood: "I'll build a note.", brief: { purpose: 'A note', keepsData: false, source: 'typed_in_numbers', whoSees: 'harmony', outcome: 'Read it' }, guesses: [], questions: [], outline: [{ id: 'note', kind: 'text', size: 'full', does: 'the note' }], queries: [], formulas: [], custom: [] };
const build = { schema: 1, title: 'Note', pieces: [{ id: 'note', kind: 'text', size: 'full', title: 'Note', markdown: 'Hello' }], collections: [], logic: [], sample: [] };
const ok = (content: unknown): FixtureStep => ({ kind: 'ok', content, usage });
const resources: { db: ReturnType<typeof openBuilderDb>; h: Harness }[] = [];
function setup(steps?: FixtureStep[]) {
  const db = openBuilderDb(':memory:'); seedPeople(db);
  const fixture = new FixtureAiProvider({ steps });
  const provider = steps ? new MeasuredAiProvider({ provider: fixture, ledger: new SpendLedger(db), requireOfflineProvider: true }) : undefined;
  const app = createBuilderApp(db, { provider });
  const h = app.locals.harness as Harness; resources.push({ db, h });
  const headers = { host: `${config.builder.host}:${config.builder.port}`, origin: builderOrigin() };
  const call = (path: string, method = 'GET', body?: unknown, cookie?: string, extra = {}) => inject(app, { path, method, body, headers: { ...headers, ...(cookie ? { cookie } : {}), ...extra } });
  const login = async (userId = 'usr_maya') => {
    const res = await call('/api/login', 'POST', { userId });
    return String(res.headers['set-cookie']![0]).split(';')[0];
  };
  return { db, app, h, fixture, call, login };
}
afterEach(() => { for (const { db, h } of resources.splice(0)) { for (const c of h.live.values()) h.cancel(c.row.id); db.close(); } });

it('requires a session and builder Origin, and reports a missing provider without any fixture fallback', async () => {
  const { call, login, fixture } = setup();
  expect((await call('/api/build', 'POST', { request: 'A note' })).status).toBe(401);
  const cookie = await login();
  expect((await call('/api/build', 'POST', { request: 'A note' }, cookie, { origin: 'https://other.example' })).status).toBe(403);
  const res = await call('/api/build', 'POST', { request: 'A note' }, cookie);
  expect(res.status).toBe(503); expect(JSON.parse(res.body).error).toBe("AI isn't set up"); expect(fixture.calls).toHaveLength(0);
});

it('provides an authenticated sealed pending frame, accepts ready once, replays SSE and rejects another job owner', async () => {
  const { db, call, login, h } = setup([ok(plan), ok(build)]);
  const cookie = await login();
  const start = await call('/api/build', 'POST', { request: 'A note' }, cookie);
  expect(start.status).toBe(202); const id = JSON.parse(start.body).jobId;
  await vi.waitFor(() => expect(h.get(id).pending_revision).not.toBeNull(), { interval: 5 });
  const status = JSON.parse((await call(`/api/jobs/${id}`, 'GET', undefined, cookie)).body);
  expect(status.preview.frameId).toMatch(/^frm_/);
  const apps = createAppsApp(db), token = status.preview.src.split('/').at(-1);
  const appsHeaders = { host: `${config.apps.host}:${config.apps.port}` };
  const frame = await inject(apps, { path: `/frame/${token}`, headers: appsHeaders });
  expect(frame.status).toBe(200); expect(frame.headers['content-security-policy']).toContain("connect-src 'none'"); expect(frame.headers['content-security-policy']).toContain('sandbox allow-scripts');
  expect((await inject(apps, { path: `/bundle/${token}.js`, headers: appsHeaders })).body).toContain('Hello');
  expect((await inject(apps, { path: '/frame/invalid', headers: appsHeaders })).status).toBe(404);
  expect(db.prepare('SELECT COUNT(*) FROM versions').pluck().get()).toBe(0);
  const peerCookie = await login(PEOPLE.find(p => p.id !== 'usr_maya')!.id);
  expect((await call(`/api/jobs/${id}`, 'GET', undefined, peerCookie)).status).toBe(403);
  expect((await call(`/api/jobs/${id}/preview`, 'POST', { ok: true, revisionId: 'old_revision' }, cookie)).status).toBe(409);
  expect((await call(`/api/jobs/${id}/preview`, 'POST', { ok: true }, cookie)).status).toBe(400);
  const saved = await call(`/api/jobs/${id}/preview`, 'POST', { ok: true, revisionId: status.preview.revisionId }, cookie);
  expect(saved.status).toBe(200); expect(JSON.parse(saved.body).state).toBe('done');
  expect((await call(`/api/jobs/${id}/preview`, 'POST', { ok: true, revisionId: status.preview.revisionId }, cookie)).status).toBe(409);
  expect(db.prepare('SELECT COUNT(*) FROM versions').pluck().get()).toBe(1);
  const events = await call(`/api/jobs/${id}/events`, 'GET', undefined, cookie, { 'last-event-id': '1' });
  expect(events.headers['content-type']).toContain('text/event-stream'); expect(events.body).toContain('event: progress'); expect(events.body).not.toMatch(/^id: 1\n/); expect(events.body).toContain('"stage":"done"');
  expect((await inject(apps, { path: `/frame/${token}`, headers: appsHeaders })).status).toBe(404);
});

it('validates request bodies, resumes patient confirmation and answers, cancels, and retries as a new job', async () => {
  const questionPlan = { ...plan, questions: [{ id: 'who', header: 'Audience', question: 'Who sees it?', options: [{ label: 'Harmony', description: 'Only Harmony staff open it.' }, { label: 'Prospects', description: 'Shared with people outside Harmony.' }], guess: 0 }] };
  const { h, fixture, call, login } = setup([ok(questionPlan), ok(build), ok(plan), ok(build)]);
  const cookie = await login();
  expect((await call('/api/build', 'POST', { request: '' }, cookie)).status).toBe(400);
  expect((await call('/api/build', 'POST', { request: 'A note', model: 'anything' }, cookie)).status).toBe(400);
  const start = await call('/api/build', 'POST', { request: 'DEMO Ana Ruiz, DOB 03/04/1961, COPD' }, cookie);
  const id = JSON.parse(start.body).jobId;
  expect(JSON.parse(start.body).state).toBe('needs_confirmation'); expect(fixture.calls).toHaveLength(0);
  expect((await call(`/api/jobs/${id}/answers`, 'POST', { confirmPatientDetails: true }, cookie)).status).toBe(200);
  await vi.waitFor(() => expect(h.get(id).state).toBe('waiting_for_answers'));
  expect((await call(`/api/jobs/${id}/answers`, 'POST', { answers: { who: 9 } }, cookie)).status).toBe(400);
  expect((await call(`/api/jobs/${id}/answers`, 'POST', { justBuildIt: true }, cookie)).status).toBe(200);
  await vi.waitFor(() => expect(h.get(id).pending_revision).not.toBeNull());
  expect((await call(`/api/jobs/${id}/retry`, 'POST', {}, cookie)).status).toBe(409);
  await call(`/api/jobs/${id}/cancel`, 'POST', {}, cookie);
  expect(h.get(id).state).toBe('cancelled');
  const retry = await call(`/api/jobs/${id}/retry`, 'POST', { confirmPatientDetails: true }, cookie);
  const next = JSON.parse(retry.body).jobId;
  expect(next).not.toBe(id); await vi.waitFor(() => expect(h.get(next).pending_revision).not.toBeNull());
  expect(h.context(next).budget.snapshot().attemptsUsed).toBe(2);
});
