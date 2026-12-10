// Edge cases from docs/briefs/edge-cases.md that can be checked through the API with the offline fixture ($0).
// Test names carry the plan number. Each asserts the EXPECTED behaviour; a failure here is a finding, not a typo.
import { afterEach, expect, it } from 'vitest';
import { createBuilderApp } from '../server/app.js';
import { config, builderOrigin } from '../server/config.js';
import { openBuilderDb } from '../server/db/index.js';
import { seedPeople } from '../server/auth/people.js';
import { FixtureAiProvider, type FixtureStep } from '../server/ai/fixture.js';
import { SpendLedger } from '../server/ai/ledger.js';
import { MeasuredAiProvider } from '../server/ai/measured-provider.js';
import { Harness } from '../server/harness/jobs.js';
import { inject } from './helpers/http.js';

const usage = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 };
const plan = { understood: "I'll build a note.", brief: { purpose: 'A note', keepsData: true, source: 'own_records', whoSees: 'harmony', outcome: 'Read it' },
  guesses: [], questions: [], outline: [{ id: 'note', kind: 'text', size: 'full', does: 'the note' }], queries: [], formulas: [], custom: [] };
const build = { schema: 1, title: 'Note', pieces: [{ id: 'note', kind: 'text', size: 'full', title: 'Note', markdown: 'Hello' }], collections: [], logic: [], sample: [] };
const ok = (content: unknown): FixtureStep => ({ kind: 'ok', content, usage });
const resources: { db: ReturnType<typeof openBuilderDb>; h: Harness }[] = [];
afterEach(() => { for (const { db, h } of resources.splice(0)) { for (const c of h.live.values()) h.cancel(c.row.id); db.close(); } });

function setup(steps: FixtureStep[] = [], capUsd?: number) {
  const db = openBuilderDb(':memory:'); seedPeople(db);
  const provider = new MeasuredAiProvider({ provider: new FixtureAiProvider({ steps }), ledger: new SpendLedger(db, capUsd ?? 8), requireOfflineProvider: true });
  const app = createBuilderApp(db, { provider });
  const h = app.locals.harness as Harness; resources.push({ db, h });
  const headers = { host: `${config.builder.host}:${config.builder.port}`, origin: builderOrigin() };
  const call = async (path: string, method = 'GET', body?: unknown, cookie?: string, extra = {}) => {
    const res = await inject(app, { path, method, body, headers: { ...headers, ...(cookie ? { cookie } : {}), ...extra } });
    let parsed: any = res.body; try { parsed = typeof res.body === 'string' ? JSON.parse(res.body) : res.body; } catch { /* text body */ }
    return { ...res, body: parsed };
  };
  const login = async (userId = 'usr_maya') => String((await call('/api/login', 'POST', { userId })).headers['set-cookie']![0]).split(';')[0];
  return { db, app, h, call, login };
}
const until = async (h: Harness, id: string, states: string[]) => {
  for (let i = 0; i < 400; i++) { const s = h.get(id).state; if (states.includes(s)) return s; await new Promise(r => setTimeout(r, 10)); }
  return h.get(id).state;
};
async function builtApp(s: ReturnType<typeof setup>, cookie: string) {
  const res = await s.call('/api/build', 'POST', { request: 'A note for the team' }, cookie);
  const jobId = res.body.jobId as string;
  if (await until(s.h, jobId, ['checking', 'done', 'failed']) === 'checking') {
    for (let i = 0; i < 200 && !s.h.context(jobId).pending; i++) await new Promise(r => setTimeout(r, 10));
    s.h.preview(jobId, s.h.context(jobId).pending!.id, true);
  }
  await until(s.h, jobId, ['done', 'failed']);
  const row = s.db.prepare('SELECT app_id FROM jobs WHERE id = ?').get(jobId) as { app_id: string | null };
  return { jobId, appId: row.app_id };
}

