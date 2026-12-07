import { test, expect } from '@playwright/test';
import Database from 'better-sqlite3';
import path from 'node:path';
import { createApp } from '../../server/apps/store.js';
import { generateSource } from '../../server/apps/generator.js';
import { compileApp } from '../../server/apps/compile.js';
import { AppSpecSchema } from '../../shared/app-spec.js';
const headers = { origin: 'http://localhost:4520' };
const db = () => new Database(path.join(process.env.E2E_DATA_DIR!, 'amphion.db'));

// The AI-facing path: a kit app (as the harness generates it) whose queue action and condition-gated button send to an
// approved connection. The app holds patient details, so every send is held for confirmation in the builder.
test('kit sends: a queue action sends only the named fields after confirmation; a button waits for its condition', async ({ page }) => {
  const d = db();
  d.prepare("INSERT OR REPLACE INTO send_connections(id,destination,approved) VALUES ('review_desk','Slack · #intake-review',1)").run();
  const spec = AppSpecSchema.parse({ schema: 1, title: 'Intake review',
    capabilities: { collections: ['referrals'], connections: ['review_desk'] },
    collections: [{ id: 'referrals', label: 'Referrals', fields: [
      { id: 'patient_name', label: 'Patient', type: 'text', patientDetail: true }, { id: 'note', label: 'Note', type: 'text' }, { id: 'internal', label: 'Internal', type: 'text' }] }],
    logic: [{ id: 'never', body: 'return false;', returns: 'boolean' }],
    pieces: [
      { id: 'queue', kind: 'queue', size: 'full', title: 'To review', source: { collection: 'referrals' }, titleField: 'patient_name',
        actions: [{ label: 'Send for review', send: { connection: 'review_desk', fields: ['patient_name', 'note'] } }], detail: [{ fields: ['patient_name', 'note'] }] },
      { id: 'alert', kind: 'button', size: 'small', title: 'Alert', label: 'Alert the desk', send: { connection: 'review_desk', message: 'Queue is long' }, enabledWhen: 'never' },
    ] });
  const source = generateSource(spec);
  const created = createApp(d, { title: 'Intake review', ownerId: 'usr_maya', first: { kind: 'generate', summary: 'Intake review', spec, source, bundle: await compileApp(source), createdBy: 'usr_maya', health: 'ok' } });
  d.prepare("INSERT INTO app_data (id, app_id, collection, row, rev, is_sample, created_by, created_at, updated_by, updated_at) VALUES ('row_k1', ?, 'referrals', ?, 1, 1, 'usr_maya', datetime('now'), 'usr_maya', datetime('now'))")
    .run(created.app.id, JSON.stringify({ patient_name: 'DEMO Kit Patient', note: 'Fictional referral', internal: 'NOT-IN-PAYLOAD' }));
  d.close();
  await page.request.post('/api/login', { headers, data: { userId: 'usr_maya' } });
  await page.emulateMedia({ reducedMotion: 'reduce' }); await page.goto(`/?app=${created.app.id}`);
  const frame = page.frameLocator('#preview iframe');
  await expect(frame.getByRole('button', { name: 'Alert the desk' })).toBeDisabled();       // condition false → inactive
  await frame.getByText('DEMO Kit Patient').first().click();
  await frame.getByRole('button', { name: 'Send for review' }).click();
  const dialog = page.getByRole('dialog', { name: 'Confirm send', exact: true });
  await expect(dialog).toContainText('Slack · #intake-review'); await expect(dialog).toContainText('Fictional referral');
  await expect(dialog).not.toContainText('NOT-IN-PAYLOAD');                                  // only the named fields travel
  await dialog.getByRole('button', { name: 'Confirm send', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(frame.getByText('Sent.')).toBeVisible();
  const c = db(); expect(c.prepare('SELECT COUNT(*) FROM sent_messages WHERE app_id = ?').pluck().get(created.app.id)).toBe(1); c.close();
});
