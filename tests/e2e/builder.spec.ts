import { test, expect, type Page } from '@playwright/test';
import Database from 'better-sqlite3';
import path from 'node:path';
const origin = 'http://localhost:4520';
const headers = { origin };
const db = () => new Database(path.join(process.env.E2E_DATA_DIR!, 'amphion.db'));
async function signIn(page: Page) {
  await page.request.post('/api/login', { headers, data: { userId: 'usr_maya' } });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
}
async function build(page: Page, request = 'Build a team note') {
  await page.locator('#prompt').fill(request); await page.locator('#send').click();
  await expect(page.locator('#knobNum')).toHaveText('v1', { timeout: 20_000 });
  const id = new URL(page.url()).searchParams.get('app')!;
  await expect(page.locator('#preview iframe')).toHaveCount(1);
  return id;
}
async function versions(page: Page, id: string) { return (await page.request.get(`/api/apps/${id}/versions`)).json(); }
async function app(page: Page, id: string) { return (await page.request.get(`/api/apps/${id}`)).json(); }

test('empty screen builds a saved version only after a real sealed preview reports ready', async ({ page }) => {
  await signIn(page);
  await expect(page.locator('body')).toHaveAttribute('data-phase', 'empty');
  await page.screenshot({ path: 'test-results/builder-empty.png' });
  const id = await build(page);
  const vs = await versions(page, id);
  expect(vs).toHaveLength(1); expect(vs[0].health).toBe('ok'); expect(vs[0].tags).toEqual(['Draft']);
  await expect(page.locator('#preview iframe')).toHaveAttribute('src', /theme=dark/);
  await expect(page.locator('#preview iframe')).toHaveAttribute('sandbox', 'allow-scripts allow-forms allow-modals');
  await expect(page.frameLocator('#preview iframe').getByText('Ready for the team.')).toBeVisible();
  await page.screenshot({ path: 'test-results/builder-v1.png' });
});

test('change creates v2; restore moves only Draft; the next edit records based on v1', async ({ page }) => {
  await signIn(page); const id = await build(page);
  await page.locator('#knob').click(); await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.locator('#appState')).toContainText('Live v1');
  await page.locator('#ringClose').click();
  await page.locator('#prompt').fill('Update the note'); await page.locator('#send').click();
  await expect(page.locator('#knobNum')).toHaveText('v2');
  await page.locator('#knob').click(); await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.locator('#appState')).toContainText('Live v2');
  await page.locator('#versionList [data-v]').filter({ hasText: 'v1' }).click();
  await expect(page.locator('#viewing')).toContainText('read-only');
  expect(await page.locator('iframe').count()).toBe(1);
  await page.getByRole('button', { name: 'Restore', exact: true }).click();
  await expect(page.locator('#toast')).toHaveText('Restored v1 to your draft. The team still sees v2.');
  const a = await app(page, id); const vs = await versions(page,id);
  expect(vs).toHaveLength(2); expect(a.draftVersionId).toBe(vs[1].id); expect(a.publishedVersionId).toBe(vs[0].id);
  await page.locator('#ringClose').click();
  await page.locator('#prompt').fill('Another update'); await page.locator('#send').click();
  await expect(page.locator('#knobNum')).toHaveText('v3');
  expect((await versions(page,id))[0].based_on).toBe(1);
  const d=db(); const brief=JSON.parse(d.prepare('SELECT spec FROM versions WHERE app_id = ? ORDER BY n DESC LIMIT 1').pluck().get(id) as string).brief; d.close();
  expect(brief.askedFor.filter((line:string)=>line==='Show the updated note')).toHaveLength(1);expect(brief.askedFor).not.toContain('Another update');
  await page.locator('#knob').click(); await page.screenshot({ path:'test-results/builder-versions.png' });
});

test('crashed draft is blocked until the force-publish confirmation, and force is logged', async ({ page }) => {
  await signIn(page); const id = await build(page);
  const a=await app(page,id),d=db(); d.prepare("UPDATE versions SET health = 'crashed' WHERE id = ?").run(a.draftVersionId);d.close();
  await page.reload(); await page.locator('#knob').click();
  await page.getByRole('button',{name:'Publish',exact:true}).click();
  await expect(page.getByRole('dialog',{name:'Confirm force publish'})).toBeVisible();
  expect((await app(page,id)).publishedVersionId).toBeNull();
  await page.getByRole('button',{name:'Publish anyway',exact:true}).click();
  await expect(page.locator('#appState')).toContainText('Live');
  expect((await app(page,id)).publishedVersionId).toBe(a.draftVersionId);
  const check=db(); expect(check.prepare("SELECT COUNT(*) FROM audit_log WHERE app_id = ? AND action = 'app.force_publish'").pluck().get(id)).toBe(1);check.close();
});