it('B3.33 another person cannot read or change someone else’s app, job or data through any route', async () => {
  const s = setup([ok(plan), ok(build)]);
  const maya = await s.login('usr_maya'), tom = await s.login('usr_tom');
  const { jobId, appId } = await builtApp(s, maya);
  expect(appId).toMatch(/^app_/);
  const v = s.db.prepare('SELECT id FROM versions WHERE app_id = ? LIMIT 1').pluck().get(appId) as string;
  const routes: [string, string, unknown?][] = [
    ['GET', `/api/apps/${appId}`], ['GET', `/api/apps/${appId}/versions`], ['GET', `/api/apps/${appId}/messages`],
    ['GET', `/api/apps/${appId}/versions/${v}/source`], ['GET', `/api/apps/${appId}/sources`], ['GET', `/api/apps/${appId}/data`],
    ['GET', `/api/apps/${appId}/access`], ['GET', `/api/apps/${appId}/prospect-links`],
    ['PUT', `/api/apps/${appId}/sources`, { logic: {}, custom: {} }], ['PUT', `/api/apps/${appId}/layout`, { layout: {}, revision: 1 }],
    ['PUT', `/api/apps/${appId}/brief`, { purpose: ['x'], askedFor: [], saidNoTo: [] }], ['PUT', `/api/apps/${appId}/access`, { groups: [] }],
    ['PUT', `/api/apps/${appId}/data/notes/row_x`, { row: { text: 'x' } }], ['DELETE', `/api/apps/${appId}/data/notes/row_x`],
    ['POST', `/api/apps/${appId}/restore`, { versionId: v }], ['POST', `/api/apps/${appId}/publish`, {}],
    ['POST', `/api/apps/${appId}/change`, { message: 'add a column' }], ['POST', `/api/apps/${appId}/frames`, { versionId: v }],
    ['POST', `/api/apps/${appId}/prospect-links`, {}], ['POST', `/api/apps/${appId}/prospect-links/preview`, {}],
    ['GET', `/api/jobs/${jobId}`], ['GET', `/api/jobs/${jobId}/events`], ['POST', `/api/jobs/${jobId}/answers`, { justBuildIt: true }],
    ['POST', `/api/jobs/${jobId}/cancel`, {}], ['POST', `/api/jobs/${jobId}/retry`, {}],
  ];
  const leaks: string[] = [];
  for (const [method, path, body] of routes) {
    const res = await s.call(path, method, body, tom);
    if (res.status < 400 || res.status >= 500) leaks.push(`${method} ${path} → ${res.status}`);
  }
  expect(leaks).toEqual([]);
});

it('B3.33 every API route except sign-in, health and prospect links needs a session', async () => {
  const s = setup();
  // /api/people stays open on purpose: the demo sign-in screen lists people before anyone signs in (SSO replaces it).
  const open = ['/api/apps', '/api/apps/app_x', '/api/apps/app_x/data', '/api/jobs/job_x', '/api/me', '/api/usage',
    '/api/connections', '/api/me/ai-model'];
  const leaks: string[] = [];
  for (const path of open) { const res = await s.call(path); if (res.status !== 401 && res.status !== 403) leaks.push(`GET ${path} → ${res.status}`); }
  for (const path of ['/api/build', '/api/apps/app_x/change', '/api/bridge']) {
    const res = await s.call(path, 'POST', { request: 'x' }); if (res.status !== 401 && res.status !== 403) leaks.push(`POST ${path} → ${res.status}`);
  }
  expect(leaks).toEqual([]);
});

it('B3.33 admin-only settings are refused for non-admins', async () => {
  const s = setup(); const tom = await s.login('usr_tom');
  const refused: string[] = [];
  for (const [path, body] of [['/api/connections/controls', { sendsEnabled: false }], ['/api/connections/sites', { sites: [] }],
    ['/api/connections/destinations', { destinations: [] }], ['/api/connections/quotas', { quotas: [] }]] as const) {
    const res = await s.call(path, 'PUT', body, tom); if (res.status !== 403) refused.push(`PUT ${path} → ${res.status}`);
  }
  expect(refused).toEqual([]);
});

it('B3.34 malformed, oversized and extra-field bodies get a plain 4xx, never a 500', async () => {
  const s = setup([ok(plan), ok(build)]); const maya = await s.login();
  const { appId } = await builtApp(s, maya);
  const bodies: unknown[] = [null, 'text', 42, [], { request: 7 }, { request: 'x', extra: true }, { request: 'x'.repeat(1_200_000) }];
  const bad: string[] = [];
  for (const path of ['/api/build', `/api/apps/${appId}/change`, `/api/apps/${appId}/brief`, `/api/apps/${appId}/layout`, `/api/apps/${appId}/sources`]) {
    for (const body of bodies) {
      const res = await s.call(path, path.endsWith('build') || path.endsWith('change') ? 'POST' : 'PUT', body, maya);
      if (res.status >= 500) bad.push(`${path} ${JSON.stringify(body)?.slice(0, 40)} → ${res.status}`);
    }
  }
  expect(bad).toEqual([]);
});

it('B3.35 forged answers (unknown ids, huge strings, wrong types) are refused with 400', async () => {
  const questions = [{ id: 'who', header: 'Audience', question: 'Who sees it?', options: [{ label: 'Harmony', description: 'Staff.' }, { label: 'Prospects', description: 'Outside.' }], guess: 0 }];
  const s = setup([ok({ ...plan, questions })]); const maya = await s.login();
  const jobId = (await s.call('/api/build', 'POST', { request: 'A note for the team' }, maya)).body.jobId as string;
  expect(await until(s.h, jobId, ['waiting_for_answers'])).toBe('waiting_for_answers');
  const statuses = [];
  for (const body of [{ answers: { who: 'x'.repeat(301) } }, { answers: { who: { nested: true } } }, { assumptions: { 99: 'x' } },
    { assumptions: { 0: 'x'.repeat(2000) } }, { answers: { who: 7 } }, { justBuildIt: 'yes' }]) {
    statuses.push((await s.call(`/api/jobs/${jobId}/answers`, 'POST', body, maya)).status);
  }
  expect(statuses.every(st => st === 400)).toBe(true);
});

