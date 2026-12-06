// The sealed-frame lab: three hand-written apps used to show and test the sandbox before generated apps exist.
//   • Sealed frame demo — uses the bridge normally
//   • Attack lab        — tries ~40 ways out and reports each result
//   • Navigator         — navigates its own frame away (the bridge must shut)
// Plus "probes": addresses that record whether anything reached them (dev only).

import fs from 'node:fs';
import path from 'node:path';
import type { Express } from 'express';
import type { DB } from '../db/index.js';
import { config } from '../config.js';
import { createApp } from './store.js';
import { compileApp } from './compile.js';
import { generateSource, parseSpec } from './generator.js';
import { sampleRows } from './sample-data.js';
import { HARNESS_EXAMPLES } from '../../shared/examples.js';
import { newId, now } from '../db/index.js';

const ALL_TEAMS = ['implementation', 'intake-ops', 'customer-success', 'sales', 'compliance', 'engineering', 'founders'];

const LAB_APPS = [
  { title: 'Kit specimen', file: 'specimen.tsx', caps: { queries: ['flagged_referrals_today', 'customer_health', 'autonomy_rate_by_customer_week', 'faxes_received_today'] } },
  { title: 'Sealed frame demo', file: 'demo-app.js', caps: { collections: ['notes'], queries: ['customer_health'] } },
  { title: 'Attack lab', file: 'attack-app.js', caps: { collections: ['notes'], queries: ['customer_health'] } },
  { title: 'Navigator', file: 'navigator-app.js', caps: {} },
];

export async function ensureLabApps(db: DB): Promise<Record<string, string>> {
  const ids: Record<string, string> = {};
  for (const a of LAB_APPS) {
    const source = fs.readFileSync(path.join(config.root, 'runtime', 'lab', a.file), 'utf8');
    const existing = db.prepare(`SELECT a.id, v.source FROM apps a JOIN versions v ON v.id = a.draft_version_id WHERE a.title = ? AND a.owner_id = 'usr_nora' AND a.archived = 0`).get(a.title) as { id: string; source: string } | undefined;
    if (existing && existing.source === source) { ids[a.title] = existing.id; continue; }
    const code = a.file.endsWith('.tsx') ? await compileApp(source) : source; // .tsx goes through the real compile step
    if (existing) db.prepare(`UPDATE apps SET archived = 1, title = title || ' (old)' WHERE id = ?`).run(existing.id);
    const { app } = createApp(db, {
      title: a.title, ownerId: 'usr_nora', access: { use: ALL_TEAMS, edit: ALL_TEAMS },
      first: { kind: 'manual', summary: 'Hand-written lab app', spec: { capabilities: a.caps }, source, bundle: code, createdBy: 'usr_nora' },
    });
    ids[a.title] = app.id;
  }
  // The harness examples as real generated apps: app format → generator → compile → sealed frame.
  for (const ex of HARNESS_EXAMPLES) {
    const spec = parseSpec(ex.answer);
    const source = generateSource(spec);
    const title = `Example · ${spec.title}`;
    const existing = db.prepare(`SELECT a.id, v.source FROM apps a JOIN versions v ON v.id = a.draft_version_id WHERE a.title = ? AND a.owner_id = 'usr_nora' AND a.archived = 0`).get(title) as { id: string; source: string } | undefined;
    if (existing && existing.source === source) { ids[title] = existing.id; continue; }
    if (existing) db.prepare(`UPDATE apps SET archived = 1, title = title || ' (old)' WHERE id = ?`).run(existing.id);
    const { app } = createApp(db, {
      title, ownerId: 'usr_nora', access: { use: ALL_TEAMS, edit: ALL_TEAMS },
      first: { kind: 'generate', prompt: ex.request, summary: 'Harness example', spec, source, bundle: await compileApp(source), createdBy: 'usr_nora' },
    });
    // drafts use OUR fake rows (never model-written)
    const rows = sampleRows(spec, app.id);
    const ins = db.prepare(`INSERT INTO app_data (id, app_id, collection, row, rev, is_sample, created_by, created_at, updated_by, updated_at) VALUES (?, ?, ?, ?, 1, 1, 'usr_nora', ?, 'usr_nora', ?)`);
    for (const [col, list] of Object.entries(rows)) for (const r of list) ins.run(newId('row'), app.id, col, JSON.stringify(r), now(), now());
    ids[title] = app.id;
  }
  return ids;
}

// ---------- probes: record anything that reaches them (never mounted in production) ----------
export interface ProbeHit { tag: string; host: string; method: string; cookie: boolean; at: string }
export const probeHits: ProbeHit[] = [];

export function mountProbe(app: Express, prefix: string) {
  app.all(`${prefix}/:tag`, (req, res) => {
    probeHits.push({ tag: req.params.tag, host: String(req.headers.host), method: req.method, cookie: !!req.headers.cookie, at: new Date().toISOString() });
    if (req.query.page) return res.type('html').send('<!doctype html><p>probe page</p>'); // a page that really loads
    res.status(204).end();
  });
}
