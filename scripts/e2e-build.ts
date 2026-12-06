/** Run against npm run dev. No SDK, keys, .env reads or database access in the driver. */
import { chromium, request as playwrightRequest, type Browser, type BrowserContext } from '@playwright/test';
import { parseArgs, runBuildDriver } from './lib/e2e-build.js';

let browser: Browser | undefined;
let context: BrowserContext | undefined;
let api: Awaited<ReturnType<typeof playwrightRequest.newContext>> | undefined;
try {
  const options = parseArgs(process.argv.slice(2));
  const origin = new URL(process.env.BUILDER_URL ?? `http://${process.env.BUILDER_HOST ?? 'localhost'}:${process.env.BUILDER_PORT ?? 4400}`).origin;
  api = await playwrightRequest.newContext({ baseURL: origin, extraHTTPHeaders: { origin }, timeout: 15_000 });
  const result = await runBuildDriver(options, {
    request: async <T>(path: string, body?: unknown): Promise<T> => {
      const res = await api!.fetch(path, { method: body === undefined ? 'GET' : 'POST', ...(body === undefined ? {} : { data: body }) });
      if (!res.ok()) {
        const detail = await res.json().catch(() => ({}));
        throw new Error(`${path}: HTTP ${res.status()} ${detail.error ?? res.statusText()}`);
      }
      return await res.json() as T;
    },
    openPreview: async (jobId, revisionId) => {
      if (!context) {
        browser = await chromium.launch({ headless: true });
        context = await browser.newContext({ storageState: await api!.storageState(), viewport: { width: 1440, height: 1000 } });
      }
      const page = await context.newPage();
      await page.goto(`${origin}/lab/sealed?job=${encodeURIComponent(jobId)}&revision=${encodeURIComponent(revisionId)}`, { waitUntil: 'domcontentloaded' });
    },
    wait: () => new Promise(resolve => setTimeout(resolve, 100)),
    now: () => Date.now(),
  });
  console.log(JSON.stringify(result));
  if (result.state !== 'done' || result.error) process.exitCode = 1;
} catch (error) {
  console.log(JSON.stringify({ state: 'driver_error', timingsMs: {}, aiCalls: [], repairs: 0, versionId: null, appId: null,
    seedReport: [], error: error instanceof Error ? error.message : String(error), jobs: [] }));
  process.exitCode = 1;
} finally {
  await context?.close();
  await browser?.close();
  await api?.dispose();
}
