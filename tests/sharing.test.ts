import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createBuilderApp, createAppsApp } from '../server/app.js';
import { openBuilderDb, openCompanyDbReadOnly, newId, now, type DB } from '../server/db/index.js';
import { generateCompanyDb } from '../server/seed/company.js';
import { seedPeople } from '../server/auth/people.js';
import { getPerson } from '../server/auth/sessions.js';
import { config, builderOrigin, appsOrigin } from '../server/config.js';
import { createApp, addVersion, getApp, publish } from '../server/apps/store.js';
import { canEdit, canUse } from '../server/apps/access.js';
import { AppSpecSchema } from '../shared/app-spec.js';
import { inject } from './helpers/http.js';
import { mountSharingRoutes, sourcesFor } from '../server/apps/sharing.js';
import * as queryAccess from '../server/company/access.js';
import express from 'express';
import { sessionMiddleware } from '../server/auth/sessions.js';

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'amphion-sharing-'));
let company: DB;
const dbs: DB[] = [];
beforeAll(() => { const file = path.join(folder, 'company.db'); generateCompanyDb({ file }); company = openCompanyDbReadOnly(file); });
afterEach(() => { vi.restoreAllMocks(); for (const db of dbs.splice(0)) db.close(); });
afterAll(() => { company.close(); fs.rmSync(folder, { recursive: true, force: true }); });

