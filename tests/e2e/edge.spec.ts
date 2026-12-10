// Browser edge cases from docs/briefs/edge-cases.md (offline fixture, $0). Names carry the plan number; each asserts
// the EXPECTED behaviour, so a failure is a finding.
import { expect, test, type Page } from '@playwright/test';
import Database from 'better-sqlite3';
import path from 'node:path';
import { compileApp } from '../../server/apps/compile.js';
import { generateSource } from '../../server/apps/generator.js';
import { createApp } from '../../server/apps/store.js';
import { now } from '../../server/db/index.js';
import { AppSpecSchema } from '../../shared/app-spec.js';

test.use({ reducedMotion: 'reduce' });
const headers = { origin: 'http://localhost:4520' };
const db = () => new Database(path.join(process.env.E2E_DATA_DIR!, 'amphion.db'));
async function signIn(page: Page) {
  await page.request.post('/api/login', { headers, data: { userId: 'usr_maya' } });
  await page.goto('/');
}
async function openDraft(page: Page, draft: Record<string, unknown>, rows: Record<string, unknown[]> = {}) {
  const spec = AppSpecSchema.parse({ schema: 1, capabilities: { collections: Object.keys(rows) }, ...draft });
  const source = generateSource(spec), bundle = await compileApp(source);
  const d = db();
  const appId = d.transaction(() => {
    const { app } = createApp(d, { title: spec.title, ownerId: 'usr_maya', first: { kind: 'generate', summary: 'Created draft.', spec, source, bundle, createdBy: 'usr_maya', health: 'ok' } });
    const insert = d.prepare('INSERT INTO app_data (id, app_id, collection, row, is_sample, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?)');
    for (const [collection, values] of Object.entries(rows)) values.forEach((row, i) => insert.run(`${app.id}_${collection}_${i}`, app.id, collection, JSON.stringify(row), now(), now()));
    return app.id;
  })();
  d.close();
  await page.request.post('/api/login', { headers, data: { userId: 'usr_maya' } });
  await page.goto(`/?app=${appId}`);
  await expect(page.locator('body')).toHaveAttribute('data-ready', '1');
  return { appId, frame: page.frameLocator('#preview iframe') };
}
const tracker = (extraPieces: unknown[] = []) => ({
  title: 'Launch tasks',
  collections: [{ id: 'tasks', label: 'Tasks', sampleRows: 0, fields: [
    { id: 'task', type: 'text', label: 'Task' }, { id: 'hours', type: 'number', label: 'Hours' }, { id: 'due', type: 'date', label: 'Due' },
    { id: 'status', type: 'select', label: 'Status', options: ['Open', 'Done'], tones: { Open: 'waiting', Done: 'done' } }] }],
  pieces: [
    { id: 'total', kind: 'stats', size: 'full', title: 'Totals', items: [{ label: 'Hours planned', logic: 'hours_total' }, { label: 'Average hours', logic: 'hours_avg', digits: 1 }] },
    { id: 'table', kind: 'table', size: 'large', title: 'Tasks', source: { collection: 'tasks' }, columns: [{ field: 'task' }, { field: 'hours', format: 'number' }, { field: 'due', format: 'date' }, { field: 'status', format: 'status' }] },
    { id: 'add', kind: 'form', size: 'medium', title: 'Add a task', collection: 'tasks', shape: 'page', groups: [{ title: 'Task', fields: ['task', 'hours', 'due', 'status'] }], submitLabel: 'Add task' },
    ...extraPieces],
  logic: [
    { id: 'hours_total', returns: 'number', body: 'return (ctx.rows.tasks ?? []).reduce((s, r) => s + (Number(r.hours) || 0), 0);' },
    { id: 'hours_avg', returns: 'number', body: 'const r = ctx.rows.tasks ?? []; if (!r.length) return null; return r.reduce((s, x) => s + (Number(x.hours) || 0), 0) / r.length;' }],
});

