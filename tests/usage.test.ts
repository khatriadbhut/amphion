import { describe, expect, it } from 'vitest';
import { createBuilderApp } from '../server/app.js';
import { openBuilderDb } from '../server/db/index.js';
import { seedPeople } from '../server/auth/people.js';
import { config, builderOrigin } from '../server/config.js';
import { usage } from '../server/ai/usage.js';
import { Harness } from '../server/harness/jobs.js';
import { inject } from './helpers/http.js';

function seed() {
  const db = openBuilderDb(':memory:'); seedPeople(db);
  const t = new Date().toISOString();
  db.prepare("INSERT INTO jobs (id, kind, state, request, created_at, updated_at, created_by) VALUES ('job_m', 'create', 'done', 'x', ?, ?, 'usr_maya')").run(t, t);
  const call = db.prepare('INSERT INTO ai_calls (id, request_id, purpose, provider, model, status, reserved_usd, cost_usd, input_tokens, cached_tokens, output_tokens, ms, error, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
  call.run('c1', 'job_m', 'plan', 'anthropic', 'claude-haiku-5-5', 'ok', 0.016, 0.002, 10000, 0, 1000, 4000, null, t);
  call.run('c2', 'job_m', 'build', 'anthropic', 'claude-haiku-5-5', 'failed', 0.016, 0.016, null, null, null, 9000, 'aborted', t); // no usage → worst case
  call.run('c3', 'probe_1', 'plan', 'gemini', 'gemini-3.8-flash', 'ok', 0.12, 0.01, 8000, 1000, 900, 8000, null, t);              // a script, no job
  call.run('c4', 'probe_2', 'plan', 'gemini', 'gemini-3.8-flash', 'failed', 0.12, 0, 0, 0, 0, 100, 'rate_limited', t);         // refused: costs nothing
  call.run('c5', 'job_m', 'build', 'anthropic', 'claude-haiku-5-5', 'reserved', 0.016, null, null, null, null, null, null, t);  // in flight
  return db;
}

describe('AI usage', () => {
  it('splits measured spend from worst-case charges, counts in-flight reservations against the cap, attributes calls to people', () => {
    const db = seed(); const u = usage(db, { capUsd: 8 });
    expect(u.spentUsd).toBe(0.028); expect(u.inFlightUsd).toBe(0.016); expect(u.remainingUsd).toBe(7.956);
    expect(u.total.measuredUsd).toBe(0.012); expect(u.total.worstCaseUsd).toBe(0.016);
    expect(u.byModel.find((m) => m.model === 'claude-haiku-5-5')).toMatchObject({ calls: 3, failed: 1, costUsd: 0.018, medianMs: 4000 });
    expect(u.byPerson!.map((p) => p.person).sort()).toEqual(['Maya Okafor', 'Scripts and tests']);
    expect(u.failures).toEqual(expect.arrayContaining([{ error: 'aborted', calls: 1 }, { error: 'rate_limited', calls: 1 }]));
    const mine = usage(db, { personId: 'usr_maya' });
    expect(mine.scope).toBe('mine'); expect(mine.total.calls).toBe(3); expect(mine.byPerson).toBeUndefined();
    expect(mine.spentUsd).toBe(0.028); // the cap line is always the whole company's
    db.close();
  });
  it('a reservation whose process died is settled at start as failed at full cost (cap unchanged, no longer "in flight")', () => {
    const db = seed();
    db.prepare("UPDATE ai_calls SET created_at = ? WHERE id = 'c5'").run(new Date(Date.now() - 20 * 60_000).toISOString());
    const before = usage(db); new Harness(db); const after = usage(db);
    expect(after.inFlightUsd).toBe(0); expect(after.spentUsd + after.inFlightUsd).toBe(before.spentUsd + before.inFlightUsd);
    expect(db.prepare("SELECT status || ':' || error FROM ai_calls WHERE id = 'c5'").pluck().get()).toBe('failed:aborted');
    db.close();
  });
  it('people see their own usage; only admins see everyone', async () => {
    const db = seed(); const app = createBuilderApp(db, {});
    const headers = { host: `${config.builder.host}:${config.builder.port}`, origin: builderOrigin() };
    const login = async (userId: string) => String((await inject(app, { path: '/api/login', method: 'POST', body: { userId }, headers })).headers['set-cookie']![0]).split(';')[0];
    const maya = await login('usr_maya'), nora = await login('usr_nora');
    expect(JSON.parse((await inject(app, { path: '/api/usage', headers: { ...headers, cookie: maya } })).body).scope).toBe('mine');
    expect((await inject(app, { path: '/api/usage?scope=company', headers: { ...headers, cookie: maya } })).status).toBe(403);
    const company = JSON.parse((await inject(app, { path: '/api/usage?scope=company', headers: { ...headers, cookie: nora } })).body);
    expect(company.scope).toBe('company'); expect(company.byPerson.length).toBe(2);
    db.close();
  });
});
