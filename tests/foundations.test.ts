// Step 1: foundations. Fresh install, migrations, immutable versions, deterministic sample data,
// obviously-fake patients with unique canaries, named queries, and the two-address server.

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import Database from 'better-sqlite3';
import type { Server } from 'node:http';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'amphion-test-'));
process.env.DATA_DIR = tmp;
process.env.BUILDER_PORT = '4510';
process.env.APPS_PORT = '4511';

const { openBuilderDb, migrate, newId, now } = await import('../server/db/index.js');
const { seedPeople } = await import('../server/auth/people.js');
const { generateCompanyDb } = await import('../server/seed/company.js');
const { runQuery, QUERIES, QueryError } = await import('../server/company/queries.js');
const { checkQueries } = await import('../scripts/check-queries.js');
const { createBuilderApp, createAppsApp } = await import('../server/app.js');

afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

function dumpHash(file: string): string {
  const db = new Database(file, { readonly: true });
  const h = crypto.createHash('sha256');
  const tables = db.prepare(`SELECT name FROM sqlite_master WHERE type='table' ORDER BY name`).pluck().all() as string[];
  for (const t of tables) for (const row of db.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all()) h.update(JSON.stringify(row));
  db.close();
  return h.digest('hex');
}

describe('builder database', () => {
  it('installs fresh and replays migrations without changes', () => {
    const file = path.join(tmp, 'fresh.db');
    const db = openBuilderDb(file);
    expect(db.prepare('SELECT COUNT(*) FROM schema_migrations').pluck().get()).toBeGreaterThan(0);
    expect(migrate(db)).toEqual([]); // second run applies nothing
    db.close();
    const again = openBuilderDb(file); // reopening is also a no-op
    expect(migrate(again)).toEqual([]);
    again.close();
  });

  it('only lets an app point at its own versions', () => {
    const db = openBuilderDb(path.join(tmp, 'pointers.db'));
    seedPeople(db);
    const mk = (title: string) => {
      const appId = newId('app'); const verId = newId('ver');
      db.prepare(`INSERT INTO apps (id, title, owner_id, created_at, updated_at) VALUES (?, ?, 'usr_maya', ?, ?)`).run(appId, title, now(), now());
      db.prepare(`INSERT INTO versions (id, app_id, n, kind, summary, spec, source, bundle, data_schema_version, created_by, created_at)
                  VALUES (?, ?, 1, 'generate', 'First', '{}', 'src', 'js', 1, 'usr_maya', ?)`).run(verId, appId, now());
      return { appId, verId };
    };
    const a = mk('A'); const b = mk('B');
    db.prepare('UPDATE apps SET draft_version_id = ?, published_version_id = ? WHERE id = ?').run(a.verId, a.verId, a.appId);
    expect(() => db.prepare('UPDATE apps SET published_version_id = ? WHERE id = ?').run(b.verId, a.appId)).toThrow(/FOREIGN KEY/);
    expect(() => db.prepare('UPDATE apps SET draft_version_id = ? WHERE id = ?').run('ver_missing', a.appId)).toThrow(/FOREIGN KEY/);
    expect(() => db.prepare(`INSERT INTO versions (id, app_id, n, parent_id, kind, summary, spec, source, bundle, data_schema_version, created_by, created_at)
                VALUES (?, ?, 2, ?, 'edit', 'x', '{}', 's', 'b', 1, 'usr_maya', ?)`).run(newId('ver'), a.appId, b.verId, now())).toThrow(/FOREIGN KEY/);
    db.close();
  });

  it('keeps versions immutable and never deletes them', () => {
    const db = openBuilderDb(path.join(tmp, 'versions.db'));
    seedPeople(db);
    const appId = newId('app');
    db.prepare(`INSERT INTO apps (id, title, owner_id, created_at, updated_at) VALUES (?, 'Test', 'usr_maya', ?, ?)`).run(appId, now(), now());
    const verId = newId('ver');
    db.prepare(`INSERT INTO versions (id, app_id, n, kind, summary, spec, source, bundle, data_schema_version, created_by, created_at)
                VALUES (?, ?, 1, 'generate', 'First', '{}', 'src', 'js', 1, 'usr_maya', ?)`).run(verId, appId, now());
    expect(() => db.prepare(`UPDATE versions SET spec = '{"x":1}' WHERE id = ?`).run(verId)).toThrow(/immutable/);
    expect(() => db.prepare(`UPDATE versions SET bundle = 'evil' WHERE id = ?`).run(verId)).toThrow(/immutable/);
    expect(() => db.prepare(`DELETE FROM versions WHERE id = ?`).run(verId)).toThrow(/never deleted/);
    expect(() => db.prepare(`UPDATE versions SET id = 'ver_other' WHERE id = ?`).run(verId)).toThrow(/immutable/);
    expect(() => db.prepare(`INSERT OR REPLACE INTO versions (id, app_id, n, kind, summary, spec, source, bundle, data_schema_version, created_by, created_at)
                VALUES (?, ?, 1, 'generate', 'Swapped', '{}', 'evil', 'evil', 1, 'usr_maya', ?)`).run(verId, appId, now())).toThrow(/never deleted/);
    db.prepare(`UPDATE versions SET health = 'crashed' WHERE id = ?`).run(verId); // recording the crash check is allowed
    expect(() => db.prepare(`INSERT INTO versions (id, app_id, n, kind, summary, spec, source, bundle, data_schema_version, created_by, created_at)
                VALUES (?, ?, 1, 'edit', 'dup', '{}', 's', 'b', 1, 'usr_maya', ?)`).run(newId('ver'), appId, now())).toThrow(/UNIQUE/);
    db.close();
  });
});

