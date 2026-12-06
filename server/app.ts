import express, { type Express, type Request, type Response, type NextFunction } from 'express';
import type { DB } from './db/index.js';
import { config } from './config.js';
import { PEOPLE } from './auth/people.js';
import { endSession, requirePerson, sessionMiddleware, startSession } from './auth/sessions.js';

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

/** The builder: the interface people use, its API, and the bridge endpoint apps reach through it. */
export function createBuilderApp(db: DB): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(onlyHost(`${config.builder.host}:${config.builder.port}`));
  app.use(baseHeaders);
  app.use((_req, res, next) => { res.setHeader('X-Frame-Options', 'DENY'); next(); }); // nobody may frame the builder
  app.use(express.json({ limit: '1mb' }));
  app.use(sessionMiddleware(db));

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

  app.get('/', (_req, res) => res.type('html').send(PLACEHOLDER));
  return app;
}

/** The apps host: serves sealed app pages and nothing else. It has no access to people's sessions. */
export function createAppsApp(_db: DB): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(onlyHost(`${config.apps.host}:${config.apps.port}`));
  app.use(baseHeaders);
  app.get('/health', (_req, res) => res.json({ ok: true }));
  app.use((_req, res) => res.status(404).type('text').send('Not found'));
  return app;
}

const PLACEHOLDER = `<!doctype html><meta charset="utf-8"><title>Amphion</title>
<p style="font:16px system-ui;margin:40px">Amphion is running. The builder interface arrives in step 5.</p>`;
