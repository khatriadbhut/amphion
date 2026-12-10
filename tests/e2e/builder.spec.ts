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
  await expect(page.locator('#thread')).toHaveCount(0);                                 // no separate chat card any more
  await expect(page.locator('#changedNote')).toHaveText('v1 · Built Team note.');       // a passing note, not a caption
  await page.getByRole('button', { name: 'Conversation history', exact: true }).click();
  await expect(page.locator('#history')).toBeVisible();
  await expect(page.locator('#historyBody .msg.you')).toHaveCount(1);
  await expect(page.locator('#historyBody .msg.ai')).toHaveCount(1);
  await expect(page.locator('#historyBody .msg.ai')).toContainText('Built Team note.');
  await expect(page.locator('#historyBody .msg.ai .vlink')).toHaveText('v1');
  await expect(page.locator('#historyBody')).not.toContainText('A note for the team');
  await page.keyboard.press('Escape');
  await page.locator('#appTitle').hover();
  await page.screenshot({ path: 'test-results/builder-v1.png' });
});

async function holdToPublish(page: Page, holdMs = 820) {
  const knob = page.locator('#knob');
  await knob.hover();
  const box = (await knob.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(holdMs);
  await page.mouse.up();
}

test('change creates v2; restore moves only Draft; the next edit records based on v1', async ({ page }) => {
  await signIn(page); const id = await build(page);
  await holdToPublish(page);
  await expect(page.locator('#appState')).toContainText('Live v1');
  await page.locator('#appTitle').hover();
  await page.locator('#prompt').fill('Update the note'); await page.locator('#send').click();
  await expect(page.locator('#knobNum')).toHaveText('v2');
  await expect(page.locator('#changedNote')).toContainText('v2');
  await holdToPublish(page);
  await expect(page.locator('#appState')).toContainText('Live v2');
  // On a 2-slice full ring, click v1's slice band (at its label position) rather than the C-arc bounding-box centre over the hub
  const v1Label = (await page.locator('#ringSvg [data-version="1"] .slice-number').boundingBox())!;
  await page.mouse.click(v1Label.x + v1Label.width / 2, v1Label.y + v1Label.height / 2);
  await expect(page.locator('#appState')).toContainText('read only');
  expect(await page.locator('iframe').count()).toBe(1);
  await page.getByRole('button', { name: 'Restore', exact: true }).click();
  await expect(page.locator('#toast')).toHaveText('Restored v1 to your draft. The team still sees v2.');
  const a = await app(page, id); const vs = await versions(page,id);
  expect(vs).toHaveLength(2); expect(a.draftVersionId).toBe(vs[1].id); expect(a.publishedVersionId).toBe(vs[0].id);
  await page.locator('#appTitle').hover();
  await page.locator('#prompt').fill('Another update'); await page.locator('#send').click();
  await expect(page.locator('#knobNum')).toHaveText('v3');
  expect((await versions(page,id))[0].based_on).toBe(1);
  const d=db(); const brief=JSON.parse(d.prepare('SELECT spec FROM versions WHERE app_id = ? ORDER BY n DESC LIMIT 1').pluck().get(id) as string).brief; d.close();
  expect(brief.askedFor.filter((line:string)=>line==='Show the updated note')).toHaveLength(1);expect(brief.askedFor).not.toContain('Another update');
  await page.locator('#knob').hover(); await page.screenshot({ path:'test-results/builder-versions.png' });
});

test('crashed draft is blocked until the force-publish confirmation, and force is logged', async ({ page }) => {
  await signIn(page); const id = await build(page);
  const a=await app(page,id),d=db(); d.prepare("UPDATE versions SET health = 'crashed' WHERE id = ?").run(a.draftVersionId);d.close();
  await page.reload();
  await holdToPublish(page);
  await expect(page.getByRole('dialog',{name:'Confirm force publish'})).toBeVisible();
  expect((await app(page,id)).publishedVersionId).toBeNull();
  await page.getByRole('button',{name:'Publish anyway',exact:true}).click();
  await expect(page.locator('#appState')).toContainText('Live');
  expect((await app(page,id)).publishedVersionId).toBe(a.draftVersionId);
  const check=db(); expect(check.prepare("SELECT COUNT(*) FROM audit_log WHERE app_id = ? AND action = 'app.force_publish'").pluck().get(id)).toBe(1);check.close();
});

test('questions are asked one at a time with the best guess preselected, and Build creates one version', async ({ page }) => {
  await signIn(page); await page.locator('#prompt').fill('Build a note with questions'); await page.locator('#send').click();
  await expect(page.locator('#ask')).toBeVisible();
  await expect(page.locator('#ask .ask-lead')).toHaveText('A few things before I build this.');
  await expect(page.locator('#ask .ask-tab')).toHaveText(['Audience', 'History']);
  await expect(page.locator('#ask .ask-opt.on .l')).toHaveText('Harmony');
  await expect(page.locator('#ask .ask-opt.on .d')).toHaveText('Only Harmony staff open it.');
  expect(new URL(page.url()).searchParams.has('app')).toBe(false);
  await page.keyboard.press('1');                                        // pick with a number key, then it moves on
  await expect(page.locator('#ask .ask-question')).toHaveText('Should it keep a history?');
  await expect(page.locator('#ask .ask-tab').first()).toHaveClass(/done/);
  await page.getByRole('button', { name: 'Build', exact: true }).click();
  await expect(page.locator('#knobNum')).toHaveText('v1');
  expect(await versions(page,new URL(page.url()).searchParams.get('app')!)).toHaveLength(1);
});

test('own words and a corrected assumption reach the build; Change request puts the request back', async ({ page }) => {
  await signIn(page); await page.locator('#prompt').fill('Build a note with questions'); await page.locator('#send').click();
  await expect(page.locator('#ask')).toBeVisible();
  await page.getByRole('radio', { name: /Something else/ }).click();
  await page.locator('#ask [data-own]').fill('Only the night shift');
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.locator('#ask [data-fix]').fill('Ops and CS can open it');
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.locator('#ask .ask-assume .changed')).toHaveText('Ops and CS can open it');
  const sent = page.waitForRequest(r => r.url().endsWith('/answers'));
  await page.getByRole('button', { name: 'Build', exact: true }).click();
  const body = (await sent).postDataJSON();
  expect(body.answers.audience).toBe('Only the night shift');
  expect(body.assumptions).toEqual({ 0: 'Ops and CS can open it' });
  await expect(page.locator('#knobNum')).toHaveText('v1');
  const d = db(); const stored = d.prepare("SELECT answers FROM jobs WHERE request = 'Build a note with questions' ORDER BY created_at DESC LIMIT 1").pluck().get() as string; d.close();
  expect(stored).toContain('In their own words: Only the night shift');
  expect(stored).toContain('Correction: Ops and CS can open it');
});

