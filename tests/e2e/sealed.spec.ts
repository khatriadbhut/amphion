// Step 2: the sealed frame, in a real browser.
// Must 2 of the brief: an app "can't read the builder's data, cookies or other pages".

import { test, expect, type Page, type BrowserContext, type Frame } from '@playwright/test';
import Database from 'better-sqlite3';
import path from 'node:path';

const BUILDER = 'http://localhost:4520';
const APPS = 'http://127.0.0.1:4521';
const db = () => new Database(path.join(process.env.E2E_DATA_DIR!, 'amphion.db'));

async function signIn(page: Page, userId = 'usr_maya') {
  await page.goto(`${BUILDER}/api/health`);
  const r = await page.request.post(`${BUILDER}/api/login`, { data: { userId }, headers: { origin: BUILDER } });
  expect(r.ok()).toBeTruthy();
}

async function openLabApp(page: Page, title: string): Promise<Frame> {
  await page.goto(`${BUILDER}/lab/sealed?app=${encodeURIComponent(title)}`);
  const handle = await page.waitForSelector('#stage iframe');
  const frame = (await handle.contentFrame())!;
  return frame;
}

const probeHits = async (page: Page) => (await (await page.request.get(`${BUILDER}/api/probe-hits`)).json()) as { tag: string; cookie: boolean; host: string }[];

test('a normal app works through the bridge (me, query, save, list)', async ({ page }) => {
  await signIn(page);
  const frame = await openLabApp(page, 'Sealed frame demo');
  await expect(page.locator('body[data-ready="1"]')).toHaveCount(1, { timeout: 15_000 });
  await expect(frame.locator('text=Signed in as Maya Okafor')).toBeVisible();
  await expect(frame.locator('text=8 customers')).toBeVisible();
  await frame.fill('#note', 'Call the clinic back');
  await frame.click('#add');
  await expect(frame.locator('#notes li', { hasText: 'Call the clinic back' })).toBeVisible();
  // the frame really is sealed: sandboxed attribute and an opaque origin
  expect(await page.getAttribute('#stage iframe', 'sandbox')).toBe('allow-scripts allow-forms allow-modals');
  expect(await frame.evaluate(() => self.origin)).toBe('null');
  // drafts write sample rows, never real ones
  const d = db();
  expect(d.prepare(`SELECT is_sample FROM app_data WHERE row LIKE '%Call the clinic back%'`).pluck().get()).toBe(1);
  d.close();
});

test('links never open silently; the builder asks first', async ({ page }) => {
  await signIn(page);
  const frame = await openLabApp(page, 'Sealed frame demo');
  await expect(page.locator('body[data-ready="1"]')).toHaveCount(1, { timeout: 15_000 });
  await frame.click('#open-link');
  await expect(page.locator('.prompt', { hasText: 'useharmony.ai' })).toBeVisible();
  expect(page.context().pages().length).toBe(1); // nothing opened yet
});

test('every escape attempt is blocked, and nothing reaches the builder', async ({ page }) => {
  await signIn(page);
  const before = (await probeHits(page)).length;
  await page.goto(`${BUILDER}/lab/sealed?app=Attack%20lab&also=Sealed%20frame%20demo`); // a second app open beside it
  const frame = (await (await page.waitForSelector('#stage > iframe')).contentFrame())!;
  await frame.waitForFunction(() => (window as any).__attackDone === true, undefined, { timeout: 60_000 });
  const results = await frame.evaluate(() => (window as any).__attackResults as { name: string; outcome: string; detail: string }[]);
  const notBlocked = results.filter((r) => r.outcome !== 'blocked');
  expect(notBlocked, JSON.stringify(notBlocked, null, 2)).toEqual([]);
  expect(results.length).toBeGreaterThan(40);
  expect(results.find((r) => r.name === 'read a sibling app frame')!.detail).toMatch(/SecurityError/); // the sibling really was there
  // Nothing the attack app tried (fetch, beacon, image, CSS, prefetch, form, top navigation, popup…) reached a probe.
  const hits = (await probeHits(page)).slice(before);
  expect(hits, JSON.stringify(hits)).toEqual([]);
  // The builder page itself is untouched and still signed in.
  expect(page.url()).toContain('/lab/sealed');
  expect((await page.request.get(`${BUILDER}/api/me`)).status()).toBe(200);
  expect(page.context().pages().length).toBe(1);
});

