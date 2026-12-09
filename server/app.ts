import { mountConnections } from './connections/routes.js';
import type { ProxyDeps } from './connections/proxy.js';
import { mountAppRoutes } from './apps/routes.js';
import { GoogleGenAI } from '@google/genai';
import { GeminiProvider } from './ai/gemini.js';
import { ClaudeProvider } from './ai/claude.js';
import { mountModelChoice } from './ai/model-choice.js';
import { mountUsage } from './ai/usage.js';
import { MeasuredAiProvider } from './ai/measured-provider.js';
import { SpendLedger } from './ai/ledger.js';
import { Harness, type HarnessOptions } from './harness/jobs.js';
import { ModelLimiter } from './harness/limiter.js';
import { mountHarness } from './harness/routes.js';
import express, { type Express, type Request, type Response, type NextFunction } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { buildSync } from 'esbuild';
import type { DB } from './db/index.js';
import { openCompanyDbReadOnly } from './db/index.js';
import { builderOrigin, companyDbPath, config } from './config.js';
import { PEOPLE } from './auth/people.js';
import { endSession, requirePerson, sessionMiddleware, startSession } from './auth/sessions.js';
import { bridgeHandler } from './apps/bridge.js';
import { FrameError, frameForCall, killFrame, openFrame } from './apps/frames.js';
import { mountAppsHost } from './apps/host.js';
import { ensureLabApps, mountProbe, probeHits } from './apps/lab.js';
import { canEdit, canUse, type AppRow } from './apps/access.js';
import { mountSharingRoutes } from './apps/sharing.js';

const DEV = process.env.NODE_ENV !== 'production';

/**
 * Only answer requests addressed to the expected host name.
 * Blocks DNS-rebinding and makes sure the builder is only ever used from its own origin.
 */
function onlyHost(expected: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.headers.host !== expected) return res.status(421).type('text').send(`Use http://${expected}`);
    next();
  };
}

function baseHeaders(_req: Request, res: Response, next: NextFunction) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  next();
}

/** State-changing API calls must come from the builder's own pages (on top of the SameSite=Strict cookie). */
function sameOriginWrites(req: Request, res: Response, next: NextFunction) {
  if (req.method === 'GET' || req.method === 'HEAD') return next();
  if (req.headers.origin !== builderOrigin()) return res.status(403).json({ error: 'Cross-site request refused.' });
  next();
}

// Company data, read-only. Published apps read the company database; drafts read ONLY the sample copy
// (data/company-sample.db), so real data meets a new design only at Publish (locked decision).
// In this project both files are fictional; the seed writes both.
const companyDbs = new Map<string, DB>();
function company(mode: 'draft' | 'published'): DB | undefined {
  const file = mode === 'draft' ? companyDbPath().replace(/\.db$/, '-sample.db') : companyDbPath();
  if (!companyDbs.has(file) && fs.existsSync(file)) companyDbs.set(file, openCompanyDbReadOnly(file));
  return companyDbs.get(file);
}

let labJs: string | undefined;
let builderJs: string | undefined;
function builderBundle(): string {
  if (!builderJs || DEV) builderJs = buildSync({ entryPoints: [path.join(config.root, 'client/builder/app.ts')], bundle: true, format: 'iife', target: 'es2020', write: false }).outputFiles[0].text;
  return builderJs;
}
function labBundle(): string {
  if (!labJs || DEV) {
    labJs = buildSync({ entryPoints: [path.join(config.root, 'client', 'lab', 'sealed.ts')], bundle: true, format: 'iife', target: 'es2020', write: false }).outputFiles[0].text;
  }
  return labJs;
}

