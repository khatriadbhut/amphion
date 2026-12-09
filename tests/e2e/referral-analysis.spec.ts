import { expect, test, type Page } from '@playwright/test';
import { compileApp, kitRuntime } from '../../server/apps/compile.js';
import { generateSource } from '../../server/apps/generator.js';
import type { AppSpec } from '../../shared/app-spec.js';
import { referralAnalysis, referralRows, statusDonut } from '../fixtures/referral-analysis.js';

test.use({ viewport: { width: 1400, height: 1000 }, reducedMotion: 'reduce' });

async function openFixture(page: Page, spec: AppSpec) {
  const { css, js } = kitRuntime();
  await page.setContent('<div id="root"></div>');
  await page.addStyleTag({ content: css });
  await page.evaluate(rows => {
    Object.assign(window, { app: {
      list: async () => rows,
      ready: () => { document.body.dataset.ready = 'true'; },
      reportError: (message: string) => { throw new Error(message); },
    } });
  }, referralRows);
  await page.addScriptTag({ content: js });
  await page.addScriptTag({ content: await compileApp(generateSource(spec)) });
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
  await expect(page.locator('[data-area="by_reason"] [role="option"]')).toHaveCount(15);
}

async function expectContainedAreas(page: Page) {
  await expect.poll(() => page.locator('[data-area]').evaluateAll(areas => {
    const rects = areas.map(area => area.getBoundingClientRect());
    return areas.flatMap((area, i) => {
      const rect = rects[i];
      const overlaps = rects.slice(i + 1).some(other => rect.left < other.right && other.left < rect.right
        && rect.top < other.bottom && other.top < rect.bottom);
      return overlaps || area.scrollHeight > area.clientHeight + 1 || area.scrollWidth > area.clientWidth + 1
        ? [area.getAttribute('data-area')] : [];
    });
  })).toEqual([]);
}

test('the referral list grows and moves the AI-placed bar chart below it', async ({ page }) => {
  await openFixture(page, referralAnalysis);
  const list = page.locator('[data-area="by_reason"]');
  await expect.poll(async () => (await list.boundingBox())!.height).toBeGreaterThan(400);
  await expect(page.locator('[data-area="reason_chart"] svg.recharts-surface')).toBeVisible();
  await expectContainedAreas(page);
});

test('the referral list scrolls at its saved height when the chart is hand-pinned', async ({ page }) => {
  const layout = referralAnalysis.layout as { aiPlaced: string[] };
  await openFixture(page, { ...referralAnalysis, layout: { ...layout, aiPlaced: [] } });
  const list = page.locator('[data-area="by_reason"]');
  await expect(list).toHaveAttribute('data-content-conflict', 'true');
  expect(await list.evaluate(el => {
    const grid = el.parentElement!;
    return el.getBoundingClientRect().height - (8 * Number(grid.dataset.unit) - Number(grid.dataset.gap));
  })).toBeCloseTo(0, 1);
  await expectContainedAreas(page);
  const body = list.locator('.k-body');
  await expect(body).toHaveCSS('overflow-y', 'auto');
  expect(await body.evaluate(el => {
    el.scrollTop = el.scrollHeight;
    return el.scrollTop;
  })).toBeGreaterThan(0);
});

test('the custom donut renders three slices and counts the referral statuses', async ({ page }) => {
  await openFixture(page, statusDonut);
  const chart = page.locator('[data-area="reason_chart"]');
  await expect(chart.locator('path.recharts-sector')).toHaveCount(3);
  for (const status of ['Done', 'Waiting', 'Blocked']) await expect(chart.getByText(`${status}: 5`, { exact: true })).toBeVisible();
  await expectContainedAreas(page);
});