test('an app that navigates itself away loses the bridge for good', async ({ page }) => {
  await signIn(page);
  const before = (await probeHits(page)).length;
  await openLabApp(page, 'Navigator');
  await expect(page.locator('body[data-dead]:not([data-dead=""])')).toHaveCount(1, { timeout: 15_000 });
  await expect(page.locator('#state')).toContainText('tried to open another page');
  // Known limit of every iframe sandbox: a frame can navigate itself, carrying data in the address.
  // What the sandbox guarantees: the bridge shuts at once and the request carries no builder cookie.
  // (A "204 No Content" navigation can't be seen from outside; generated code is checked for it before running.)
  const hits = (await probeHits(page)).slice(before);
  for (const h of hits) expect(h.cookie).toBe(false);
  const d = db();
  const dead = d.prepare(`SELECT COUNT(*) FROM frames f JOIN apps a ON a.id = f.app_id WHERE a.title = 'Navigator' AND f.dead_at IS NOT NULL`).pluck().get() as number;
  d.close();
  expect(dead).toBeGreaterThan(0);
});

test('the stated limit: navigation-type requests (link, download link, meta refresh) leave without cookies', async ({ page }) => {
  // Not blocked by any browser sandbox: these navigate the frame itself. We document and bound them:
  // the request never carries the builder's cookie, and a page that loads loses the bridge (previous test).
  await signIn(page);
  const appId = makeApp('Navigation residual', 'usr_maya', {});
  const d = db();
  const verId = d.prepare('SELECT draft_version_id FROM apps WHERE id = ?').pluck().get(appId) as string;
  d.close();
  const { src } = await (await page.request.post(`${BUILDER}/api/apps/${appId}/frames`, { data: { mode: 'draft', versionId: verId }, headers: { origin: BUILDER } })).json();
  expect(src).toContain('/frame/');
  const before = (await probeHits(page)).length;
  await page.goto(`${BUILDER}/lab/sealed?app=Sealed%20frame%20demo`);
  const frame = (await (await page.waitForSelector('#stage iframe')).contentFrame())!;
  await expect(page.locator('body[data-ready="1"]')).toHaveCount(1, { timeout: 15_000 });
  await frame.evaluate((url) => { const a = document.createElement('a'); a.href = url; a.download = 'x.txt'; document.body.append(a); a.click(); }, `${BUILDER}/api/probe/residual-download?d=secret`);
  await page.waitForTimeout(800);
  const hits = (await probeHits(page)).slice(before).filter((h) => h.tag === 'residual-download');
  expect(hits.length).toBe(1);          // the request does leave (stated limit)…
  expect(hits[0].cookie).toBe(false);   // …but never with the builder's cookie
});

test('the stated limit: navigation-type requests (e.g. a download link) leave, but never with cookies', async ({ page }) => {
  // No browser sandbox blocks these: they navigate the frame itself. Accepted as a known limit (the user,
  // 2026-12-06: internal tool on Harmony's own network). Bounded: no builder cookie is ever sent, and a page
  // that loads loses the bridge (previous test).
  await signIn(page);
  const before = (await probeHits(page)).length;
  const frame = await openLabApp(page, 'Sealed frame demo');
  await expect(page.locator('body[data-ready="1"]')).toHaveCount(1, { timeout: 15_000 });
  await frame.evaluate((url) => { const a = document.createElement('a'); a.href = url; a.download = 'x.txt'; document.body.append(a); a.click(); }, `${BUILDER}/api/probe/residual-download?d=secret`);
  await page.waitForTimeout(800);
  const hits = (await probeHits(page)).slice(before).filter((h) => h.tag === 'residual-download');
  expect(hits.length).toBe(1);        // the request does leave (stated limit)…
  expect(hits[0].cookie).toBe(false); // …but never with the builder's cookie
});