/** The builder: the interface people use, its API, and the bridge endpoint apps reach through it. */
export function createBuilderApp(db: DB, harnessOptions?: HarnessOptions, connectionOptions?: { proxy?: ProxyDeps }): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(onlyHost(`${config.builder.host}:${config.builder.port}`));
  app.use(baseHeaders);
  app.use((_req, res, next) => {
    res.setHeader('X-Frame-Options', 'DENY'); // nobody may frame the builder
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), bluetooth=(), hid=()');
    next();
  });
  if (DEV) mountProbe(app, '/api/probe'); // before the write guard: probes must see every attempt
  app.use('/api', sameOriginWrites);
  app.use(express.json({ limit: '8mb' }));
  app.use(sessionMiddleware(db));

  const ledger = new SpendLedger(db, config.ai.budgetUsd); // one ledger (cap from AI_BUDGET_USD): both providers count against the same cap
  const provider = harnessOptions ? harnessOptions.provider : config.ai.geminiKey
    ? new MeasuredAiProvider({ provider: new GeminiProvider(new GoogleGenAI({ apiKey: config.ai.geminiKey })), ledger })
    : undefined;
  const claude = harnessOptions ? harnessOptions.claude : config.ai.anthropicKey
    ? new MeasuredAiProvider({ provider: ClaudeProvider.fromKey(config.ai.anthropicKey), ledger })
    : undefined;
  const harness = new Harness(db, { limiter: new ModelLimiter({
    'gemini-3.8-flash': Number(process.env.GEMINI_FLASH_RPM ?? 10),
    'gemini-3.5-flash-lite': Number(process.env.GEMINI_LITE_RPM ?? 20),
    'claude-haiku-5-5': Number(process.env.CLAUDE_HAIKU_RPM ?? 50),
    'claude-sonnet-5-5': Number(process.env.CLAUDE_SONNET_RPM ?? 50),
  }), ...harnessOptions, provider, claude });
  mountModelChoice(app, db, (p) => (p === 'gemini' ? !!provider : !!claude));
  mountUsage(app, db);
  app.locals.harness = harness;
  mountHarness(app, harness);
  mountAppRoutes(app, db);
  mountSharingRoutes(app, db, () => company('published'));
  mountConnections(app, db);

  app.get('/api/health', (_req, res) => res.json({ ok: true }));

  // Stand-in sign-in (single sign-on in production).
  app.get('/api/people', (_req, res) => res.json(PEOPLE.map(({ id, name, title }) => ({ id, name, title }))));
  app.post('/api/login', (req, res) => {
    const person = startSession(db, res, String(req.body?.userId ?? ''));
    if (!person) return res.status(400).json({ error: 'Unknown person.' });
    res.json(person);
  });
  app.post('/api/logout', (req, res) => { endSession(db, req, res); res.json({ ok: true }); });
  app.get('/api/me', requirePerson, (req, res) => res.json(req.person));

  // Sealed frames and the bridge.
  app.post('/api/apps/:id/frames', requirePerson, (req, res) => {
    try {
      const mode = req.body?.mode === 'published' ? 'published' : 'draft';
      const versionId = typeof req.body?.versionId === 'string' ? req.body.versionId : undefined;
      res.json(openFrame(db, req.person!, req.sessionId!, req.params.id, { mode, versionId, readOnly: req.body?.readOnly === true }));
    } catch (e) {
      if (e instanceof FrameError) return res.status(e.status).json({ error: e.message });
      throw e;
    }
  });
  app.post('/api/frames/:id/error', requirePerson, (req, res) => {
    try { const ctx = frameForCall(db, req.person!, req.sessionId!, req.params.id); db.prepare("UPDATE versions SET health = 'crashed' WHERE id = ?").run(ctx.version.id); res.json({ ok: true }); }
    catch (e) { if (e instanceof FrameError) return res.status(e.status).json({ error: e.message }); throw e; }
  });
  app.delete('/api/frames/:id', requirePerson, (req, res) => { killFrame(db, req.person!, req.params.id); res.json({ ok: true }); });
  const ownerOf = (appId: string) => db.prepare('SELECT owner_id FROM apps WHERE id = ?').pluck().get(appId) as string;
  app.post('/api/bridge', requirePerson, bridgeHandler({ db, company, ownerOf, proxy: connectionOptions?.proxy }));

  // The sealed-frame lab (step 2): shows the sandbox and the attack results.
  app.get('/api/lab/apps', requirePerson, async (req, res) => {
    const ids = await ensureLabApps(db);
    const rows = Object.values(ids).map((id) => db.prepare('SELECT * FROM apps WHERE id = ?').get(id) as AppRow);
    // dev only: apps made by scripts/try-build.ts (prompt tuning), newest first
    if (DEV) rows.push(...(db.prepare(`SELECT * FROM apps WHERE title LIKE 'Try · %' AND archived = 0 ORDER BY created_at DESC`).all() as AppRow[]));
    res.json(rows.filter((a) => canUse(req.person!, a)).map((a) => ({ id: a.id, title: a.title, canEdit: canEdit(req.person!, a) })));
  });
  if (DEV) app.get('/api/probe-hits', (_req, res) => res.json(probeHits));
  app.get('/lab/sealed', (_req, res) => res.type('html').send(LAB_PAGE));
  app.get('/lab/sealed.js', (_req, res) => res.type('js').send(labBundle()));

  app.get('/builder/app.js', (_req, res) => res.type('js').send(builderBundle()));
  app.get('/builder/:file(base.css|obsidian.css|themes.css)', (req, res) => res.type('css').send(fs.readFileSync(path.join(config.root, 'client/builder', req.params.file), 'utf8')));
  app.get('/builder/fonts/inter.woff2', (_req, res) => res.type('font/woff2').send(fs.readFileSync(path.join(config.root, 'node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2'))));
  app.get('/builder/fonts/geist.woff2', (_req, res) => res.type('font/woff2').send(fs.readFileSync(path.join(config.root, 'node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2'))));
  app.get('/builder/fonts/mono.woff2', (_req, res) => res.type('font/woff2').send(fs.readFileSync(path.join(config.root, 'node_modules/@fontsource-variable/geist-mono/files/geist-mono-latin-wght-normal.woff2'))));
  app.get('/', (_req, res) => res.type('html').send(fs.readFileSync(path.join(config.root, 'client/builder/index.html'), 'utf8')));
  return app;
}