function setup(options: { query?: string; patient?: boolean; ownerId?: string } = {}) {
  const db = openBuilderDb(':memory:'); dbs.push(db); seedPeople(db);
  // Use the full app middleware for Origin/auth checks; the dedicated router supplies a temporary company DB.
  const builder = createBuilderApp(db, {}), apps = createAppsApp(db);
  const headers = { host: `${config.builder.host}:${config.builder.port}`, origin: builderOrigin() };
  const call = (url: string, method = 'GET', body?: unknown, cookie?: string, extra = {}) => inject(builder, { path: url, method, body, headers: { ...headers, ...(cookie ? { cookie } : {}), ...extra } });
  const publicCall = (url: string, method = 'GET', body?: unknown, extra = {}) => inject(apps, { path: url, method, body, headers: { host: `${config.apps.host}:${config.apps.port}`, origin: appsOrigin(), ...extra } });
  const login = async (userId = options.ownerId ?? 'usr_maya') => String((await call('/api/login', 'POST', { userId })).headers['set-cookie']![0]).split(';')[0];
  const owner = options.ownerId ?? 'usr_maya';
  const spec = AppSpecSchema.parse({ schema: 1, title: 'Shared notes', capabilities: { collections: ['notes', 'private_notes'], queries: options.query ? [options.query] : [] },
    pieces: [{ id: 'note', kind: 'table', size: 'full', source: { collection: 'notes' }, columns: [{ field: 'text' }] }],
    collections: [{ id: 'notes', label: 'Team notes', fields: [{ id: 'text', label: 'Note', type: 'text', patientDetail: options.patient }] },
      { id: 'private_notes', label: 'Private notes', fields: [{ id: 'text', label: 'Note', type: 'text' }] }] });
  const first = { kind: 'generate' as const, summary: 'First', spec, source: 'original', bundle: 'app.ready(); /* published */', createdBy: owner, health: 'ok' as const };
  const { app, version } = createApp(db, { title: spec.title, ownerId: owner, first }); publish(db, app.id, version.id);
  const insert = (collection: string, text: string, sample = false) => {
    const id = newId('row');
    db.prepare(`INSERT INTO app_data (id, app_id, collection, row, is_sample, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .run(id, app.id, collection, JSON.stringify({ text, hidden_old_field: 'HIDDEN-CANARY' }), Number(sample), now(), now()); return id;
  };
  insert('notes', 'FROZEN-CANARY'); insert('notes', 'SAMPLE-CANARY', true); insert('private_notes', 'UNTICKED-CANARY');
  const base = `/api/apps/${app.id}`, live = getApp(db, app.id)!;
  const source = (name: string) => sourcesFor(db, live, version).find(s => s.name === name)!;
  const create = async (cookie: string, body: Record<string, unknown> = {}) => call(`${base}/prospect-links`, 'POST', { name: 'Northstar', ...body }, cookie);
  const bridge = (token: string, op: string, args: unknown = {}) => publicCall(`/api/prospect/${token}/bridge`, 'POST', { frameId: 'prospect', op, args });
  return { db, builder, apps, headers, call, publicCall, login, app: live, version, spec, first, base, source, insert, create, bridge };
}

it('shares per directory group, keeps creator Edit, audits metadata, and rechecks open frames after removal', async () => {
  const { db, app, base, call, login } = setup(), cookie = await login(), raj = await login('usr_raj');
  const info = JSON.parse((await call(`${base}/access`, 'GET', undefined, cookie)).body);
  expect(info.groups.find((g: any) => g.id === 'sales').name).toBe('Sales');
  expect(info.teamSources.map((s: any) => s.label)).toContain('Team notes');
  expect((await call(`${base}/access`, 'PUT', { use: ['sales'], edit: ['engineering'] }, cookie)).status).toBe(200);
  const shared = getApp(db, app.id)!;
  expect(canEdit(getPerson(db, 'usr_maya')!, shared)).toBe(true);
  expect(canUse(getPerson(db, 'usr_raj')!, shared)).toBe(true);
  expect(canEdit(getPerson(db, 'usr_raj')!, shared)).toBe(false);
  expect(canEdit(getPerson(db, 'usr_kai')!, shared)).toBe(true);
  const opened = JSON.parse((await call(`${base}/frames`, 'POST', { mode: 'published' }, raj)).body);
  expect((await call('/api/bridge', 'POST', { frameId: opened.frameId, op: 'list', args: { collection: 'notes' } }, raj)).status).toBe(200);
  await call(`${base}/access`, 'PUT', { use: [], edit: [] }, cookie);
  expect((await call('/api/bridge', 'POST', { frameId: opened.frameId, op: 'list', args: { collection: 'notes' } }, raj)).status).toBe(403);
  expect(canEdit(getPerson(db, 'usr_maya')!, getApp(db, app.id)!)).toBe(true);
  const logs = db.prepare("SELECT detail FROM audit_log WHERE action = 'app.share'").all() as { detail: string }[];
  expect(logs).toHaveLength(2); expect(logs[0].detail).toContain('sales'); expect(JSON.stringify(logs)).not.toContain('CANARY');
});

it('requires Edit and the builder Origin on every sharing mutation; rejects people and unknown groups', async () => {
  const { base, call, login, create } = setup(), cookie = await login(), raj = await login('usr_raj');
  const created = JSON.parse((await create(cookie)).body);
  for (const [suffix, method, body] of [
    ['/access', 'PUT', { use: ['sales'], edit: [] }], ['/prospect-links', 'POST', { name: 'Other' }],
    ['/prospect-links/preview', 'POST', {}], [`/prospect-links/${created.id}`, 'DELETE', undefined],
  ] as const) {
    expect((await call(base + suffix, method, body)).status).toBe(401);
    expect((await call(base + suffix, method, body, raj)).status).toBe(403);
    expect((await call(base + suffix, method, body, cookie, { origin: 'https://other.test' })).status).toBe(403);
  }
  for (const suffix of ['/access', '/prospect-links']) expect((await call(base + suffix, 'GET', undefined, raj)).status).toBe(403);
  for (const group of ['usr_raj', 'unknown']) expect((await call(`${base}/access`, 'PUT', { use: [group], edit: [] }, cookie)).status).toBe(400);
  await call(`${base}/access`, 'PUT', { use: ['sales'], edit: [] }, cookie);
  expect((await create(raj)).status).toBe(403);
});

it('blocks restricted queries for both Use and Edit, shows reasons, and also guards Publish', async () => {
  const { db, app, base, call, login, first, spec } = setup({ query: 'flagged_referrals_today' }), cookie = await login();
  const info = JSON.parse((await call(`${base}/access`, 'GET', undefined, cookie)).body);
  expect(info.groups.find((g: any) => g.id === 'sales').blockedReason).toContain("can't be shared");
  expect(info.teamSources.some((s: any) => s.patientDetails)).toBe(true);
  for (const level of ['use', 'edit']) {
    const access = { use: [] as string[], edit: [] as string[] }; access[level as 'use' | 'edit'] = ['sales'];
    expect((await call(`${base}/access`, 'PUT', access, cookie)).status).toBe(403);
  }
  expect((await call(`${base}/access`, 'PUT', { use: ['intake-ops'], edit: [] }, cookie)).status).toBe(200);
  // Previously granted access must not silently expose a newly added restricted query at publish.
  db.prepare('UPDATE apps SET access = ? WHERE id = ?').run(JSON.stringify({ use: ['sales'], edit: [] }), app.id);
  const v2 = addVersion(db, app.id, { ...first, spec });
  expect((await call(`${base}/publish`, 'POST', { versionId: v2.id }, cookie)).status).toBe(403);
});

it('starts with no snapshots, defaults to 30 days, pins published rather than draft, and allows one active link per prospect', async () => {
  const { db, app, version, first, call, base, login, create } = setup(), cookie = await login();
  const draft = addVersion(db, app.id, { ...first, bundle: '/* unpublished */', summary: 'Unpublished design' });
  const before = Date.now(), response = await create(cookie), link = JSON.parse(response.body);
  expect(response.status).toBe(201); expect(link.versionN).toBe(1);
  expect(Date.parse(link.expiresAt) - before).toBeGreaterThanOrEqual(30 * 86400_000);
  expect(db.prepare('SELECT COUNT(*) FROM prospect_snapshots').pluck().get()).toBe(0);
  expect(db.prepare('SELECT version_id FROM prospect_links WHERE id = ?').pluck().get(link.id)).toBe(version.id);
  expect((await create(cookie)).status).toBe(409);
  await call(`${base}/prospect-links/${link.id}`, 'DELETE', undefined, cookie);
  expect((await create(cookie)).status).toBe(201);
  expect((await create(cookie, { name: 'Bad expiry', expiresAt: new Date(Date.now() - 1000).toISOString() })).status).toBe(400);
  publish(db, app.id, draft.id);
  for (const suffix of ['/prospect-links', '/prospect-links/preview']) {
    const stale = await call(base + suffix, 'POST', { ...(suffix.endsWith('/preview') ? {} : { name: 'Stale preview' }), versionId: version.id }, cookie);
    expect(stale.status).toBe(409); expect(stale.body).toContain('published version changed');
  }
});

it('snapshots only ticked live rows, excludes sample and undeclared fields, refuses all writes, and never falls back to live data', async () => {
  const { db, app, version, first, base, call, publicCall, login, create, bridge, insert } = setup(), cookie = await login();
  const link = JSON.parse((await create(cookie, { sources: ['collection:notes'] })).body), token = link.url.split('/').pop();
  db.prepare("UPDATE app_data SET row = ? WHERE app_id = ? AND collection = 'notes'").run(JSON.stringify({ text: 'CHANGED-CANARY' }), app.id);
  insert('notes', 'ADDED-CANARY'); addVersion(db, app.id, { ...first, bundle: '/* future */' });
  publish(db, app.id, getApp(db, app.id)!.draft_version_id!);
  const snapshots = db.prepare('SELECT * FROM prospect_snapshots WHERE link_id = ?').all(link.id);
  expect(snapshots).toHaveLength(1);
  const rows = JSON.parse((await bridge(token, 'list', { collection: 'notes' })).body).result;
  expect(rows).toHaveLength(1); expect(rows[0].text).toBe('FROZEN-CANARY'); expect(rows[0]).not.toHaveProperty('hidden_old_field');
  expect(JSON.parse((await bridge(token, 'list', { collection: 'private_notes' })).body).result).toEqual([]);
  expect((await bridge(token, 'list', { collection: 'another_app' })).status).toBe(403);
  expect((await bridge(token, 'query', { name: 'customer_health' })).status).toBe(403);
  for (const [op, args] of [['save', { collection: 'notes', row: { text: 'evil' } }], ['remove', { collection: 'notes', id: rows[0].id, rev: 1 }], ['action', { name: 'write' }], ['fetch', { site: 'outside.example.com', path: '/' }], ['send', { connection: 'outside', payload: {} }], ['files', { action: 'list' }]] as const) {
    expect((await bridge(token, op, args)).status).toBe(403);
  }
  expect((await publicCall(`/api/prospect/${token}/bridge`, 'POST', { op: 'list', args: { collection: 'notes' } }, { origin: builderOrigin() })).status).toBe(403);
  expect((await publicCall(`/bundle/${token}.js`)).body).toBe(version.bundle);
  const page = await publicCall(`/p/${token}`); expect(page.status).toBe(200);
  expect(page.body).not.toContain('CANARY'); expect(page.body).not.toContain('usr_maya');
  const sealed = await publicCall(`/prospect-frame/${token}`);
  expect(sealed.headers['content-security-policy']).toContain("connect-src 'none'");
  expect(sealed.headers['content-security-policy']).toContain('sandbox allow-scripts allow-forms allow-modals');
  expect(sealed.body).toContain(`data-builder-origin="${appsOrigin()}"`);
  const listed = JSON.parse((await call(`${base}/prospect-links`, 'GET', undefined, cookie)).body);
  expect(listed[0].sources).toEqual(['collection:notes']);
});

it('rejects patient collections and patient queries, including historical labels and app free text', async () => {
  const { db, app, spec, first, base, call, login, create, source } = setup({ patient: true, query: 'pa_board' }), cookie = await login();
  for (const id of ['collection:notes', 'collection:private_notes', source('pa_board').id]) {
    const reply = await create(cookie, { sources: [id] }); expect(reply.status).toBe(403); expect(reply.body).toContain('Patient details');
    expect((await call(`${base}/prospect-links/preview`, 'POST', { sources: [id] }, cookie)).status).toBe(403);
  }
  // Removing the label in a later design cannot release older patient rows.
  spec.collections[0].fields[0].patientDetail = false;
  spec.collections[1].fields[0].type = 'longtext';
  const v2 = addVersion(db, app.id, { ...first, spec }); publish(db, app.id, v2.id);
  const info = JSON.parse((await call(`${base}/access`, 'GET', undefined, cookie)).body);
  expect(info.sources.filter((s: any) => s.kind === 'collection').every((s: any) => s.disabledReason?.includes('Patient details'))).toBe(true);
  expect((await create(cookie, { sources: ['collection:notes'] })).status).toBe(403);
  spec.collections[1].fields[0].type = 'select';
  spec.collections[1].fields[0].options = ['No free text now'];
  const v3 = addVersion(db, app.id, { ...first, spec }); publish(db, app.id, v3.id);
  expect((await create(cookie, { sources: ['collection:private_notes'] })).status).toBe(403);
  expect(db.prepare('SELECT COUNT(*) FROM prospect_links').pluck().get()).toBe(0);
});

it('refuses admin-locked nonpatient sources, forged source ids and unpublished apps', async () => {
  const { db, app, base, call, login, create, source } = setup({ query: 'customer_health' }), cookie = await login();
  const real = queryAccess.ruleFor;
  vi.spyOn(queryAccess, 'ruleFor').mockImplementation(name => name === 'customer_health' ? { groups: ['implementation'], shareOutsideGroups: false } : real(name));
  const id = source('customer_health').id;
  expect((await create(cookie, { sources: [id] })).status).toBe(403);
  const info = JSON.parse((await call(`${base}/access`, 'GET', undefined, cookie)).body);
  expect(info.sources.find((s: any) => s.id === id).disabledReason).toContain('admin');
  expect((await create(cookie, { sources: ['collection:made_up'] })).status).toBe(400);
  db.prepare('UPDATE apps SET published_version_id = NULL WHERE id = ?').run(app.id);
  expect((await create(cookie)).status).toBe(409);
});

it('freezes only selected query variants using owner permissions and never runs company queries when opened', async () => {
  const { db, app, version, headers, login, source, publicCall, bridge } = setup({ query: 'customer_health' }), cookie = await login();
  // Same authenticated router with an injected temporary company DB (no listening socket or network).
  const router = express(); router.use(express.json(), sessionMiddleware(db)); mountSharingRoutes(router, db, () => company);
  const selected = source('customer_health');
  const response = await inject(router, { method: 'POST', path: `/api/apps/${app.id}/prospect-links`, headers: { ...headers, cookie }, body: { name: 'Query prospect', sources: [selected.id] } });
  expect(response.status).toBe(201);
  const link = JSON.parse(response.body), token = link.url.split('/').pop();
  const frozen = JSON.parse((await bridge(token, 'query', { name: 'customer_health' })).body).result;
  expect(frozen.rows).toHaveLength(8); expect(frozen.columns.length).toBeGreaterThan(1);
  expect(JSON.parse((await bridge(token, 'query', { name: 'customer_health', params: { customer_id: 'forged' } })).body).result.rows).toEqual([]);
  const empty = await inject(router, { method: 'POST', path: `/api/apps/${app.id}/prospect-links`, headers: { ...headers, cookie }, body: { name: 'No query data' } });
  expect(empty.status).toBe(201);
  expect(JSON.parse((await bridge(JSON.parse(empty.body).url.split('/').pop(), 'query', { name: 'customer_health' })).body).result.rows).toEqual([]);
  expect((await publicCall(`/bundle/${token}.js`)).body).toBe(version.bundle);
});

it('keeps parameter variants separate and rolls back the entire link when a selected snapshot fails', async () => {
  const { db, app, spec, first, headers, login, bridge } = setup(), cookie = await login();
  spec.capabilities.queries = ['ai_cost_per_referral'];
  for (const days of [7, 30]) spec.pieces.push({ id: `cost_${days}`, kind: 'table', size: 'full', source: { query: 'ai_cost_per_referral', params: { days } }, columns: [{ field: 'cost_usd' }] });
  const version = addVersion(db, app.id, { ...first, spec }); publish(db, app.id, version.id);
  const sources = sourcesFor(db, getApp(db, app.id)!, version), chosen = sources.find(s => s.params?.days === 7)!;
  const lookup = vi.fn((): DB | undefined => company);
  const router = express(); router.use(express.json(), sessionMiddleware(db)); mountSharingRoutes(router, db, lookup);
  const create = (body: unknown) => inject(router, { method: 'POST', path: `/api/apps/${app.id}/prospect-links`, headers: { ...headers, cookie }, body });
  expect((await create({ name: 'No sources' })).status).toBe(201);
  expect((await create({ name: 'Only collection', sources: ['collection:notes'] })).status).toBe(201);
  expect(lookup).not.toHaveBeenCalled();
  const response = await create({ name: 'Seven days', sources: [chosen.id] }); expect(response.status).toBe(201);
  const token = JSON.parse(response.body).url.split('/').pop();
  expect(JSON.parse((await bridge(token, 'query', { name: 'ai_cost_per_referral', params: { days: 7 } })).body).result.rows.length).toBeGreaterThan(0);
  for (const params of [{ days: 30 }, {}]) expect(JSON.parse((await bridge(token, 'query', { name: 'ai_cost_per_referral', params })).body).result.rows).toEqual([]);
  expect(lookup).toHaveBeenCalledTimes(1);
  const before = db.prepare('SELECT COUNT(*) FROM prospect_links').pluck().get();
  lookup.mockReturnValue(undefined);
  expect((await create({ name: 'Must roll back', sources: ['collection:notes', chosen.id] })).status).toBe(503);
  expect(db.prepare('SELECT COUNT(*) FROM prospect_links').pluck().get()).toBe(before);
  expect(db.prepare('SELECT COUNT(*) FROM prospect_snapshots').pluck().get()).toBe(2);
  expect(db.prepare("SELECT COUNT(*) FROM audit_log WHERE action = 'prospect.create'").pluck().get()).toBe(3);
});

it('does not allow an editor of one app to list or revoke a different app’s links', async () => {
  const { db, first, call, login, create, base } = setup(), cookie = await login(), raj = await login('usr_raj');
  const other = createApp(db, { title: 'Other', ownerId: 'usr_raj', first: { ...first, createdBy: 'usr_raj' } });
  publish(db, other.app.id, other.version.id);
  const link = JSON.parse((await create(cookie)).body);
  expect((await call(`/api/apps/${other.app.id}/prospect-links/${link.id}`, 'DELETE', undefined, raj)).status).toBe(404);
  expect((await call(`${base}/prospect-links`, 'GET', undefined, raj)).status).toBe(403);
  expect((await call(`${base}/prospect-links/${link.id}`, 'DELETE', undefined, raj)).status).toBe(403);
  expect(db.prepare('SELECT revoked_at FROM prospect_links WHERE id = ?').pluck().get(link.id)).toBeNull();
});

it('logs each opening, isolates previews, and rejects revoked, expired, archived and unknown links on every public route', async () => {
  const { db, app, base, call, publicCall, login, create, bridge } = setup(), cookie = await login();
  const preview = JSON.parse((await call(`${base}/prospect-links/preview`, 'POST', {}, cookie)).body);
  expect((await publicCall(new URL(preview.url).pathname)).status).toBe(200);
  expect(JSON.parse((await call(`${base}/prospect-links`, 'GET', undefined, cookie)).body)).toHaveLength(0);
  expect(db.prepare('SELECT COUNT(*) FROM prospect_opens').pluck().get()).toBe(0);
  const link = JSON.parse((await create(cookie)).body), token = link.url.split('/').pop();
  await publicCall(`/p/${token}`); await publicCall(`/p/${token}`); await publicCall(`/p/${token}`);
  const listed = JSON.parse((await call(`${base}/prospect-links`, 'GET', undefined, cookie)).body);
  expect(listed[0].opens).toBe(3); expect(listed[0].lastOpenedAt).toBeTruthy();
  expect(db.prepare("SELECT COUNT(*) FROM audit_log WHERE action = 'prospect.open'").pluck().get()).toBe(3);
  await call(`${base}/prospect-links/${link.id}`, 'DELETE', undefined, cookie);
  async function closed(t: string) {
    expect((await publicCall(`/p/${t}`)).status).toBe(410);
    expect((await publicCall(`/prospect-frame/${t}`)).status).toBe(410);
    expect((await publicCall(`/bundle/${t}.js`)).status).toBe(404);
    expect((await publicCall(`/api/prospect/${t}/status`)).status).toBe(410);
    expect((await bridge(t, 'list', { collection: 'notes' })).status).toBe(410);
  }
  await closed(token);
  const expired = JSON.parse((await create(cookie, { name: 'Expiry', sources: ['collection:notes'] })).body);
  db.prepare('UPDATE prospect_links SET expires_at = ? WHERE id = ?').run(new Date(Date.now() - 1000).toISOString(), expired.id);
  await closed(expired.url.split('/').pop());
  const archived = JSON.parse((await create(cookie, { name: 'Archived' })).body);
  db.prepare('UPDATE apps SET archived = 1 WHERE id = ?').run(app.id);
  await closed(archived.url.split('/').pop()); await closed('not-a-token');
  expect(db.prepare('SELECT COUNT(*) FROM prospect_opens').pluck().get()).toBe(3);
});