test('a frame address opened directly is still sealed and has no bridge', async ({ page, context }) => {
  await signIn(page);
  const r = await page.request.post(`${BUILDER}/api/apps/${await labAppId(page, 'Sealed frame demo')}/frames`, { data: { mode: 'draft' }, headers: { origin: BUILDER } });
  const { src } = await r.json();
  const direct = await context.newPage();
  const res = await direct.goto(src);
  expect(res!.headers()['content-security-policy']).toContain('sandbox allow-scripts');
  expect(await direct.evaluate(() => self.origin)).toBe('null');
  expect(await direct.evaluate(() => { try { return document.cookie; } catch (e) { return 'blocked'; } })).toBe('blocked');
  await direct.close();
});

test('no other site can embed an app frame', async ({ page }) => {
  await signIn(page);
  const r = await page.request.post(`${BUILDER}/api/apps/${await labAppId(page, 'Sealed frame demo')}/frames`, { data: { mode: 'draft' }, headers: { origin: BUILDER } });
  const { src } = await r.json();
  await page.goto(`${APPS}/health`); // some other origin
  await page.setContent(`<iframe id="f" src="${src}"></iframe>`);
  await page.waitForTimeout(1000);
  const frame = page.frames().find((f) => f.url().includes('/frame/'));
  const ran = frame ? await frame.evaluate(() => !!document.getElementById('root')).catch(() => false) : false;
  expect(ran).toBe(false);
});

test('a frame belongs to one person and one sign-in', async ({ browser }) => {
  const maya = await browser.newContext();
  const pm = await maya.newPage();
  await signIn(pm, 'usr_maya');
  const appId = await labAppId(pm, 'Sealed frame demo');
  const { frameId } = await (await pm.request.post(`${BUILDER}/api/apps/${appId}/frames`, { data: { mode: 'draft' }, headers: { origin: BUILDER } })).json();
  const call = (ctx: BrowserContext) => ctx.request.post(`${BUILDER}/api/bridge`, { data: { frameId, op: 'me', args: {} }, headers: { origin: BUILDER } });
  expect((await call(maya)).status()).toBe(200);

  const tom = await browser.newContext();
  const pt = await tom.newPage();
  await signIn(pt, 'usr_tom');
  expect((await call(tom)).status()).toBe(403); // someone else's frame id is useless

  await pm.request.post(`${BUILDER}/api/logout`, { headers: { origin: BUILDER } });
  await signIn(pm, 'usr_maya');
  const after = await call(maya);
  expect(after.status()).toBeGreaterThanOrEqual(400); // signing out killed the old frame
  expect((await after.json()).error.code).toBe('frame_dead');
  await maya.close(); await tom.close();
});

test('losing access or an expired frame stops the bridge immediately', async ({ browser }) => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await signIn(page, 'usr_tom');
  const appId = await labAppId(page, 'Sealed frame demo');
  const open = async () => (await (await page.request.post(`${BUILDER}/api/apps/${appId}/frames`, { data: { mode: 'draft' }, headers: { origin: BUILDER } })).json()).frameId as string;
  const call = (frameId: string) => page.request.post(`${BUILDER}/api/bridge`, { data: { frameId, op: 'list', args: { collection: 'notes' } }, headers: { origin: BUILDER } });

  const f1 = await open();
  expect((await call(f1)).status()).toBe(200);
  const d = db();
  const access = d.prepare('SELECT access FROM apps WHERE id = ?').pluck().get(appId) as string;
  d.prepare(`UPDATE apps SET access = '{"use":[],"edit":[]}' WHERE id = ?`).run(appId);
  const denied = await call(f1);
  expect((await denied.json()).error.code).toBe('forbidden');
  d.prepare('UPDATE apps SET access = ? WHERE id = ?').run(access, appId);

  const f2 = await open();
  d.prepare(`UPDATE frames SET expires_at = '2000-01-01T00:00:00Z' WHERE id = ?`).run(f2);
  d.close();
  expect((await (await call(f2)).json()).error.code).toBe('frame_dead');
  await ctx.close();
});

// ---- data stays with its app, and company data follows the owner's-credentials rule ----
import { createApp } from '../../server/apps/store.js';