describe('sample company database', () => {
  const a = path.join(tmp, 'company-a.db');
  const b = path.join(tmp, 'company-b.db');
  beforeAll(() => { generateCompanyDb({ file: a }); generateCompanyDb({ file: b }); });

  it('is identical every time (fixed seed and clock)', () => {
    expect(dumpHash(a)).toBe(dumpHash(b));
  });

  it('has the agreed shape (8 customers, ~18 sites, ~5,000 referrals over 120 days)', () => {
    const db = new Database(a, { readonly: true });
    expect(db.prepare('SELECT COUNT(*) FROM customers').pluck().get()).toBe(8);
    expect(db.prepare('SELECT COUNT(*) FROM customer_sites').pluck().get()).toBe(18);
    const refs = db.prepare('SELECT COUNT(*) FROM referrals').pluck().get() as number;
    expect(refs).toBeGreaterThan(4500); expect(refs).toBeLessThan(5500);
    const span = db.prepare('SELECT julianday(MAX(received_at)) - julianday(MIN(received_at)) FROM referrals').pluck().get() as number;
    expect(span).toBeGreaterThan(110);
    db.close();
  });

  it('makes every patient obviously fake, with a unique canary', () => {
    const db = new Database(a, { readonly: true });
    const bad = db.prepare(`SELECT COUNT(*) FROM patients WHERE name NOT LIKE 'DEMO %' OR member_id NOT LIKE 'SYN-%'
                            OR email NOT LIKE '%@example.invalid' OR synthetic != 1 OR canary NOT LIKE 'CNRY-%'`).pluck().get();
    expect(bad).toBe(0);
    expect(db.prepare('SELECT COUNT(DISTINCT canary) = COUNT(*) FROM patients').pluck().get()).toBe(1);
    expect(db.prepare(`SELECT COUNT(*) FROM referrals WHERE provider_npi NOT LIKE '9%'`).pluck().get()).toBe(0);
    // the same canary tag sits in the name and the member ID
    expect(db.prepare(`SELECT COUNT(*) FROM patients WHERE instr(name, substr(canary, 6)) = 0 OR instr(member_id, substr(canary, 6)) = 0`).pluck().get()).toBe(0);
    // every referral's notes carry its patient's canary
    expect(db.prepare(`SELECT COUNT(*) FROM referrals r JOIN patients p ON p.id = r.patient_id WHERE instr(r.notes, p.canary) = 0`).pluck().get()).toBe(0);
    db.close();
  });

  it('tells one consistent story across tables', () => {
    const db = new Database(a, { readonly: true });
    const zero = (sql: string) => expect(db.prepare(sql).pluck().get(), sql).toBe(0);
    zero(`SELECT COUNT(*) FROM orders o JOIN prior_auths pa ON pa.referral_id = o.referral_id WHERE pa.status NOT IN ('approved','partially_approved')`);
    zero(`SELECT COUNT(*) FROM orders o JOIN prior_auths pa ON pa.referral_id = o.referral_id WHERE o.created_at < pa.decision_at`);
    zero(`SELECT COUNT(*) FROM orders WHERE delivered_at < created_at`);
    zero(`SELECT COUNT(*) FROM exceptions WHERE resolved_at < opened_at`);
    zero(`SELECT COUNT(*) FROM exceptions e JOIN referrals r ON r.id = e.referral_id WHERE r.intake_state = 'cancelled' AND e.status = 'open'`);
    zero(`SELECT COUNT(*) FROM exceptions e JOIN referrals r ON r.id = e.referral_id WHERE r.intake_state = 'order_created' AND e.status = 'open'`);
    zero(`SELECT COUNT(*) FROM referrals r WHERE intake_state = 'order_created' AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.referral_id = r.id)`);
    zero(`SELECT COUNT(*) FROM referrals r WHERE intake_state = 'review' AND NOT EXISTS (SELECT 1 FROM exceptions e WHERE e.referral_id = r.id AND e.status = 'open')`);
    const clock = db.prepare(`SELECT value FROM meta WHERE key = 'clock'`).pluck().get();
    zero(`SELECT (SELECT COUNT(*) FROM orders WHERE created_at > '${clock}' OR delivered_at > '${clock}')
               + (SELECT COUNT(*) FROM exceptions WHERE opened_at > '${clock}' OR resolved_at > '${clock}')
               + (SELECT COUNT(*) FROM agent_runs WHERE ended_at > '${clock}')`);
    db.close();
  });

  it('builds stress data with deliberate extremes', () => {
    const file = path.join(tmp, 'company-stress.db');
    generateCompanyDb({ file, stress: true });
    const db = new Database(file, { readonly: true });
    expect(checkQueries(db)).toHaveLength(QUERIES.length);
    expect(db.prepare('SELECT COUNT(*) FROM referrals').pluck().get()).toBeGreaterThan(20000);
    expect(db.prepare(`SELECT COUNT(*) FROM referrals WHERE substr(received_at,1,10) = '2026-11-03'`).pluck().get()).toBe(0); // fax outage day
    expect(db.prepare('SELECT MAX(length(notes)) FROM referrals').pluck().get()).toBeGreaterThan(3000);
    expect(db.prepare(`SELECT COUNT(*) FROM prior_auths WHERE valid_to = '2026-12-04'`).pluck().get()).toBeGreaterThan(0); // expiring today
    const top = db.prepare(`SELECT MAX(n) * 1.0 / SUM(n) FROM (SELECT COUNT(*) n FROM referrals GROUP BY customer_id)`).pluck().get() as number;
    expect(top).toBeGreaterThan(0.45); // one customer dominates
    db.close();
  });

  it('answers every named query, and rejects unknown or bad parameters', () => {
    const db = new Database(a, { readonly: true });
    for (const q of QUERIES) {
      const params = q.params.some((p) => !p.optional) ? { customer_id: 'cus_01' } : {};
      const result = runQuery(db, q.name, params);
      expect(result.rows.length, q.name).toBeGreaterThan(0);
      expect(result.columns, q.name).toEqual(q.columns);
      expect(result.patientDetails, q.name).toBe(q.patientDetails);
    }
    expect(checkQueries(db)).toHaveLength(QUERIES.length);
    expect(() => runQuery(db, 'drop_everything')).toThrow(QueryError);
    expect(() => runQuery(db, 'pa_expiring_soon', { days: '30; DROP TABLE patients' })).toThrow(QueryError);
    expect(() => runQuery(db, 'pa_expiring_soon', { sql: 'x' })).toThrow(QueryError);
    expect(() => runQuery(db, 'qbr_one_pager', {})).toThrow(QueryError);
    // patient-detail results carry canaries, so any leak of them is detectable
    const flagged = runQuery(db, 'flagged_referrals_today').rows as { patient_name: string }[];
    expect(flagged.every((r) => /-[0-9A-F]{10}$/.test(r.patient_name))).toBe(true);
    db.close();
  });

  it('returns readable referral items while preserving their codes, descriptions, quantities and order', () => {
    const db = new Database(a, { readonly: true });
    try {
      const flagged = runQuery(db, 'flagged_referrals_today').rows;
      for (const row of flagged) {
        const raw = db.prepare('SELECT items FROM referrals WHERE id = ?').pluck().get(row.referral_id as string) as string;
        const items = JSON.parse(raw) as { code: string; description: string; qty: number }[];
        expect(row.items).toBe(items.map((i) => `${i.code} ${i.description} ×${i.qty}`).join(', '));
      }
    } finally { db.close(); }
  });
});

