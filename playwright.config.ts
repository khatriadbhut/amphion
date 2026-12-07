import { defineConfig } from '@playwright/test';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

// The browser tests run their own server on separate ports with a throwaway data folder.
// (The config is loaded again inside test workers; they inherit E2E_DATA_DIR, so all share one folder.)
const dataDir = process.env.E2E_DATA_DIR ?? fs.mkdtempSync(path.join(os.tmpdir(), 'amphion-e2e-'));
process.env.E2E_DATA_DIR = dataDir;

export default defineConfig({
  outputDir: 'test-results/playwright', // Playwright wipes this at every start; live runs live in evaluation-runs/
  testDir: 'tests/e2e',
  workers: 1,
  timeout: 60_000,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:4520', headless: true },
  webServer: {
    command: 'node --import tsx server/seed/company.ts && node --import tsx tests/e2e/server.ts',
    url: 'http://localhost:4520/api/health',
    reuseExistingServer: false,
    timeout: 60_000,
    env: { BUILDER_PORT: '4520', APPS_PORT: '4521', DATA_DIR: dataDir, NODE_ENV: 'test', DOTENV_CONFIG_PATH: '/dev/null' },
  },
});
