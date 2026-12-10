/** Capture the builder for the README's annotated figure: a 1440×900 screenshot at 2× plus the exact box of every
 *  part the figure labels (CSS px), so leader lines land on real elements.
 *    npx tsx scripts/readme-shot.ts [appId] [userId] [--theme light|dark]   (against `npm run dev`)
 *  → docs/images/annotated/builder.png + docs/images/annotated/boxes.json */
import fs from 'node:fs';
import { chromium, request as pwRequest } from '@playwright/test';

const ORIGIN = 'http://localhost:4400';
const posArgs = process.argv.slice(2).filter((a, i, arr) => a !== '--theme' && arr[i - 1] !== '--theme');
const themeIdx = process.argv.indexOf('--theme');
const THEME = themeIdx >= 0 && process.argv[themeIdx + 1] === 'dark' ? 'dark' : 'light';
const USER = posArgs[1] ?? 'usr_nora';
const OUT = 'docs/images/annotated';
fs.mkdirSync(OUT, { recursive: true });

const api = await pwRequest.newContext({ baseURL: ORIGIN, extraHTTPHeaders: { origin: ORIGIN } });
await api.post('/api/login', { data: { userId: USER } });
let APP = posArgs[0] ?? 'app_Bp81rSXm02Ys';
const listRes = await api.get('/api/apps');
if (listRes.ok()) {
  const apps = (await listRes.json()) as Array<{ id: string }>;
  if (Array.isArray(apps) && apps.length && !apps.some((a) => a.id === APP)) APP = apps[0].id;
}
const browser = await chromium.launch();
const ctx = await browser.newContext({ storageState: await api.storageState(), viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, reducedMotion: 'reduce' });
const page = await ctx.newPage();
await page.addInitScript((t) => { localStorage.setItem('amphionTheme', t); }, THEME);
await page.goto(`${ORIGIN}/?app=${APP}`);
await page.locator('#preview iframe').waitFor();
await page.frameLocator('#preview iframe').locator('.k-title').first().waitFor();
await page.waitForTimeout(1500); // fonts, ring and caption settle
await page.mouse.move(720, 450); // nothing hovered

const parts: Record<string, string> = {
  mark: '.top .mark', appline: '#appline', fullscreen: '#fullscreenBtn', avatar: '#avatar',
  dock: '#dock', dock_apps: '[data-panel="apps"]', dock_about: '[data-panel="about"]', dock_data: '[data-panel="data"]',
  dock_code: '[data-panel="code"]', dock_share: '[data-panel="share"]', dock_connect: '[data-panel="connect"]', dock_settings: '[data-panel="settings"]',
  frame_head: '.frame-head', viewing: '#viewing', arrange: '#arrangeBtn', app: '#preview', caption: '#thread',
  bar: '#bar', prompt: '#prompt', history: '#histBtn', send: '#send', ring: '#ring', ring_hub: '#knob', island: '#island', theme: '#themeBtn',
};
const boxes: Record<string, { x: number; y: number; w: number; h: number; visible: boolean; text: string }> = {};
for (const [name, sel] of Object.entries(parts)) {
  const el = page.locator(sel).first();
  const box = (await el.count()) ? await el.boundingBox() : null;
  const visible = (await el.count()) ? await el.isVisible() : false;
  const text = (await el.count()) ? ((await el.innerText().catch(() => '')) || (await el.getAttribute('aria-label')) || '').trim().slice(0, 80) : '';
  boxes[name] = box ? { x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.width), h: Math.round(box.height), visible, text } : { x: 0, y: 0, w: 0, h: 0, visible: false, text: '' };
}
// pieces inside the sealed app (frame coordinates + the frame's offset = page coordinates)
const frameBox = (await page.locator('#preview iframe').boundingBox())!;
const pieces = await page.frameLocator('#preview iframe').locator('.k-title').evaluateAll((els) => els.map((e) => {
  const p = (e.closest('[data-piece], .k-piece') as HTMLElement | null) ?? (e as HTMLElement); const r = p.getBoundingClientRect();
  return { title: (e.textContent ?? '').trim().slice(0, 60), x: r.x, y: r.y, w: r.width, h: r.height };
}));
const piecesOnPage = pieces.map((p) => ({ ...p, x: Math.round(p.x + frameBox.x), y: Math.round(p.y + frameBox.y), w: Math.round(p.w), h: Math.round(p.h) })).filter((p) => p.y < 900);
await page.screenshot({ path: `${OUT}/builder.png` });
fs.writeFileSync(`${OUT}/boxes.json`, JSON.stringify({ viewport: { width: 1440, height: 900, scale: 2 }, app: APP, parts: boxes, pieces: piecesOnPage }, null, 2));
console.log(Object.entries(boxes).map(([k, b]) => `${k.padEnd(13)} ${b.visible ? '✓' : '·'} ${b.x},${b.y} ${b.w}×${b.h} ${b.text.replace(/\s+/g, ' ').slice(0, 40)}`).join('\n'));
console.log(`pieces: ${piecesOnPage.map((p) => p.title).join(' | ')}`);
await browser.close(); await api.dispose();
