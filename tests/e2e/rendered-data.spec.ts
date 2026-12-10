import { expect, test, type Page } from '@playwright/test';
import Database from 'better-sqlite3';
import path from 'node:path';
import { compileApp } from '../../server/apps/compile.js';
import { generateSource } from '../../server/apps/generator.js';
import { createApp } from '../../server/apps/store.js';
import { now } from '../../server/db/index.js';
import { AppSpecSchema } from '../../shared/app-spec.js';

test.use({ viewport: { width: 1400, height: 900 }, reducedMotion: 'reduce' });

async function openDraft(page: Page, draft: Record<string, unknown>, rows: Record<string, unknown[]> = {}) {
  const spec = AppSpecSchema.parse({ schema: 1, capabilities: { collections: Object.keys(rows) }, ...draft });
  const source = generateSource(spec), bundle = await compileApp(source);
  const db = new Database(path.join(process.env.E2E_DATA_DIR!, 'amphion.db'));
  const appId = db.transaction(() => {
    const { app } = createApp(db, { title: spec.title, ownerId: 'usr_maya',
      first: { kind: 'generate', summary: 'Created draft.', spec, source, bundle, createdBy: 'usr_maya', health: 'ok' },
    });
    const insert = db.prepare('INSERT INTO app_data (id, app_id, collection, row, is_sample, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?)');
    const time = now();
    for (const [collection, values] of Object.entries(rows)) {
      values.forEach((row, index) => insert.run(`${app.id}_${collection}_${index}`, app.id, collection, JSON.stringify(row), time, time));
    }
    return app.id;
  })();
  db.close();
  expect((await page.request.post('/api/login', { headers: { origin: 'http://localhost:4520' }, data: { userId: 'usr_maya' } })).ok()).toBeTruthy();
  await page.goto(`/?app=${appId}`);
  await expect(page.locator('body')).toHaveAttribute('data-ready', '1');
  return { appId, frame: page.frameLocator('#preview iframe') };
}

test('row-only edits show the committed replacement in the sealed draft and count the rows in chat', async ({ page }) => {
  const { appId, frame } = await openDraft(page, {
    title: 'Studio stock',
    collections: [{ id: 'stock', label: 'Studio stock', fields: [{ id: 'item', label: 'Item', type: 'text' }] }],
    pieces: [{ id: 'items', kind: 'table', size: 'full', source: { collection: 'stock' }, columns: [{ field: 'item' }] }],
  }, { stock: [{ item: 'Sample cable' }, { item: 'Sample stand' }] });
  await expect(frame.getByText('Sample cable', { exact: true })).toBeVisible();
  await page.locator('#prompt').fill('Replace the stock list with Tripod');
  const posted = page.waitForResponse(response => response.url().endsWith(`/api/apps/${appId}/change`) && response.request().method() === 'POST');
  await page.locator('#send').click();
  const { jobId } = await (await posted).json();

  const reply = 'Replaced 2 sample rows in Studio stock with 1 row.';
  await expect(page.locator('#historyBody .msg.ai').last()).toContainText(reply);
  await expect(page.locator('#preview iframe')).toHaveAttribute('title', 'App preview v2');
  await expect(page.locator('#preview iframe')).toHaveAttribute('sandbox', 'allow-scripts allow-forms allow-modals');
  await expect(frame.getByText('Tripod', { exact: true })).toBeVisible();
  await expect(frame.getByText('Sample cable', { exact: true })).toHaveCount(0);
  await expect(frame.getByText('Sample stand', { exact: true })).toHaveCount(0);
  const job = await (await page.request.get(`/api/jobs/${jobId}`)).json();
  const app = await (await page.request.get(`/api/apps/${appId}`)).json();
  expect(job.result).toMatchObject({ appId, versionId: app.draftVersionId, answer: reply });
});

test('the sealed bar chart draws both series side by side', async ({ page }) => {
  const { frame } = await openDraft(page, {
    title: 'Delivery volume',
    pieces: [{ id: 'volume', kind: 'chart', chart: 'bar', size: 'full', title: 'Weekly volume', logic: 'series', legend: ['Sent', 'Delivered'] }],
    logic: [{ id: 'series', returns: 'list', body: 'return [{ x: "Week 1", y: 14, compare: 12 }, { x: "Week 2", y: 9, compare: 18 }];' }],
  });
  const main = frame.locator('.recharts-bar-rectangle path[fill="var(--chart-bar)"]');
  const comparison = frame.locator('.recharts-bar-rectangle path[fill="var(--chart-compare)"]');
  await expect(main).toHaveCount(2);
  await expect(comparison).toHaveCount(2);
  for (const i of [0, 1]) {
    const [a, b] = await Promise.all([main.nth(i).boundingBox(), comparison.nth(i).boundingBox()]);
    expect(a).not.toBeNull();
    expect(b).not.toBeNull();
    expect(a!.width).toBeGreaterThan(0);
    expect(b!.width).toBeGreaterThan(0);
    expect(b!.x).toBeGreaterThanOrEqual(a!.x + a!.width - 1);
    expect(b!.x - a!.x).toBeLessThan(a!.width + b!.width);
  }
  await expect(frame.getByRole('cell', { name: '18', exact: true })).toHaveCount(1);
});

test('a sealed number piece shows a fixed count with no input controls or collection', async ({ page }) => {
  const { frame } = await openDraft(page, {
    title: 'Spare monitors',
    pieces: [{ id: 'count', kind: 'number', size: 'small', label: 'Available', logic: 'tally' }],
    logic: [{ id: 'tally', returns: 'number', body: 'return 6;', examples: [{ ctx: {}, expect: 6 }] }],
  });
  await expect(frame.locator('[data-area="count"] .k-big')).toHaveText('6');
  await expect(frame.getByText('No data yet')).toHaveCount(0);
});

test('sealed formulas and custom pieces agree on an explicit as-of date across calendar boundaries', async ({ page }) => {
  const body = (min: number, max: number) => `return ctx.rows.bills.reduce((sum, bill) => {
    const age = ctx.days(bill.due, "2026-12-10");
    return age !== null && age >= ${min} && age <= ${max} ? sum + bill.amount : sum;
  }, 0);`;
  const { frame } = await openDraft(page, {
    title: 'Bill aging',
    collections: [{ id: 'bills', label: 'Bills', fields: [{ id: 'due', label: 'Due', type: 'date' }, { id: 'amount', label: 'Amount', type: 'number' }] }],
    pieces: [
      { id: 'aging', kind: 'stats', size: 'full', items: [{ label: '1–30 days', logic: 'recent' }, { label: '31+ days', logic: 'older' }] },
      { id: 'bill_days', kind: 'custom', size: 'full', purpose: 'Show the number of days each bill is past due.' },
    ],
    logic: [{ id: 'recent', returns: 'number', body: body(1, 30) }, { id: 'older', returns: 'number', body: body(31, 1000) }],
    custom: { bill_days: `function Piece({ ctx }) {
      const end = "2026-12-10";
      return <ul>{ctx.rows.bills.map(bill => <li key={bill.id}>{ctx.days(bill.due, end)}</li>)}</ul>;
    }` },
  }, { bills: [{ due: '2026-11-09', amount: 120 }, { due: '2026-12-09', amount: 80 }] });
  await expect(frame.locator('[data-area="aging"] .v')).toHaveText(['80', '120']);
  await expect(frame.getByRole('listitem')).toHaveText(['31', '1']);
});