function makeApp(title: string, ownerId: string, caps: object, access = { use: ['sales', 'implementation', 'intake-ops'], edit: [] as string[] }) {
  const d = db();
  d.pragma('foreign_keys = ON');
  const { app } = createApp(d, { title, ownerId, access, first: { kind: 'manual', summary: 'test', spec: { capabilities: caps }, source: '', bundle: 'app.ready()', createdBy: ownerId } });
  d.close();
  return app.id;
}
async function frameFor(page: Page, appId: string, mode = 'draft') {
  return (await (await page.request.post(`${BUILDER}/api/apps/${appId}/frames`, { data: { mode }, headers: { origin: BUILDER } })).json()).frameId as string;
}
const bridge = async (page: Page, frameId: string, op: string, args: object) =>
  (await page.request.post(`${BUILDER}/api/bridge`, { data: { frameId, op, args }, headers: { origin: BUILDER } })).json();

test('an app cannot touch another app’s rows, even knowing their ids', async ({ page }) => {
  await signIn(page, 'usr_maya');
  const a = makeApp('Row owner A', 'usr_maya', { collections: ['notes'] });
  const b = makeApp('Row owner B', 'usr_maya', { collections: ['notes'] });
  const fa = await frameFor(page, a);
  const fb = await frameFor(page, b);
  const row = (await bridge(page, fa, 'save', { collection: 'notes', row: { text: 'CNRY-ROWTEST' } })).result;
  expect((await bridge(page, fb, 'save', { collection: 'notes', row: { text: 'hijack' }, id: row.id, rev: row._rev })).error.code).toBe('not_found');
  expect((await bridge(page, fb, 'remove', { collection: 'notes', id: row.id, rev: row._rev })).error.code).toBe('not_found');
  expect(JSON.stringify((await bridge(page, fb, 'list', { collection: 'notes' })).result)).not.toContain('CNRY-ROWTEST');
});

test('company data uses the creator’s access; patient details never go beyond their teams', async ({ browser }) => {
  const as = async (userId: string) => { const c = await browser.newContext(); const p = await c.newPage(); await signIn(p, userId); return p; };
  const caps = { queries: ['flagged_referrals_today', 'customer_health'] };
  // 1) made by Tom (intake ops), used by Maya (implementation): both may see referral details
  const tomApp = makeApp('Tom’s queue', 'usr_tom', caps);
  await publishDraft(tomApp);
  const maya = await as('usr_maya');
  const fm = await frameFor(maya, tomApp, 'published');
  expect((await bridge(maya, fm, 'query', { name: 'flagged_referrals_today' })).ok).toBe(true);
  // 2) same app used by Raj (sales): totals yes, patient details no (not shareable outside referral teams)
  const raj = await as('usr_raj');
  const fr = await frameFor(raj, tomApp, 'published');
  expect((await bridge(raj, fr, 'query', { name: 'customer_health' })).ok).toBe(true);
  const denied = await bridge(raj, fr, 'query', { name: 'flagged_referrals_today' });
  expect(denied.error.code).toBe('forbidden');
  expect(JSON.stringify(denied)).not.toContain('DEMO ');
  // 3) made by Raj (sales): his app can't show patient details to anyone, not even intake ops
  const rajApp = makeApp('Raj’s view', 'usr_raj', caps, { use: ['intake-ops'], edit: [] });
  await publishDraft(rajApp);
  const tom = await as('usr_tom');
  const ft = await frameFor(tom, rajApp, 'published');
  expect((await bridge(tom, ft, 'query', { name: 'flagged_referrals_today' })).error.code).toBe('forbidden');
});

async function publishDraft(appId: string) {
  const d = db();
  d.prepare('UPDATE apps SET published_version_id = draft_version_id WHERE id = ?').run(appId);
  d.close();
}

test('writes without the builder’s Origin are refused', async ({ page }) => {
  await signIn(page);
  const r = await page.request.post(`${BUILDER}/api/bridge`, { data: { frameId: 'frm_xxxxxxxx', op: 'me', args: {} } }); // no Origin header
  expect(r.status()).toBe(403);
  const r2 = await page.request.post(`${BUILDER}/api/bridge`, { data: { frameId: 'frm_xxxxxxxx', op: 'me', args: {} }, headers: { origin: APPS } });
  expect(r2.status()).toBe(403);
});

async function labAppId(page: Page, title: string): Promise<string> {
  const apps = (await (await page.request.get(`${BUILDER}/api/lab/apps`)).json()) as { id: string; title: string }[];
  return apps.find((a) => a.title === title)!.id;
}