test('A2.10 double-clicking Send and pressing Enter repeatedly start exactly one build', async ({ page }) => {
  await signIn(page);
  const before = (db().prepare('SELECT COUNT(*) FROM jobs').pluck().get()) as number;
  await page.locator('#prompt').fill('Build a note for the edge test');
  await page.locator('#send').dblclick();
  await page.locator('#prompt').press('Enter'); await page.locator('#prompt').press('Enter');
  await expect(page.locator('#knobNum')).toHaveText('v1');
  const d = db(); const after = d.prepare('SELECT COUNT(*) FROM jobs').pluck().get() as number; d.close();
  expect(after - before).toBe(1);
});

test('A2.11 refreshing the page mid-build shows the result, with no duplicate version', async ({ page }) => {
  await signIn(page);
  await page.locator('#prompt').fill('Build a note for the refresh test, slow build');
  await page.locator('#send').click();
  await page.waitForTimeout(800);   // mid-build (the slow fixture takes ~5 s)
  await page.reload();
  await expect(page.locator('#knobNum')).toHaveText('v1', { timeout: 20_000 });
  const appId = new URL(page.url()).searchParams.get('app');
  expect(appId).toBeTruthy();
  const d = db(); const n = d.prepare('SELECT COUNT(*) FROM versions WHERE app_id = ?').pluck().get(appId) as number; d.close();
  expect(n).toBe(1);
});

test('A3.18 hostile text, huge numbers and odd dates in rows are shown as plain text, never run', async ({ page }) => {
  const dialogs: string[] = []; page.on('dialog', d => { dialogs.push(d.message()); void d.dismiss(); });
  const { frame } = await openDraft(page, tracker(), { tasks: [
    { task: '<img src=x onerror=alert(1)><script>alert(2)</script>', hours: 1e308, due: 'not a date', status: 'Open' },
    { task: "'; DROP TABLE app_data; --", hours: -5, due: '2026-02-30', status: 'Done' },
    { task: '🙂'.repeat(200), hours: 'abc', due: '', status: 'Unknown status' }] });
  await expect(frame.getByText('<img src=x onerror=alert(1)><script>alert(2)</script>')).toBeVisible();
  await expect(frame.locator('img[src="x"]')).toHaveCount(0);
  expect(dialogs).toEqual([]);
  const text = await frame.locator('body').innerText();
  expect(text).not.toMatch(/NaN|Infinity|undefined|\[object Object\]/);
});

test('A3.20 an app with no rows shows empty states, never NaN or broken numbers', async ({ page }) => {
  const { frame } = await openDraft(page, tracker(), { tasks: [] });
  const text = await frame.locator('body').innerText();
  expect(text).not.toMatch(/NaN|Infinity|undefined|\[object Object\]/);
  await expect(frame.locator('[data-area="table"]')).toBeVisible();
});

for (const width of [390, 768, 1024, 1440, 2560]) {
  test(`A4.22 at ${width} px the app has no overlapping pieces and no sideways scroll`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const rows = Array.from({ length: 12 }, (_, i) => ({ task: `Task ${i + 1} with a longer name to wrap`, hours: i + 1, due: '2026-12-1' + (i % 9), status: i % 2 ? 'Done' : 'Open' }));
    const { frame } = await openDraft(page, tracker(), { tasks: rows });
    await expect(frame.locator('[data-area="table"]')).toBeVisible();
    const issues = await frame.locator('body').evaluate(() => {
      const out: string[] = [];
      if (document.documentElement.scrollWidth > window.innerWidth + 1) out.push(`sideways scroll ${document.documentElement.scrollWidth} > ${window.innerWidth}`);
      const areas = [...document.querySelectorAll<HTMLElement>('[data-area]')].filter(a => !a.hidden);
      const rects = areas.map(a => a.getBoundingClientRect());
      rects.forEach((a, i) => rects.slice(i + 1).forEach((b, j) => {
        if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) out.push(`overlap ${areas[i].dataset.area}/${areas[i + 1 + j].dataset.area}`);
      }));
      return out;
    });
    expect(issues).toEqual([]);
  });
}

// A2.14 is not applicable: there is no control to stop a running build (only the questions card and the patient
// warning have ×). Recorded as a finding in docs/DECISIONS.md.