describe('two addresses', () => {
  let builder: Server, apps: Server;
  beforeAll(async () => {
    const db = openBuilderDb(path.join(tmp, 'server.db'));
    seedPeople(db);
    builder = createBuilderApp(db).listen(4510, '127.0.0.1');
    apps = createAppsApp(db).listen(4511, '127.0.0.1');
  });
  afterAll(() => { builder.close(); apps.close(); });

  const req = (port: number, host: string, method: string, p: string, body?: unknown, cookie?: string) =>
    new Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }>((resolve, reject) => {
      const data = body ? JSON.stringify(body) : undefined;
      const r = http.request({ host: '127.0.0.1', port, method, path: p, headers: {
        host, ...(method !== 'GET' ? { origin: `http://${host}` } : {}), ...(data ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } : {}), ...(cookie ? { cookie } : {}),
      } }, (res) => { let b = ''; res.on('data', (c) => (b += c)); res.on('end', () => resolve({ status: res.statusCode!, headers: res.headers, body: b })); });
      r.on('error', reject); if (data) r.write(data); r.end();
    });

  it('only answers on its own host name', async () => {
    expect((await req(4510, 'localhost:4510', 'GET', '/api/health')).status).toBe(200);
    expect((await req(4510, '127.0.0.1:4510', 'GET', '/api/health')).status).toBe(421);
    expect((await req(4510, 'evil.example:4510', 'GET', '/api/health')).status).toBe(421);
    expect((await req(4511, '127.0.0.1:4511', 'GET', '/health')).status).toBe(200);
    expect((await req(4511, 'localhost:4511', 'GET', '/health')).status).toBe(421);
  });

  it('signs in with an HttpOnly, SameSite=Strict, host-only cookie', async () => {
    expect((await req(4510, 'localhost:4510', 'GET', '/api/me')).status).toBe(401);
    const login = await req(4510, 'localhost:4510', 'POST', '/api/login', { userId: 'usr_maya' });
    expect(login.status).toBe(200);
    const cookie = String(login.headers['set-cookie']?.[0]);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
    expect(cookie).not.toMatch(/Domain=/i); // host-only: never sent to 127.0.0.1
    const me = await req(4510, 'localhost:4510', 'GET', '/api/me', undefined, cookie.split(';')[0]);
    expect(JSON.parse(me.body).name).toBe('Maya Okafor');
    expect((await req(4510, 'localhost:4510', 'POST', '/api/login', { userId: 'usr_nobody' })).status).toBe(400);
    expect((await req(4510, 'localhost:4510', 'GET', '/api/me', undefined, 'amphion_session=%')).status).toBe(401); // malformed → signed out
    expect((await req(4510, 'localhost:4510', 'GET', '/api/me', undefined, 'amphion_session=forged')).status).toBe(401);
    await req(4510, 'localhost:4510', 'POST', '/api/logout', undefined, cookie.split(';')[0]);
    expect((await req(4510, 'localhost:4510', 'GET', '/api/me', undefined, cookie.split(';')[0])).status).toBe(401); // logout ends it
  });

  it('refuses state-changing calls from other sites', async () => {
    const r = await new Promise<number>((resolve) => {
      const q = http.request({ host: '127.0.0.1', port: 4510, method: 'POST', path: '/api/login', headers: { host: 'localhost:4510', origin: 'http://evil.example', 'content-type': 'application/json' } }, (res) => { res.resume(); resolve(res.statusCode!); });
      q.end(JSON.stringify({ userId: 'usr_maya' }));
    });
    expect(r).toBe(403);
  });

  it('never lets anyone frame the builder', async () => {
    const res = await req(4510, 'localhost:4510', 'GET', '/');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });
});
