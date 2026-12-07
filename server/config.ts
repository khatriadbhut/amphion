import crypto from 'node:crypto';
import fs from 'node:fs';
import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Two addresses = two browser origins.
 * The builder lives on `localhost`; generated apps are served from `127.0.0.1`.
 * Different host names mean the builder's cookies (host-only, on `localhost`) are never sent to app pages.
 */
export const config = {
  root,
  builder: {
    host: process.env.BUILDER_HOST ?? 'localhost',
    port: Number(process.env.BUILDER_PORT ?? 4400),
  },
  apps: {
    host: process.env.APPS_HOST ?? '127.0.0.1',
    port: Number(process.env.APPS_PORT ?? 4401),
  },
  dataDir: process.env.DATA_DIR ?? path.join(root, 'data'),
  ai: {
    geminiKey: process.env.GEMINI_API_KEY ?? '',
    model: process.env.GEMINI_MODEL ?? 'gemini-3.8-flash',
    liteModel: process.env.GEMINI_LITE_MODEL ?? 'gemini-3.5-flash-lite',
    budgetUsd: Number(process.env.AI_BUDGET_USD ?? 8),
    anthropicKey: process.env.ANTHROPIC_API_KEY ?? '',
  },
};

export const builderOrigin = () => `http://${config.builder.host}:${config.builder.port}`;
export const appsOrigin = () => `http://${config.apps.host}:${config.apps.port}`;
export const builderDbPath = () => path.join(config.dataDir, 'amphion.db');
export const companyDbPath = () => path.join(config.dataDir, 'company.db');

/** A server-only key (data/server.key, created on first use, owner-readable only, never committed). Used to DERIVE
 *  tokens that must be shown again later (prospect links) so the database never stores a usable token. */
let secret: Buffer | undefined;
export function serverSecret(): Buffer {
  if (secret) return secret;
  const f = path.join(config.dataDir, 'server.key');
  fs.mkdirSync(config.dataDir, { recursive: true });
  if (!fs.existsSync(f)) fs.writeFileSync(f, crypto.randomBytes(32), { mode: 0o600 });
  return (secret = fs.readFileSync(f));
}