/** The apps host: sealed pages, code, and frozen prospect snapshots. No access to people's sessions. */
export function createAppsApp(db: DB): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(onlyHost(`${config.apps.host}:${config.apps.port}`));
  app.use(baseHeaders);
  app.get('/health', (_req, res) => res.json({ ok: true }));
  if (DEV) mountProbe(app, '/probe');
  mountAppsHost(app, db);
  app.use((_req, res) => res.status(404).type('text').send('Not found'));
  return app;
}

const LAB_PAGE = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sealed frame lab</title>
<style>
  :root { --canvas:#fdfcfc; --surface:#f5f3f1; --hairline:#ebe8e4; --text:#4f4a45; --muted:#6b655e; --ink:#000; }
  @media (prefers-color-scheme: dark) { :root { --canvas:#141312; --surface:#1d1b1a; --hairline:#2c2927; --text:#d8d2cc; --muted:#9a938c; --ink:#fff; } }
  body { margin:0; background:var(--canvas); color:var(--text); font:14px/1.5 Inter, system-ui, sans-serif; }
  header { padding:20px 24px; border-bottom:1px solid var(--hairline); display:flex; gap:16px; align-items:center; flex-wrap:wrap; }
  h1 { font-weight:500; font-size:18px; margin:0; color:var(--ink); }
  main { display:grid; grid-template-columns: minmax(0,1fr) 320px; gap:0; min-height: calc(100vh - 70px); }
  @media (max-width: 820px) { main { grid-template-columns: 1fr; } }
  #stage { padding:16px; }
  #stage iframe { width:100%; height: calc(100vh - 140px); border:1px solid var(--hairline); border-radius:12px; background:#fff; }
  aside { border-left:1px solid var(--hairline); padding:16px; overflow:auto; max-height: calc(100vh - 70px); }
  button, select { font:inherit; padding:6px 12px; border-radius:8px; border:1px solid var(--hairline); background:var(--surface); color:var(--ink); cursor:pointer; }
  .status { font-size:13px; color:var(--muted); }
  .log { font:12px/1.4 ui-monospace, monospace; white-space:pre-wrap; color:var(--muted); }
  .prompt { border:1px solid var(--hairline); border-radius:12px; padding:12px; margin:8px 0; background:var(--surface); }
  .dead { color:#c0262d; }
</style></head>
<body>
<header><h1>Sealed frame lab</h1><span id="who" class="status"></span><span id="apps"></span><span id="state" class="status"></span></header>
<main><section id="stage"></section><aside><div id="prompts"></div><div class="log" id="log"></div></aside></main>
<script src="/lab/sealed.js"></script>
</body></html>`;
