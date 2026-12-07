// Does an interrupted morph continue from where it is (no jump)? Sample the shape's visible box every frame across
// rapid clicks: open, then switch twice mid-flight, then close mid-flight. A jump = a big change in ONE frame.
import { chromium } from '@playwright/test';
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
await p.goto(`file://${process.argv[2]}/index.html`); await p.waitForTimeout(500);
await p.evaluate(`window.__s = []; { const sh = document.getElementById('shape'); const tick = function () { const c = getComputedStyle(sh).clipPath; const m = c.match(/inset\\(([^r)]*)/); if (m) { const v = m[1].trim().split(/\\s+/).map(parseFloat); const [t, r, bo] = v.length === 1 ? [v[0], v[0], v[0]] : v.length === 2 ? [v[0], v[1], v[0]] : [v[0], v[1], v[2]]; window.__s.push([460 - 2 * r, 720 - bo - t]); } requestAnimationFrame(tick); }; requestAnimationFrame(tick); }`);
const SEQ = process.argv[3] === 'baseline' ? [['settings', 900], [null, 900]] : [['settings', 90], ['share', 70], ['apps', 120], [null, 60], ['settings', 700], [null, 700]];
for (const [k, wait] of SEQ as [string | null, number][]) { await p.evaluate(`window.__island.setOpen(${k ? `'${k}'` : 'null'})`); await p.waitForTimeout(wait); }
const s: [number, number][] = await p.evaluate('window.__s');
let worst = 0; for (let i = 1; i < s.length; i++) worst = Math.max(worst, Math.abs(s[i][0] - s[i - 1][0]), Math.abs(s[i][1] - s[i - 1][1]));
console.log(`${process.argv[3] ?? 'interrupted'}: frames sampled: ${s.length}; biggest change between two frames: ${worst.toFixed(1)} px (the full morph is 260 px wide x 580 px tall)`);
await b.close();