test('Change request cancels the questions and puts the request back to edit', async ({ page }) => {
  await signIn(page); await page.locator('#prompt').fill('Build a note with questions again'); await page.locator('#send').click();
  await expect(page.locator('#ask')).toBeVisible();
  await page.getByRole('button', { name: 'Change request', exact: true }).click();
  await expect(page.locator('#ask')).toBeHidden();
  await expect(page.locator('#prompt')).toHaveValue('Build a note with questions again');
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

test('one conversation view: no chat card or More room; History opens from the bar, lists the exchange and jumps to a version', async ({ page }) => {
  await signIn(page); await build(page);
  await expect(page.locator('#thread')).toHaveCount(0); await expect(page.locator('#chatExpand')).toHaveCount(0);
  await page.getByRole('button',{name:'Conversation history',exact:true}).click();
  await expect(page.locator('#history')).toBeVisible();await expect(page.locator('#historyBody')).toContainText('Build a team note');
  await page.screenshot({path:'test-results/builder-history.png'});
  await page.locator('#historyBody .vlink').first().click();await expect(page.locator('#ring')).toHaveClass(/open/);await expect(page.locator('#history')).toBeHidden();
});

test('hovering the chat bar or typing in the prompt auto-opens conversation history and closes cleanly on exit', async ({ page }) => {
  await signIn(page); await build(page);
  await page.locator('#appTitle').hover();
  await expect(page.locator('#history')).toBeHidden();
  // Hovering #bar opens conversation history automatically without clicking #histBtn
  await page.locator('#bar').hover();
  await expect(page.locator('#history')).toBeVisible();
  await expect(page.locator('#historyBody')).toContainText('Build a team note');
  // Moving pointer away closes unpinned history
  await page.locator('#appTitle').hover();
  await expect(page.locator('#history')).toBeHidden();
  // Clicking/typing in #prompt opens history and keeps it visible even when the pointer leaves #bar
  await page.locator('#prompt').click();
  await page.locator('#prompt').type('Add a priority column');
  await page.locator('#appTitle').hover();
  await expect(page.locator('#history')).toBeVisible();
  // Esc closes history and keeps it closed
  await page.keyboard.press('Escape');
  await expect(page.locator('#history')).toBeHidden();
});

test('a failed build keeps the request and Adjust returns to the input', async ({page})=>{
  await signIn(page);await page.locator('#prompt').fill('fail build');await page.locator('#send').click();
  await expect(page.locator('#bar')).toHaveClass(/failed/);
  await expect(page.locator('#history')).toBeVisible();                                 // failures open the conversation view
  await page.getByRole('button',{name:'Adjust',exact:true}).click();await expect(page.locator('#prompt')).toHaveValue('fail build');
  await page.locator('#prompt').fill('Build a team note');await page.locator('#send').click();await expect(page.locator('#knobNum')).toHaveText('v1');
});


test('Try again starts a fresh job and can finish a failed build', async ({page})=>{
  await signIn(page);await page.locator('#prompt').fill('fail build once then retry');await page.locator('#send').click();
  await expect(page.locator('#bar')).toHaveClass(/failed/);
  await page.getByRole('button',{name:'Try again',exact:true}).click();
  await expect(page.locator('#knobNum')).toHaveText('v1');
});

test('an app question is answered in the conversation view without creating a version',async({page})=>{
  await signIn(page);const id=await build(page);
  await page.locator('#prompt').fill('What does this show?');await page.locator('#send').click();
  await expect(page.locator('#history')).toBeVisible();
  await expect(page.locator('#historyBody')).toContainText('This app shows the team note.');
  expect(await versions(page,id)).toHaveLength(1);
});
test('keyboard arranging saves a real pinned layout version',async({page})=>{
  await signIn(page);const id=await build(page);
  await page.getByRole('button',{name:'Arrange',exact:true}).click();
  const handle=page.frameLocator('#preview iframe').getByRole('button',{name:/use the arrow keys to move/});
  await expect(handle.first()).toBeVisible();
  const before=JSON.parse(db().prepare("SELECT spec FROM versions WHERE app_id = ? ORDER BY n DESC LIMIT 1").pluck().get(id) as string).layout?.placed?.note;
  await handle.first().focus();await handle.first().press('ArrowDown');           // one whole cell = 4 finest units
  await page.getByRole('button',{name:'Done',exact:true}).click();
  await expect(page.locator('#knobNum')).toHaveText('v2');
  const vs=await versions(page,id);expect(vs[0].kind).toBe('layout');
  const data=db();const spec=JSON.parse(data.prepare('SELECT spec FROM versions WHERE id = ?').pluck().get(vs[0].id) as string);data.close();
  expect(spec.layout.placed.note.pinned).toBe(true);expect(spec.layout.placed.note.y).toBe((before?.y ?? 0)+4);
});

test('dragging a piece snaps to the dots, shows the size, and Esc discards',async({page})=>{
  await signIn(page);const id=await build(page);
  await page.getByRole('button',{name:'Arrange',exact:true}).click();
  const f=page.frameLocator('#preview iframe');const box=f.getByRole('button',{name:/use the arrow keys to move/}).first();
  await expect(box).toBeVisible();const b=(await box.boundingBox())!;
  // grab the piece itself and drag it down by ~1.3 cells: it must land on a whole cell
  await page.mouse.move(b.x+b.width/2,b.y+b.height/2);await page.mouse.down();
  const cell=await f.locator('.k-grid-squares').evaluate(e=>Number((e as HTMLElement).dataset.unit)*4);
  await page.mouse.move(b.x+b.width/2,b.y+b.height/2+cell*1.3,{steps:6});
  await expect(f.locator('.k-arrange-land span')).toHaveText(/× /);                 // the size is shown while dragging
  await page.mouse.up();
  await expect(page.locator('#viewing')).toHaveText(/^Moved /);                        // status shows in the builder's frame header
  await page.keyboard.press('Escape');                                                // Esc = discard, no version
  await expect(page.locator('#knobNum')).toHaveText('v1');
  expect(await versions(page,id)).toHaveLength(1);
});

test('select a piece, then draw its new place on empty dots: it fills the drawn area',async({page})=>{
  await signIn(page);const id=await build(page);
  await page.getByRole('button',{name:'Arrange',exact:true}).click();
  const f=page.frameLocator('#preview iframe');const box=f.getByRole('button',{name:/use the arrow keys to move/}).first();
  await expect(box).toBeVisible();await box.focus();                                   // select it
  await expect(page.locator('#viewing')).toContainText('drag on empty dots');
  const g=(await f.locator('.k-grid-squares').boundingBox())!;const cell=await f.locator('.k-grid-squares').evaluate(e=>Number((e as HTMLElement).dataset.unit)*4);
  const b=(await box.boundingBox())!;const y0=b.y+b.height+cell*0.6;                    // empty dots below the piece
  await page.mouse.move(g.x+cell*0.1,y0);await page.mouse.down();await page.mouse.move(g.x+cell*6.1,y0+cell*2,{steps:6});
  await expect(f.locator('.k-arrange-land span')).toHaveText(/× /);
  await page.mouse.up();
  await expect(page.locator('#viewing')).toContainText('fills the area you drew');
  await page.getByRole('button',{name:'Done',exact:true}).click();
  await expect(page.locator('#knobNum')).toHaveText('v2');
  const d=db();const vs=await versions(page,id);const spec=JSON.parse(d.prepare('SELECT spec FROM versions WHERE id = ?').pluck().get(vs[0].id) as string);d.close();
  expect(spec.layout.placed.note.w).toBe(24);expect(spec.layout.placed.note.pinned).toBe(true);
});

test('Draw new position supports click-two-corners over the piece and keyboard D draw',async({page})=>{
  await signIn(page);const id=await build(page);
  await page.getByRole('button',{name:'Arrange',exact:true}).click();
  const f=page.frameLocator('#preview iframe');const box=f.getByRole('button',{name:/use the arrow keys to move/}).first();
  await expect(box).toBeVisible();await box.focus();
  // "Draw new position" lets you click two corners right over the piece's own footprint
  await f.getByRole('button',{name:'Draw new position',exact:true}).click();
  const g=(await f.locator('.k-grid-squares').boundingBox())!;const cell=await f.locator('.k-grid-squares').evaluate(e=>Number((e as HTMLElement).dataset.unit)*4);
  await page.mouse.click(g.x+cell*0.05,g.y+cell*0.05);                                  // corner 1 at (0,0)
  await expect(f.locator('.k-arrange-anchor')).toBeVisible();
  await page.mouse.move(g.x+cell*5.05,g.y+cell*2.05);                                   // live preview before click 2
  await expect(f.locator('.k-arrange-land span')).toHaveText('5 × 2');
  await page.mouse.click(g.x+cell*5.05,g.y+cell*2.05);                                  // corner 2 commits
  await expect(page.locator('#viewing')).toContainText('fills the area you drew');
  // Keyboard alternative: D → move start corner → Enter → size → Enter (Esc cancels without leaving Arrange)
  await box.focus();await page.keyboard.press('d');
  await expect(f.locator('.k-arrange-anchor')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(f.locator('.k-arrange-anchor')).toBeHidden();
  await expect(page.getByRole('button',{name:'Done',exact:true})).toBeVisible();        // still in Arrange mode
  await box.focus();await page.keyboard.press('d');
  await page.keyboard.press('ArrowRight');                                              // x = 4
  await page.keyboard.press('Enter');                                                   // corner 1 set
  await page.keyboard.press('ArrowRight');                                              // widen by 1 cell (w = 24)
  await page.keyboard.press('Enter');                                                   // apply
  await page.getByRole('button',{name:'Done',exact:true}).click();
  await expect(page.locator('#knobNum')).toHaveText('v2');
  const d=db();const vs=await versions(page,id);const spec=JSON.parse(d.prepare('SELECT spec FROM versions WHERE id = ?').pluck().get(vs[0].id) as string);d.close();
  expect(spec.layout.placed.note.x).toBe(4);expect(spec.layout.placed.note.w).toBe(24);
});

test('select area first on dots, then click or drag a piece into it; shows exact deficit and supports Undo/Redo',async({page})=>{
  await signIn(page);const id=await build(page);
  await page.getByRole('button',{name:'Arrange',exact:true}).click();
  const f=page.frameLocator('#preview iframe');const box=f.getByRole('button',{name:/use the arrow keys to move/}).first();
  await expect(box).toBeVisible();
  const g=(await f.locator('.k-grid-squares').boundingBox())!;const cell=await f.locator('.k-grid-squares').evaluate(e=>Number((e as HTMLElement).dataset.unit)*4);
  const b=(await box.boundingBox())!;const y0=b.y+b.height+cell*0.6;
  // 1) Draw a 1x2 area FIRST (no piece selected): hovering the piece previews exact column shortage
  await page.mouse.move(g.x+cell*0.1,y0);await page.mouse.down();await page.mouse.move(g.x+cell*1.1,y0+cell*2,{steps:4});await page.mouse.up();
  await expect(f.locator('.k-arrange-target')).toBeVisible();
  await box.hover();
  await expect(f.locator('.k-arrange-target span')).toContainText('Needs 2 more columns');
  // 2) Draw a valid 6x2 area FIRST, then click the piece to pop and squeeze it right in
  await page.mouse.move(g.x+cell*1.1,y0);await page.mouse.down();await page.mouse.move(g.x+cell*7.1,y0+cell*2,{steps:6});await page.mouse.up();
  await expect(f.locator('.k-arrange-target span')).toContainText('6 × 2');
  await box.hover();
  await expect(f.locator('.k-arrange-target span')).toContainText('Squeeze');
  await box.click();
  await expect(f.locator('.k-arrange-target')).toBeHidden();
  await expect(page.locator('#viewing')).toContainText('fills the 6 × 2 area');
  // 3) Undo then Redo restores the squeezed geometry
  await box.focus();
  await page.keyboard.press('Control+z');
  await expect(page.locator('#viewing')).toHaveText('Undone.');
  await page.keyboard.press('Control+Shift+z');
  await expect(page.locator('#viewing')).toHaveText('Redone.');
  await page.getByRole('button',{name:'Done',exact:true}).click();
  await expect(page.locator('#knobNum')).toHaveText('v2');
  const d=db();const vs=await versions(page,id);const spec=JSON.parse(d.prepare('SELECT spec FROM versions WHERE id = ?').pluck().get(vs[0].id) as string);d.close();
  expect(spec.layout.placed.note.x).toBe(4);expect(spec.layout.placed.note.w).toBe(24);
});

test('multi-select Make section, Collapse, spacing presets, Fine grid, Sticky, Tidy up, and empty-section removal + Undo',async({page})=>{
  await signIn(page);const id=await build(page,'Build a multi-piece board');
  await page.getByRole('button',{name:'Arrange',exact:true}).click();
  const f=page.frameLocator('#preview iframe');
  const a=f.locator('.k-arrange-box[data-id="a"]'), b=f.locator('.k-arrange-box[data-id="b"]');
  await expect(a).toBeVisible();
  // Spacing preset & Fine grid toggle in header strip
  await page.getByRole('button',{name:'Fine grid',exact:true}).click();
  await expect(f.locator('.k-grid-squares')).toHaveAttribute('data-fine','');
  await page.getByRole('button',{name:'Fine grid',exact:true}).click();
  await page.getByRole('button',{name:'Roomy',exact:true}).click();
  await expect(f.locator('.k-grid-squares')).toHaveAttribute('data-spacing','roomy');
  // Single piece Sticky toggle
  await a.click();
  await page.getByRole('button',{name:'Sticky',exact:true}).click();
  await expect(a.locator('.k-arrange-tag')).toHaveText('Sticky');
  // Shift+click multi-select -> Align / Make section
  await b.click({modifiers:['Shift']});
  await expect(page.getByRole('button',{name:'Align left',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Equal width',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Make section',exact:true}).click();
  await expect(f.locator('.k-arrange-sec')).toBeVisible();
  // Collapse & Expand section
  await page.getByRole('button',{name:'Collapse',exact:true}).click();
  await expect(a).toBeHidden();
  await page.getByRole('button',{name:'Expand',exact:true}).click();
  await expect(a).toBeVisible();
  // Tidy up preview + Cancel
  await page.getByRole('button',{name:'Tidy up',exact:true}).click();
  await expect(page.getByRole('button',{name:'Apply tidy',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Cancel',exact:true}).click();
  // Save and verify layout persisted sections, spacing, and sticky
  await page.getByRole('button',{name:'Done',exact:true}).click();
  await expect(page.locator('#knobNum')).toHaveText('v2');
  const d=db();const vs=await versions(page,id);const spec=JSON.parse(d.prepare('SELECT spec FROM versions WHERE id = ?').pluck().get(vs[0].id) as string);d.close();
  expect(spec.layout.spacing).toBe('roomy');
  expect(spec.layout.sticky).toContain('a');
  expect(spec.layout.sections?.length).toBe(1);
  expect(spec.layout.sections[0].pieceIds).toEqual(['a','b']);
});

test('emptying a section keeps a dotted outline until a separate click outside, then Undo restores it',async({page})=>{
  await signIn(page);await build(page,'Build a multi-piece board');
  await page.getByRole('button',{name:'Arrange',exact:true}).click();
  const f=page.frameLocator('#preview iframe');
  const a=f.locator('.k-arrange-box[data-id="a"]'), b=f.locator('.k-arrange-box[data-id="b"]'), c=f.locator('.k-arrange-box[data-id="c"]');
  await expect(a).toBeVisible();
  // Select `c` alone and make a 1-piece section (via Shift+click trick or select c then make_section? Let's drag `c` out of a 2-piece section? No: make section of `a` + `b`, drag `a` and `b` down onto empty rows!)
  const cb=(await c.boundingBox())!;
  const cell=await f.locator('.k-grid-squares').evaluate(e=>Number((e as HTMLElement).dataset.unit)*4);
  // Make a section from `a` and `b`, then drag both down below `c` so the section becomes empty!
  await a.click();await b.click({modifiers:['Shift']});
  await page.getByRole('button',{name:'Make section',exact:true}).click();
  await expect(f.locator('.k-arrange-sec')).toBeVisible();
  const ab=(await a.boundingBox())!;
  await page.mouse.move(ab.x+ab.width/2,ab.y+ab.height/2);await page.mouse.down();
  await page.mouse.move(ab.x+ab.width/2,cb.y+cb.height+cell*0.8,{steps:6});await page.mouse.up();
  const bb=(await b.boundingBox())!;
  await page.mouse.move(bb.x+bb.width/2,bb.y+bb.height/2);await page.mouse.down();
  await page.mouse.move(bb.x+bb.width/2,cb.y+cb.height+cell*0.8,{steps:6});await page.mouse.up();
  // Section is now empty and MUST remain as a dotted outline after the drop
  await expect(f.locator('.k-arrange-sec.empty')).toBeVisible();
  // A separate click outside the empty section removes it and offers Undo
  await c.click();
  await expect(f.locator('.k-arrange-sec')).toHaveCount(0);
  await expect(page.locator('#viewing')).toContainText('Empty section removed');
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await expect(f.locator('.k-arrange-sec.empty')).toBeVisible();
});

test('island: top-centre tools grow into a panel over the app without moving it; one highlight lands on the tool; Esc closes',async({page})=>{
  await signIn(page);await build(page);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const island=page.locator('#island'), canvas=page.locator('#canvas'), appsBtn=page.locator('#dock button[data-panel="apps"]'), shape=page.locator('#islandShape');
  const vp=page.viewportSize()!, iBox=(await island.boundingBox())!;
  expect(Math.abs(iBox.x+iBox.width/2-vp.width/2)).toBeLessThan(4);                  // centred
  expect(iBox.y).toBeLessThan(20);                                                    // in the top bar
  const layoutOf=()=>canvas.evaluate(e=>({x:(e as HTMLElement).offsetLeft,w:(e as HTMLElement).offsetWidth}));  // layout, not the eased-back scale
  const before=await layoutOf(), restClip=await shape.evaluate(e=>getComputedStyle(e).clipPath);
  await appsBtn.click();
  await expect(page.locator('#sheet')).toHaveClass(/open/);
  await page.waitForTimeout(1100);                                                    // let the Final spring settle
  expect(await layoutOf()).toEqual(before);                                          // the app never moves (it only eases back, Final's 98.5%)
  expect(await shape.evaluate(e=>getComputedStyle(e).clipPath)).not.toBe(restClip);  // the island grew
  const ind=(await page.locator('.island-ind').boundingBox())!, ab=(await appsBtn.boundingBox())!;
  expect(Math.abs(ind.x+ind.width/2-(ab.x+ab.width/2))).toBeLessThan(3);             // the highlight sits on the tool
  await page.keyboard.press('Escape');
  await expect(page.locator('#sheet')).not.toHaveClass(/open/);
});

test('full-screen preview (F / expand button, Esc returns), / focuses bar, and crowded ring Live jump + search',async({page})=>{
  await signIn(page);const id=await build(page);
  // 1) `/` focuses the chat bar from anywhere
  await page.locator('#appTitle').click();
  await page.keyboard.press('/');
  await expect(page.locator('#prompt')).toBeFocused();
  // 2) `F` (or expand button) hides chrome and expands #canvas to full viewport; Esc returns
  await page.locator('#fullscreenBtn').click();
  await expect(page.locator('body')).toHaveClass(/full-preview/);
  const fullBox=(await page.locator('#canvas').boundingBox())!;
  const vp=page.viewportSize()!;
  expect(fullBox.x).toBe(0);expect(fullBox.y).toBe(0);expect(fullBox.width).toBe(vp.width);expect(fullBox.height).toBe(vp.height);
  await page.keyboard.press('Escape');
  await expect(page.locator('body')).not.toHaveClass(/full-preview/);
  // 3) Crowded ring: 18 versions with v2 published Live -> Live is outside the visible 12 slices at v18
  await seedVersions(page,id,18);
  const vs=await versions(page,id);
  const v2=vs.find((x:any)=>x.n===2);
  await page.request.post(`/api/apps/${id}/publish`,{headers,data:{versionId:v2.id}});
  await page.reload();
  await expect(page.locator('#knobNum')).toHaveText('v18');
  await page.locator('#knob').hover();
  // Live v2 jump mark appears on the hub edge and jumps straight to v2
  const jump=page.locator('#ringLiveJump');
  await expect(jump).toBeVisible();
  await expect(jump).toContainText('Live v2');
  // Search filters the Versions tab inside the merged Conversation view
  await page.getByRole('button', { name: 'Conversation history', exact: true }).click();
  await page.locator('[data-hist-tab="versions"]').click();
  await page.locator('#versionSearch').fill('Saved note 14');
  await expect(page.locator('#versionList .version-row')).toHaveCount(1);
  await expect(page.locator('#versionList .version-row').first()).toContainText('v14');
  await page.locator('#versionSearch').fill('');
  await page.keyboard.press('Escape');
  await page.locator('#knob').hover();
  await jump.click();
  await expect(page.locator('#knobNum')).toHaveText('v2');
  await expect(jump).toBeHidden();
});

test('Code and Data open as a split view with draggable divider and bidirectional piece ↔ code hover', async ({ page }) => {
  await signIn(page);
  const apps = await (await page.request.get('/api/lab/apps')).json();
  const ex = apps.find((a: any) => a.title.includes('Referral review'));
  expect(ex).toBeTruthy();
  await page.goto(`/?app=${ex.id}`);
  await expect(page.locator('#preview iframe')).toHaveCount(1);
  await expect(page.locator('body')).toHaveAttribute('data-ready', '1');
  const fullW = (await page.locator('.frame').boundingBox())!.width;

  // Open Code from the dock: split pane opens beside the live app, dock sheet stays closed
  await page.locator('#dock button[data-panel="code"]').click();
  await expect(page.locator('body')).toHaveClass(/split-open/);
  await expect(page.locator('#sheet')).not.toHaveClass(/open/);
  await expect(page.locator('#splitPane')).toBeVisible();
  await expect(page.locator('#splitBody .code-line').first()).toBeVisible();
  await expect(page.locator('#splitPieces .piece-pill').first()).toBeVisible();
  const frameBox = (await page.locator('.frame').boundingBox())!;
  const paneBox = (await page.locator('#splitPane').boundingBox())!;
  expect(frameBox.width).toBeLessThan(fullW - 200);
  expect(frameBox.x + frameBox.width).toBeLessThanOrEqual(paneBox.x + 2);

  // Drag the divider left to widen the split pane
  const handle = (await page.locator('#splitHandle').boundingBox())!;
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(handle.x - 90, handle.y + handle.height / 2, { steps: 6 });
  await page.mouse.up();
  const widerBox = (await page.locator('#splitPane').boundingBox())!;
  expect(widerBox.width).toBeGreaterThan(paneBox.width + 40);

  // Code -> App: hovering a piece's code line highlights that piece in the live app
  const pieceLine = page.locator('#splitBody .code-line[data-piece]').first();
  const pieceId = (await pieceLine.getAttribute('data-piece'))!;
  expect(pieceId).toBeTruthy();
  const frame = page.frameLocator('#preview iframe');
  await pieceLine.hover();
  await expect(pieceLine).toHaveClass(/hot/);
  await expect(frame.locator(`[data-area="${pieceId}"]`)).toHaveClass(/k-code-hover/);

  // Clear hover, then App -> Code: hovering a piece inside the live app highlights its code lines
  await page.locator('#appTitle').hover();
  await expect(frame.locator(`[data-area="${pieceId}"]`)).not.toHaveClass(/k-code-hover/);
  const areaBox = (await frame.locator(`[data-area="${pieceId}"]`).boundingBox())!;
  await page.mouse.move(areaBox.x + areaBox.width / 2, areaBox.y + Math.min(28, areaBox.height / 2));
  await expect(page.locator(`#splitBody .code-line.hot[data-piece="${pieceId}"]`).first()).toBeVisible();

  // Switch to Data tab in the split view: shows collection table with sample rows & patient-detail tag
  await page.locator('.split-tabs button[data-split="data"]').click();
  await expect(page.locator('.split-tabs button[data-split="data"]')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#splitBody .data-table').first()).toBeVisible();
  expect(await page.locator('#splitBody .data-table tbody tr').count()).toBeGreaterThan(3);
  await expect(page.locator('#splitBody .tag').first()).toContainText('patient detail');

  // Esc closes the split and returns the live app to full canvas width
  await page.keyboard.press('Escape');
  await expect(page.locator('body')).not.toHaveClass(/split-open/);
  await expect(page.locator('#splitPane')).toBeHidden();
  const restoredW = (await page.locator('.frame').boundingBox())!.width;
  expect(restoredW).toBeGreaterThan(fullW - 8);
});

test('two UI modes: defaults to Dark (Smoked glass) and toggles to Light (Schematic) with light preview & wires', async ({ page }) => {
  await signIn(page); await build(page);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('#preview iframe')).toHaveAttribute('src', /theme=dark/);
  expect(await page.locator('#wires path').count()).toBe(0);

  // Switch to Light · Schematic via top-bar toggle (updates sealed iframe live without reload flash)
  await page.locator('#themeBtn').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.frameLocator('#preview iframe').locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('#wires path').first()).toBeAttached();

  // Persists across reload
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('#preview iframe')).not.toHaveAttribute('src', /theme=dark/);

  // Switch back to Dark · Smoked glass inside Settings
  await page.locator('#dock button[data-panel="settings"]').click();
  await page.locator('[data-set-theme="dark"]').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.frameLocator('#preview iframe').locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(await page.locator('#wires path').count()).toBe(0);
});

// Use saved, healthy fixture versions so the ring tests exercise the real frame API
// without spending time building the same note a dozen times.
async function seedVersions(page: Page, id: string, count: number) {
  const d = db();
  const first = d.prepare('SELECT * FROM versions WHERE app_id = ?').get(id) as any;
  const { addVersion } = await import('../../server/apps/store.js');
  for (let n = 2; n <= count; n++) addVersion(d, id, {
    kind: 'edit', summary: `Saved note ${n}`, prompt: `Update ${n}`, spec: JSON.parse(first.spec),
    source: first.source, bundle: first.bundle, createdBy: 'usr_maya', health: 'ok',
  });
  d.close(); await page.reload();
  await expect(page.locator('#preview iframe')).toHaveAttribute('title', `App preview v${count}`);
}

test('ring stays fixed size on hover without maximising, closes on exit, and supports keyboard focus', async ({ page }) => {
  await signIn(page); await build(page);
  await expect(page.locator('#ring')).not.toHaveClass(/open/);
  const restW = (await page.locator('.ring-wheel').boundingBox())!.width;
  await page.locator('#knob').hover();
  await expect(page.locator('#ring')).toHaveClass(/open/);
  await expect(page.locator('#dial')).toBeVisible();
  await page.waitForTimeout(300);
  const hoverW = (await page.locator('.ring-wheel').boundingBox())!.width;
  // Direction A: ring never maximises or zooms on hover
  expect(Math.abs(hoverW - restW)).toBeLessThan(2);
  await page.locator('#disc').hover();
  await expect(page.locator('#ring')).toHaveClass(/open/);
  await page.locator('#appTitle').hover();
  await expect(page.locator('#ring')).not.toHaveClass(/open/);
  await page.locator('#knob').focus();
  await expect(page.locator('#ring')).toHaveClass(/open/);
  await page.locator('#knob').press('Escape');
  await expect(page.locator('#ring')).not.toHaveClass(/open/);
});

test('wheel accumulates a notch on either axis, throttles steps, and mounts only after the spring settles', async ({ page }) => {
  await signIn(page); const id = await build(page); await seedVersions(page, id, 5);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const mounted: string[] = [];
  page.on('request', req => { if (req.url().endsWith(`/api/apps/${id}/frames`)) mounted.push(req.postDataJSON().versionId); });
  await page.locator('#knob').hover();
  // Synthetic wheel events make the original 40px / 150ms contract deterministic.
  const wheel = async (x: number, y: number) => page.locator('#ringSvg').dispatchEvent('wheel', { deltaX: x, deltaY: y });
  await wheel(0, -20);
  await expect(page.locator('#knobNum')).toHaveText('v5');
  await wheel(0, -20);
  await expect(page.locator('#knobNum')).toHaveText('v4');
  await expect(page.locator('#ring')).toHaveAttribute('data-settled', 'false');
  await expect(page.locator('#preview iframe')).toHaveAttribute('title', 'App preview v5');
  expect(mounted).toHaveLength(0);
  await wheel(-40, 0); // too soon: no second step
  await expect(page.locator('#knobNum')).toHaveText('v4');
  await page.waitForTimeout(160);
  await wheel(-1, 0);
  await expect(page.locator('#knobNum')).toHaveText('v3');
  await expect(page.locator('#ring')).toHaveAttribute('data-settled', 'true');
  await expect(page.locator('#preview iframe')).toHaveAttribute('title', 'App preview v3');
  await expect(page.locator('#appState')).toContainText('read only');
  const vs = await versions(page, id);
  expect(mounted).toEqual([vs.find((v: any) => v.n === 3).id]);
  expect(await page.locator('#preview iframe').count()).toBe(1);
  await page.screenshot({ path: 'test-results/builder-ring-scrub.png' });
});

test('click turns to a slice, and older versions remain reachable through the 12-slice window', async ({ page }) => {
  await signIn(page); const id = await build(page); await seedVersions(page, id, 15);
  await page.locator('#knob').hover();
  await expect(page.locator('#ringSvg [data-version]')).toHaveCount(12);
  await expect(page.locator('#ringSvg [data-version="1"]')).toHaveCount(0);
  await page.locator('#ringSvg [data-version="4"]').click();
  await expect(page.locator('#preview iframe')).toHaveAttribute('title', 'App preview v4');
  await expect(page.locator('#knobNum')).toHaveText('v4');
  await page.locator('#knob').focus();
  await page.locator('#knob').press('ArrowLeft');
  await expect(page.locator('#preview iframe')).toHaveAttribute('title', 'App preview v3');
  await page.locator('#knob').press('Home');
  await expect(page.locator('#preview iframe')).toHaveAttribute('title', 'App preview v1');
  await expect(page.locator('#ringCounter')).toHaveText('01 / 15');
  await page.locator('#knob').press('End');
  await expect(page.locator('#preview iframe')).toHaveAttribute('title', 'App preview v15');
  await expect(page.locator('#ringCounter')).toHaveText('15 / 15');
});

for (const reducedMotion of ['reduce', 'no-preference'] as const) {
  test(`press-and-hold publishes with ${reducedMotion === 'reduce' ? 'a static state' : 'a travelling loader'} then moves Live`, async ({ page }) => {
    await signIn(page); const id = await build(page); await seedVersions(page, id, 3);
    await page.emulateMedia({ reducedMotion });
    // Quick tap must NOT publish
    await holdToPublish(page, 180);
    await page.waitForTimeout(150);
    expect((await app(page, id)).publishedVersionId).toBeNull();
    // Keep the actual POST pending long enough to inspect the loader, then send it.
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    await page.route(`**/api/apps/${id}/publish`, async route => { await pending; await route.continue(); });
    await holdToPublish(page, 820);
    await expect(page.locator('#ring')).toHaveAttribute('aria-busy', 'true');
    await expect(page.locator('#ring')).toHaveAttribute('data-loading', reducedMotion === 'reduce' ? 'static' : 'travelling');
    await expect(page.locator('.publish-state')).toHaveText('Publishing…');
    const spinTransform = () => page.locator('#ringSpinArc').evaluate(el => (el as HTMLElement).style.transform);
    const before = await spinTransform();
    await page.waitForTimeout(350);
    if (reducedMotion === 'reduce') expect(await spinTransform()).toEqual(before);
    else expect(await spinTransform()).not.toEqual(before);
    expect((await app(page, id)).publishedVersionId).toBeNull();
    await page.screenshot({ path: `test-results/builder-ring-publishing-${reducedMotion}.png` });
    release();
    await expect(page.locator('#ring')).toHaveAttribute('data-loading', 'idle');
    await expect(page.locator('#ring')).toHaveAttribute('aria-busy', 'false');
    await expect(page.locator('#appState')).toContainText('Live v3');
    await expect(page.locator('#ringSvg [data-version="3"]')).toHaveAttribute('aria-label', /Live/);
    await expect(page.locator('#ringSvg [data-version="3"] .slice-live')).toBeVisible();
  });
}

test('a failed publish stops the loader and keeps the reason in the inline pill', async ({ page }) => {
  await signIn(page); const id = await build(page);
  await page.route(`**/api/apps/${id}/publish`, route => route.fulfill({ status: 500, json: { error: 'Publishing failed. Try again.' } }));
  await holdToPublish(page, 820);
  await expect(page.locator('#publishError')).toHaveText('Publishing failed. Try again.');
  await expect(page.locator('#ring')).toHaveAttribute('data-loading', 'idle');
  await expect(page.locator('#ring')).toHaveAttribute('aria-busy', 'false');
  expect((await app(page, id)).publishedVersionId).toBeNull();
});

test('the bar owns keyboard input focus without an inner focus rectangle', async ({ page }) => {
  await signIn(page); await page.locator('#prompt').focus();
  await expect(page.locator('#prompt')).toBeFocused();
  expect(await page.locator('#prompt').evaluate(el => getComputedStyle(el).outlineStyle)).toBe('none');
  expect(await page.locator('#bar').evaluate(el => getComputedStyle(el).boxShadow)).toContain('2px');
});


test('Arrange mode starts from the heights people see, not the stored minimums', async ({ page }) => {
  await signIn(page); await page.locator('#prompt').fill('Build a tall-piece board'); await page.locator('#send').click();
  await expect(page.locator('#knobNum')).toHaveText('v1');
  const f = page.frameLocator('#preview iframe');
  const seen = await f.locator('[data-area="a"]').evaluate(el => el.getBoundingClientRect().height);
  await page.getByRole('button',{name:'Arrange',exact:true}).click();
  const box = f.locator('.k-arrange-box[data-id="a"]');
  await expect(box).toBeVisible();
  await expect.poll(() => box.evaluate(el => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(seen - 12);
  await page.waitForTimeout(500);
  // while dragging, the drop preview shows the size it will land and save at: the real height, not the stored minimum
  const cell = await f.locator('.k-grid-squares').evaluate(e => Number((e as HTMLElement).dataset.unit) * 4);
  const b = (await box.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + 20); await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + 20 + cell * 6, { steps: 8 });
  const [, rows] = ((await f.locator('.k-arrange-land span').textContent()) ?? '').match(/× ([\d.]+)/) ?? [];
  expect(Number(rows)).toBeGreaterThanOrEqual(Math.floor((seen / cell) * 4) / 4 - 0.25);
  await page.mouse.up();
  // nothing overlaps after growing
  const rects = await f.locator('.k-arrange-box').evaluateAll(els => els.map(e => e.getBoundingClientRect()).map(r => ({ l: r.left, r: r.right, t: r.top, b: r.bottom })));
  for (const a of rects) for (const b of rects) if (a !== b) expect(a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1).toBe(false);
});

test('Cmd plus and minus zoom the app in the editor, Cmd 0 resets, keys work from inside the app too', async ({ page }) => {
  await signIn(page); await page.locator('#prompt').fill('Build a multi-piece board'); await page.locator('#send').click();
  await expect(page.locator('#knobNum')).toHaveText('v1');
  const iframe = page.locator('#preview iframe');
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('ControlOrMeta+Equal');
  await expect(page.locator('#zoomBtn')).toHaveText('110%');
  await expect(iframe).toHaveCSS('transform', /matrix\(1\.1, 0, 0, 1\.1/);
  await page.keyboard.press('ControlOrMeta+Minus'); await page.keyboard.press('ControlOrMeta+Minus');
  await expect(page.locator('#zoomBtn')).toHaveText('90%');
  // the frame keeps filling the canvas at any zoom
  const [outer, inner] = await Promise.all([page.locator('#preview').boundingBox(), iframe.boundingBox()]);
  expect(Math.abs(inner!.width - outer!.width)).toBeLessThan(2);
  // keys pressed with focus inside the sealed app reach the builder
  await page.frameLocator('#preview iframe').locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('ControlOrMeta+Equal');
  await expect(page.locator('#zoomBtn')).toBeHidden();             // back to 100%
  await page.keyboard.press('ControlOrMeta+Equal');
  await page.locator('#zoomBtn').click();
  await expect(page.locator('#zoomBtn')).toBeHidden();
  await expect(iframe).toHaveCSS('transform', 'none');
});