test('questions preselect the best guess and Just build it creates one version', async ({ page }) => {
  await signIn(page); await page.locator('#prompt').fill('Build a note with questions'); await page.locator('#send').click();
  await expect(page.locator('#ask')).toBeVisible();
  await expect(page.getByRole('button',{name:'Harmony',exact:true})).toHaveAttribute('aria-pressed','true');
  expect(new URL(page.url()).searchParams.has('app')).toBe(false);
  await page.getByRole('button',{name:'Just build it',exact:true}).click();
  await expect(page.locator('#knobNum')).toHaveText('v1');
  expect(await versions(page,new URL(page.url()).searchParams.get('app')!)).toHaveLength(1);
});

test('patient warning stops before any AI call and Edit preserves the request', async ({ page }) => {
  await signIn(page); const d=db(); const before=d.prepare('SELECT COUNT(*) FROM ai_calls').pluck().get();d.close();
  const request='Patient Ana Ruiz, DOB 03/04/1961';
  await page.locator('#prompt').fill(request); await page.locator('#send').click();
  await expect(page.locator('#warn')).toBeVisible();
  const check=db();expect(check.prepare('SELECT COUNT(*) FROM ai_calls').pluck().get()).toBe(before);check.close();
  await page.getByRole('button',{name:'Edit',exact:true}).click();
  await expect(page.locator('#prompt')).toHaveValue(request);await expect(page.locator('#prompt')).toBeFocused();
});

test('caption peeks, stays open on click, More room is explicit, History jumps to a version', async ({ page }) => {
  await signIn(page); await build(page); await page.locator('#chatMin').click();
  await page.locator('#chatLine').hover(); await expect(page.locator('#thread')).toHaveAttribute('data-state','peek');
  await page.locator('#appTitle').hover(); await expect(page.locator('#thread')).toHaveAttribute('data-state','collapsed');
  await page.locator('#chatLine').click(); await expect(page.locator('#thread')).toHaveAttribute('data-state','open');
  await page.getByRole('button',{name:'More room',exact:true}).click(); await expect(page.locator('body')).toHaveClass(/chat-expanded/);
  await page.getByRole('button',{name:'Conversation history',exact:true}).click();
  await expect(page.locator('#history')).toBeVisible();await expect(page.locator('#historyBody')).toContainText('Build a team note');
  await page.screenshot({path:'test-results/builder-history.png'});
  await page.locator('#historyBody .vlink').first().click();await expect(page.locator('#ring')).toHaveClass(/open/);await expect(page.locator('#history')).toBeHidden();
});

test('a failed build keeps the request and Adjust returns to the input', async ({page})=>{
  await signIn(page);await page.locator('#prompt').fill('fail build');await page.locator('#send').click();
  await expect(page.locator('#bar')).toHaveClass(/failed/);
  await page.getByRole('button',{name:'Adjust',exact:true}).click();await expect(page.locator('#prompt')).toHaveValue('fail build');
  await page.locator('#prompt').fill('Build a team note');await page.locator('#send').click();await expect(page.locator('#knobNum')).toHaveText('v1');
});


test('Try again starts a fresh job and can finish a failed build', async ({page})=>{
  await signIn(page);await page.locator('#prompt').fill('fail build once then retry');await page.locator('#send').click();
  await expect(page.locator('#bar')).toHaveClass(/failed/);
  await page.getByRole('button',{name:'Try again',exact:true}).click();
  await expect(page.locator('#knobNum')).toHaveText('v1');
});

test('an app question stays in the thread without creating a version',async({page})=>{
  await signIn(page);const id=await build(page);
  await page.locator('#prompt').fill('What does this show?');await page.locator('#send').click();
  await expect(page.locator('#chatBody')).toContainText('This app shows the team note.');
  expect(await versions(page,id)).toHaveLength(1);
});
test('keyboard arranging saves a real pinned layout version',async({page})=>{
  await signIn(page);const id=await build(page);await page.locator('#chatMin').click();
  await page.getByRole('button',{name:'Arrange',exact:true}).click();
  const handle=page.frameLocator('#preview iframe').getByRole('button',{name:'Move note',exact:true});
  await expect(handle).toBeVisible();await handle.press('ArrowDown');
  await page.getByRole('button',{name:'Save arrangement',exact:true}).click();
  await expect(page.locator('#knobNum')).toHaveText('v2');
  const vs=await versions(page,id);expect(vs[0].kind).toBe('layout');
  const data=db();const spec=JSON.parse(data.prepare('SELECT spec FROM versions WHERE id = ?').pluck().get(vs[0].id) as string);data.close();
  expect(spec.layout.placed.note.pinned).toBe(true);expect(spec.layout.placed.note.y).toBe(1);
});
