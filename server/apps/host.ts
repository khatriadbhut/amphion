import { jobPreviewByToken } from '../harness/preview.js';
// The apps host (127.0.0.1): sealed app pages, code, and the read-only frozen prospect bridge.
// It has no sign-in and never runs live company queries.
// Every page is sandboxed twice: by the builder's <iframe sandbox> AND by a CSP `sandbox` header here,
// so even opening a frame address directly gives an isolated, opaque-origin page.

import express, { type Express } from 'express';
import path from 'node:path';
import { buildSync } from 'esbuild';
import type { DB } from '../db/index.js';
import { appsOrigin, builderOrigin, config } from '../config.js';
import { frameByToken } from './frames.js';
import { getVersion } from './store.js';
import { kitRuntime } from './compile.js';
import { prospectByToken } from './sharing.js';
import { prospectBridge } from './prospect-bridge.js';
import { audit } from '../audit.js';
import { newId, now } from '../db/index.js';

/**
 * Sandbox flags — keep in sync with the builder's <iframe sandbox>.
 * No allow-same-origin (opaque origin: no cookies/storage), no top navigation, NO popups and NO downloads:
 * a popup or a download link can carry data out in its address, so links go through app.open and files
 * through app.download — the builder page does both. allow-modals keeps print() working.
 */
export const SANDBOX_FLAGS = 'allow-scripts allow-forms allow-modals';

export function frameCsp(prospect = false): string {
  const self = appsOrigin();
  // Path-restricted: even our own apps host only serves the runtime, this frame's code and shared assets,
  // so nothing an app builds can reach any other address there (e.g. to leave data in a request log).
  const code = `${self}/runtime/ ${self}/bundle/`;
  const assets = `${self}/assets/`;
  return [
    `default-src 'none'`,
    `script-src ${code}`,                        // only our runtime and this version's compiled code
    `style-src ${self}/runtime/ 'unsafe-inline'`, // inline styles for components; no outside stylesheets
    `img-src ${assets} data: blob:`,
    `font-src ${assets} data:`,
    `media-src data: blob:`,
    `connect-src 'none'`,                        // no fetch/XHR/WebSocket/beacon: everything goes through the bridge
    `frame-src 'none'`, `child-src 'none'`, `worker-src 'none'`, `object-src 'none'`, `manifest-src 'none'`,
    `form-action 'none'`, `base-uri 'none'`,
    `frame-ancestors ${builderOrigin()}${prospect ? ` ${self}` : ''}`,
    `sandbox ${SANDBOX_FLAGS}`,
  ].join('; ');
}

const PERMISSIONS = 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), bluetooth=(), hid=(), display-capture=(), clipboard-read=(), publickey-credentials-get=(), screen-wake-lock=(), idle-detection=()';

let runtimeJs: string | undefined;
/** The in-frame runtime (bridge client), compiled once from runtime/bridge-client.ts. */
export function runtimeBundle(): string {
  if (!runtimeJs) {
    const out = buildSync({
      entryPoints: [path.join(config.root, 'runtime', 'bridge-client.ts')],
      bundle: true, format: 'iife', target: 'es2020', minify: false, write: false, legalComments: 'none',
    });
    runtimeJs = out.outputFiles[0].text;
  }
  return runtimeJs;
}

const themeOf = (q: unknown): 'light' | 'dark' => (q === 'dark' ? 'dark' : 'light');

const shell = (token: string, theme: 'light' | 'dark', prospect = false, pending = false) => `<!doctype html>
<html lang="en" data-theme="${theme}" data-builder-origin="${prospect ? appsOrigin() : builderOrigin()}"${pending ? ' data-pending-preview="true"' : ''}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>App</title>
</head>
<body>
<div id="root"></div>
<link rel="stylesheet" href="/runtime/kit.css">
<script src="/runtime/bridge.js"></script>
<script src="/runtime/kit.js"></script>
<script src="/bundle/${token}.js"></script>
</body>
</html>`;

