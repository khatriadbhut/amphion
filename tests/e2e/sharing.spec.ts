import { test, expect, type Page } from '@playwright/test';
import Database from 'better-sqlite3';
import path from 'node:path';
import { createApp, addVersion, publish } from '../../server/apps/store.js';
import { AppSpecSchema } from '../../shared/app-spec.js';
import { generateSource } from '../../server/apps/generator.js';
import { compileApp } from '../../server/apps/compile.js';
import { newId, now } from '../../server/db/index.js';

const origin = 'http://localhost:4520', headers = { origin };
const db = () => { const d = new Database(path.join(process.env.E2E_DATA_DIR!, 'amphion.db')); d.pragma('foreign_keys = ON'); return d; };
async function signIn(page: Page, id: string, person = 'usr_maya') {
  await page.request.post('/api/login', { headers, data: { userId: person } });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`/?app=${id}`);
  await expect(page.frameLocator('#preview iframe').getByText('Published design', { exact: true })).toBeVisible();
}
async function fixture(patientQuery = false) {
  const spec = AppSpecSchema.parse({ schema: 1, title: 'Sharing test', capabilities: { collections: ['notes', 'private_notes', 'patients'], queries: patientQuery ? ['pa_board'] : [] },
    collections: [
      { id: 'notes', label: 'Team notes', fields: [{ id: 'text', label: 'Note', type: 'select', options: ['Frozen note for prospect', 'Sample note', 'Changed live row', 'Entered by Sales'] }] },
      { id: 'private_notes', label: 'Private notes', fields: [{ id: 'text', label: 'Note', type: 'select', options: ['UNTICKED INTERNAL ROW', 'Sample note'] }] },
      { id: 'patients', label: 'Patient records', fields: [{ id: 'text', label: 'Patient name', type: 'text', patientDetail: true }] },
    ], pieces: [
      { id: 'heading', kind: 'text', size: 'full', markdown: 'Published design' },
      { id: 'notes_table', kind: 'table', title: 'Team notes', size: 'full', source: { collection: 'notes' }, columns: [{ field: 'text', label: 'Note' }] },
      { id: 'private_table', kind: 'table', title: 'Private notes', size: 'full', source: { collection: 'private_notes' }, columns: [{ field: 'text', label: 'Note' }] },
      { id: 'inputs', kind: 'inputs', title: 'Calculator', size: 'medium', fields: [{ id: 'volume', label: 'Monthly volume', type: 'number', initial: 5 }] },
      { id: 'answer', kind: 'result', title: 'Calculated total', size: 'medium', logic: 'total', sentence: 'Total: {logic:total}' },
    ], logic: [{ id: 'total', body: 'return ctx.inputs.volume * 2;', returns: 'number' }] });
  const d = db(), first = { kind: 'generate' as const, summary: 'Published design', spec, source: generateSource(spec), bundle: await compileApp(generateSource(spec)), createdBy: 'usr_maya', health: 'ok' as const };
  const { app, version } = createApp(d, { title: spec.title, ownerId: 'usr_maya', first });
  publish(d, app.id, version.id);
  for (const [col, text] of [['notes', 'Frozen note for prospect'], ['private_notes', 'UNTICKED INTERNAL ROW'], ['patients', 'PATIENT CANARY']]) {
    for (const sample of [0, 1]) d.prepare('INSERT INTO app_data (id, app_id, collection, row, is_sample, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(newId('row'), app.id, col, JSON.stringify({ text: sample ? 'Sample note' : text }), sample, now(), now());
  }
  d.close(); return { id: app.id, first };
}

test('Share Team grants Use and Edit to directory groups, and removal stops an existing view', async ({ page, browser }) => {
  const { id } = await fixture(); await signIn(page, id);
  await page.locator('#dock [data-panel=share]').click();
  await expect(page.getByText('What this app shows', { exact: true })).toBeVisible();
  await expect(page.getByText('This app holds patient details.', { exact: true })).toBeVisible();
  await page.getByRole('combobox', { name: 'Sales access', exact: true }).selectOption('use');
  await page.getByRole('combobox', { name: 'Engineering access', exact: true }).selectOption('edit');
  await page.getByRole('button', { name: 'Save team access', exact: true }).click();
  await expect(page.locator('#toast')).toHaveText('Saved team access.');
  const context = await browser.newContext(), peer = await context.newPage();
  try {
    await signIn(peer, id, 'usr_raj');
    await expect(peer.frameLocator('#preview iframe').getByText('Frozen note for prospect', { exact: true })).toBeVisible();
    expect((await (await peer.request.get(`/api/apps/${id}`)).json()).canEdit).toBe(false);
    const d = db(), frame = d.prepare("SELECT id FROM frames WHERE app_id = ? AND user_id = 'usr_raj' ORDER BY created_at DESC LIMIT 1").get(id) as { id: string }; d.close();
    expect((await peer.request.post('/api/bridge', { headers, data: { frameId: frame.id, op: 'save', args: { collection: 'notes', row: { text: 'Entered by Sales' } } } })).status()).toBe(200);
    await page.getByRole('combobox', { name: 'Sales access', exact: true }).selectOption('none');
    await page.getByRole('button', { name: 'Save team access', exact: true }).click();
    await expect.poll(async () => (await peer.request.get(`/api/apps/${id}`)).status()).toBe(403);
    expect((await peer.request.post('/api/bridge', { headers, data: { frameId: frame.id, op: 'list', args: { collection: 'notes' } } })).status()).toBe(403);
  } finally { await context.close(); }
  await page.screenshot({ path: 'test-results/sharing-team.png' });
});

test('restricted query explains why other groups cannot receive Use or Edit', async ({ page }) => {
  const { id } = await fixture(true); await signIn(page, id);
  await page.locator('#dock [data-panel=share]').click();
  const sales = page.getByRole('combobox', { name: 'Sales access', exact: true });
  await expect(sales.locator('option[value=use]')).toBeDisabled();
  await expect(sales.locator('option[value=edit]')).toBeDisabled();
  await expect(sales.locator('..')).toContainText("can't be shared outside the groups the admin allows");
});

test('prospect selection starts empty, preview uses published design, signed-out link freezes one source and revoke closes it', async ({ page, browser }) => {
  const { id, first } = await fixture();
  // A different draft proves the prospect sees the pinned publication.
  const d = db(), draftSpec = structuredClone(first.spec);
  if (draftSpec.pieces[0].kind === 'text') draftSpec.pieces[0].markdown = 'Unpublished draft design';
  addVersion(d, id, { ...first, summary: 'Unpublished draft design', spec: draftSpec, source: generateSource(draftSpec), bundle: await compileApp(generateSource(draftSpec)) }); d.close();
  await page.request.post('/api/login', { headers, data: { userId: 'usr_maya' } });
  await page.emulateMedia({ reducedMotion: 'reduce' }); await page.goto(`/?app=${id}`);
  await expect(page.frameLocator('#preview iframe').getByText('Unpublished draft design', { exact: true })).toBeVisible();
  await page.locator('#dock [data-panel=share]').click();
  await page.getByRole('tab', { name: 'Prospect link', exact: true }).click();
  await expect(page.locator('[data-source]:checked')).toHaveCount(0);
  await expect(page.locator('[data-source="collection:patients"]')).toBeDisabled();
  await expect(page.locator('[data-source="collection:patients"]').locator('..')).toContainText("Patient details can't be shared outside Harmony");
  const preview = page.frameLocator('[data-preview] iframe').frameLocator('iframe');
  await expect(preview.getByText('Published design', { exact: true })).toBeVisible();
  await expect(preview.getByText('Frozen note for prospect', { exact: true })).toHaveCount(0);
  await expect(preview.getByText('Unpublished draft design', { exact: true })).toHaveCount(0);
  await page.locator('[data-source="collection:notes"]').check();
  await expect(preview.getByText('Frozen note for prospect', { exact: true })).toBeVisible();
  await expect(preview.getByText('UNTICKED INTERNAL ROW', { exact: true })).toHaveCount(0);
  await page.getByLabel('Prospect name', { exact: true }).fill('Northstar Medical');
  await expect(page.getByLabel('Expires', { exact: true })).not.toHaveValue('');
  await page.getByRole('button', { name: 'Create prospect link', exact: true }).click();
  await expect(page.getByLabel('New prospect link', { exact: true })).toBeVisible();
  await expect(page.locator('[data-source]:checked')).toHaveCount(0);
  const url = await page.getByLabel('New prospect link', { exact: true }).inputValue();
  const mutate = db(); mutate.prepare("UPDATE app_data SET row = ? WHERE app_id = ? AND collection = 'notes' AND is_sample = 0").run(JSON.stringify({ text: 'Changed live row' }), id); mutate.close();
  const context = await browser.newContext(), guest = await context.newPage();
  try {
    expect(await context.cookies()).toEqual([]);
    await guest.goto(url);
    await expect(guest.frameLocator('iframe').getByText('Frozen note for prospect', { exact: true })).toBeVisible();
    await expect(guest.frameLocator('iframe').getByText('Changed live row', { exact: true })).toHaveCount(0);
    await expect(guest.frameLocator('iframe').getByText('UNTICKED INTERNAL ROW', { exact: true })).toHaveCount(0);
    await expect(guest.frameLocator('iframe').getByText('PATIENT CANARY', { exact: true })).toHaveCount(0);
    await expect(guest.locator('iframe')).toHaveAttribute('sandbox', 'allow-scripts allow-forms allow-modals');
    const volume = guest.frameLocator('iframe').getByLabel('Monthly volume', { exact: true });
    await volume.fill('17');
    await expect(guest.frameLocator('iframe').getByText('Total: 34', { exact: true })).toBeVisible();
    const token = new URL(url).pathname.split('/').pop()!;
    expect((await guest.request.post(`${new URL(url).origin}/api/prospect/${token}/bridge`, { headers: { origin: new URL(url).origin }, data: { op: 'save', args: { collection: 'notes', row: { text: 'Cannot persist' } } } })).status()).toBe(403);
    await page.getByRole('button', { name: 'Refresh openings', exact: true }).click();
    await expect(page.locator('[data-links]')).toContainText('Opened 1 time, last just now');
    await page.screenshot({ path: 'test-results/sharing-prospect.png' });
    await guest.screenshot({ path: 'test-results/sharing-signed-out.png' });
    await page.getByRole('button', { name: 'Revoke', exact: true }).click();
    await expect(page.locator('[data-links]')).toContainText('Revoked');
    await guest.reload();
    await expect(guest.getByText('This prospect link has closed.', { exact: true })).toBeVisible();
    await expect(guest.locator('iframe')).toHaveCount(0);
  } finally { await context.close(); }
});