it('A1.1 an empty or blank request makes no job', async () => {
  const s = setup(); const maya = await s.login();
  for (const request of ['', '   ', '\n\t']) expect((await s.call('/api/build', 'POST', { request }, maya)).status).toBe(400);
  expect(s.db.prepare('SELECT COUNT(*) FROM jobs').pluck().get()).toBe(0);
});

it('A1.2 a request over the limit is refused with a clear message, not cut off silently', async () => {
  const s = setup(); const maya = await s.login();
  const res = await s.call('/api/build', 'POST', { request: 'a'.repeat(12_001) }, maya);
  expect(res.status).toBe(400);
  expect(JSON.stringify(res.body)).toMatch(/long|limit|characters|12/i);
  expect(s.db.prepare('SELECT COUNT(*) FROM jobs').pluck().get()).toBe(0);
});

it('A2.10 sending the same request twice at once does not start two builds for one person', async () => {
  const s = setup([ok(plan), ok(build), ok(plan), ok(build)]); const maya = await s.login();
  const [a, b] = await Promise.all([s.call('/api/build', 'POST', { request: 'A note for the team' }, maya), s.call('/api/build', 'POST', { request: 'A note for the team' }, maya)]);
  const ids = new Set([a.body.jobId, b.body.jobId].filter(Boolean));
  expect(ids.size).toBe(1);
});

it('B3.36 one person spamming builds cannot run more than a few at once (others keep getting served)', async () => {
  const steps = Array.from({ length: 40 }, (_, i) => ok(i % 2 ? build : plan));
  const s = setup(steps); const maya = await s.login();
  const results = await Promise.all(Array.from({ length: 20 }, (_, i) => s.call('/api/build', 'POST', { request: `Note number ${i}` }, maya)));
  const accepted = results.filter(r => r.status < 300).length;
  expect(accepted).toBeLessThanOrEqual(5);
  const tom = await s.login('usr_tom');
  expect((await s.call('/api/build', 'POST', { request: 'Tom needs a note' }, tom)).status).toBeLessThan(300);
});

it('A5.26 when the AI credits are used up, the person gets a plain message, not a generic failure', async () => {
  // The offline model costs $0, so the spend cap itself is covered in ai-ledger.test.ts; here the provider says so.
  const s = setup([{ kind: 'error_known_usage', errorCode: 'credits_exhausted', usage } as FixtureStep]); const maya = await s.login();
  const jobId = (await s.call('/api/build', 'POST', { request: 'A note for the team' }, maya)).body.jobId as string;
  expect(await until(s.h, jobId, ['failed', 'done'])).toBe('failed');
  expect(String(s.h.get(jobId).error)).toMatch(/budget|spend|credit|used up/i);
});

it('A5.27 a build interrupted by a server restart does not stay stuck', async () => {
  const s = setup([{ kind: 'ok', content: plan, usage, delayMs: 5_000 } as FixtureStep]); const maya = await s.login();
  const jobId = (await s.call('/api/build', 'POST', { request: 'A note for the team' }, maya)).body.jobId as string;
  await new Promise(r => setTimeout(r, 50));
  // a second server on the same database = what the next start sees
  const again = createBuilderApp(s.db, {});
  const h2 = again.locals.harness as Harness; resources.push({ db: openBuilderDb(':memory:'), h: h2 });
  const state = s.db.prepare('SELECT state FROM jobs WHERE id = ?').pluck().get(jobId);
  expect(['failed', 'cancelled']).toContain(state);
});


it('B3.36 builds waiting on the person (open questions) do not count toward the running limit', async () => {
  const questions = [{ id: 'who', header: 'Audience', question: 'Who sees it?', options: [{ label: 'Harmony', description: 'Staff.' }, { label: 'Prospects', description: 'Outside.' }], guess: 0 }];
  const s = setup(Array.from({ length: 4 }, () => ok({ ...plan, questions }))); const maya = await s.login();
  const ids: string[] = [];
  for (let i = 0; i < 4; i++) {
    const res = await s.call('/api/build', 'POST', { request: `Note with a question ${i}` }, maya);
    expect(res.status).toBeLessThan(300); ids.push(res.body.jobId);
    await until(s.h, res.body.jobId, ['waiting_for_answers']);
  }
  expect(new Set(ids).size).toBe(4);
});