export function mountAppsHost(app: Express, db: DB) {
  const sealed = (res: express.Response, prospect = false) => {
    res.setHeader('Content-Security-Policy', frameCsp(prospect));
    res.setHeader('Permissions-Policy', PERMISSIONS);
    res.setHeader('X-DNS-Prefetch-Control', 'off'); // no DNS lookups for links in the page (a lookup can carry data)
    res.setHeader('Cache-Control', 'no-store');
    // A sealed frame has an opaque origin, which is never "same-site", so its own scripts must be loadable
    // cross-origin. Safe: app code is only served for a live, unguessable frame token.
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  };

  const closed = '<!doctype html><html lang="en"><meta charset="utf-8"><title>Link closed</title><p>This prospect link has closed.</p></html>';
  app.get('/p/:token', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Permissions-Policy', PERMISSIONS);
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    // The outer page hosts the private bridge. App code runs ONLY in its opaque-origin child.
    res.setHeader('Content-Security-Policy', `default-src 'none'; script-src ${appsOrigin()}/runtime/prospect-host.js; style-src 'unsafe-inline'; connect-src ${appsOrigin()}/api/prospect/; frame-src ${appsOrigin()}/prospect-frame/; frame-ancestors ${builderOrigin()}; base-uri 'none'; form-action 'none'`);
    const link = prospectByToken(db, req.params.token);
    if (!link) return res.status(410).type('html').send(closed);
    if (!link.preview && req.method === 'GET') db.transaction(() => {
      db.prepare('INSERT INTO prospect_opens (id, link_id, at) VALUES (?, ?, ?)').run(newId('opn'), link.id, now());
      audit(db, { appId: link.app_id, action: 'prospect.open', detail: { linkId: link.id } });
    })();
    res.type('html').send(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>App preview</title>
      <style>html,body{height:100%;margin:0;font:13px/1.5 system-ui,sans-serif;background:#fdfcfc;color:#4f4a45}body{display:flex;flex-direction:column}#prospectStatus{padding:8px 16px;border-bottom:1px solid #ebe8e4}#prospectApp{flex:1;min-height:0}iframe{width:100%;height:100%;border:0;display:block}</style></head>
      <body><div id="prospectStatus">Preview · Frozen copy · Changes cannot be saved</div><main id="prospectApp"></main><script src="/runtime/prospect-host.js"></script></body></html>`);
  });
  app.get('/prospect-frame/:token', (req, res) => {
    sealed(res, true);
    if (!prospectByToken(db, req.params.token)) return res.status(410).type('html').send(closed);
    res.type('html').send(shell(req.params.token, 'light', true));
  });
  app.get('/api/prospect/:token/status', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(prospectByToken(db, req.params.token) ? 204 : 410).end();
  });
  app.post('/api/prospect/:token/bridge', express.json({ limit: '8mb' }), prospectBridge(db));
  let prospectJs: string | undefined;
  app.get('/runtime/prospect-host.js', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    prospectJs ??= buildSync({ entryPoints: [path.join(config.root, 'client/prospect/app.ts')], bundle: true, format: 'iife', target: 'es2020', write: false }).outputFiles[0].text;
    res.type('js').send(prospectJs);
  });

  app.get('/frame/:token', (req, res) => {
    sealed(res);
    const frame = frameByToken(db, req.params.token);
    if (!frame && !jobPreviewByToken(db, req.params.token)) return res.status(404).type('html').send('<!doctype html><p>This app view has expired. Reload the builder.</p>');
    res.type('html').send(shell(req.params.token, themeOf(req.query.theme), false, !frame));
  });

  app.get('/bundle/:file', (req, res) => {
    sealed(res);
    const token = req.params.file.replace(/\.js$/, '');
    const frame = frameByToken(db, token);
    if (!frame) {
      const prospect = prospectByToken(db, token);
      if (prospect) return res.type('js').send(getVersion(db, prospect.version_id)!.bundle);
      const preview = jobPreviewByToken(db, token);
      return preview ? res.type('js').send(preview.pending.bundle) : res.status(404).type('js').send('/* expired */');
    }
    const version = getVersion(db, frame.version_id);
    res.type('js').send(version?.bundle ?? '/* missing */');
  });

  // Shared assets (fonts, icons) for app pages — the only images/fonts a frame may load from this host.
  app.use('/assets', (req, res, next) => {
    sealed(res);
    // Fonts are fetched in CORS mode and a sealed frame's origin is "null"; these are public OFL font files.
    if (req.path.startsWith('/fonts/')) res.setHeader('Access-Control-Allow-Origin', '*');
    next();
  }, express.static(path.join(config.root, 'runtime', 'assets'), { fallthrough: false, index: false }));

  app.get('/runtime/kit.js', (_req, res) => { sealed(res); res.type('js').send(kitRuntime().js); });
  app.get('/runtime/kit.css', (_req, res) => { sealed(res); res.type('css').send(kitRuntime().css); });

  app.get('/runtime/bridge.js', (_req, res) => {
    sealed(res);
    res.type('js').send(runtimeBundle());
  });
}
