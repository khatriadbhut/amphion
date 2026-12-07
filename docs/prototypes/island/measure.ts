import fs from 'node:fs';
import { chromium } from '@playwright/test';
const DIR = process.argv[2];
const browser = await chromium.launch();
const rows: string[] = [];
for (const engine of (process.argv[3] ?? 'size,clip,flip').split(',')) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(`file://${DIR}/index.html?engine=${engine}`); await page.waitForTimeout(600);
  const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.evaluate(`window.__f = []; { let last = performance.now(); const tick = function (t) { window.__f.push(t - last); last = t; requestAnimationFrame(tick); }; requestAnimationFrame(tick); }`);
  await browser.startTracing(page, { categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline'] });
  for (let r = 0; r < 3; r++) for (const k of ['settings', 'share', 'apps', null]) { await page.evaluate((key) => (window as any).__island.setOpen(key), k); await page.waitForTimeout(800); }
  const trace = JSON.parse((await browser.stopTracing()).toString());
  const frames: number[] = await page.evaluate('window.__f.slice(5)');
  const sum = (names: string[]) => trace.traceEvents.filter((e: any) => names.includes(e.name) && e.dur).reduce((s: number, e: any) => s + e.dur, 0) / 1000;
  const p = (q: number) => { const s = [...frames].sort((a, b) => a - b); return s[Math.floor(q * (s.length - 1))]; };
  const dropped = frames.filter((f) => f > 25).length;
  rows.push(`| ${engine} | ${sum(['Layout']).toFixed(1)} | ${sum(['UpdateLayoutTree']).toFixed(1)} | ${sum(['Paint']).toFixed(1)} | ${sum(['RasterTask']).toFixed(1)} | ${p(0.5).toFixed(1)} / ${p(0.95).toFixed(1)} / ${Math.max(...frames).toFixed(1)} | ${dropped} of ${frames.length} |`);
  await ctx.close();
}
console.log('12 morphs per engine, CPU slowed 4×. Times are totals in ms.\n\n| engine | layout | style | paint | raster | frame ms p50 / p95 / max | frames over 25 ms |\n|---|---|---|---|---|---|---|\n' + rows.join('\n'));
await browser.close();
