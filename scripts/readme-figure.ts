/** Render the annotated README figure: docs/images/annotated/figure.html → docs/images/builder-annotated.png (2×).
 *    npx tsx scripts/readme-figure.ts [repoRoot]
 *  Regenerate after UI changes: scripts/readme-shot.ts (screenshot + boxes), then this. */
import path from 'node:path';
import { chromium } from '@playwright/test';

const root = path.resolve(process.argv[2] ?? '.');
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 2400, height: 1400 }, deviceScaleFactor: 2 });
await page.goto(`file://${path.join(root, 'docs/images/annotated/figure.html')}`);
await page.evaluate(() => document.fonts.ready);
// the figure decides its own canvas size (body width × height)
const size = await page.evaluate(() => ({ width: Math.ceil(document.body.scrollWidth), height: Math.ceil(document.body.scrollHeight) }));
await page.setViewportSize(size);
await page.waitForTimeout(300);
const out = path.join(root, 'docs/images/builder-annotated.png');
await page.screenshot({ path: out });
console.log(out);
await browser.close();
