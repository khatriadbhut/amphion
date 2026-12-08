import type { Express, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import type { DB } from '../db/index.js';
import { requirePerson, requireAdmin } from '../auth/sessions.js';
import { canEdit, canUse, isUserApp, type AppRow } from '../apps/access.js';
import { FrameError } from '../apps/frames.js';
import { audit } from '../audit.js';
import { SiteDomain } from '../../shared/connections.js';
import { ConnectionError } from './errors.js';
import { decideSend, reviewSend } from './service.js';

const name = z.string().regex(/^[a-z][a-z0-9_]{0,47}$/);
export function mountConnections(app: Express, db: DB) {
  app.use('/api/connections', requirePerson, (_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
  const wrap = (fn: (req: Request, res: Response) => unknown) => (req: Request, res: Response, next: NextFunction) => {
    try { fn(req, res); }
    catch (e) {
      if (e instanceof ConnectionError) return res.status(e.status).json({ error: { code: e.code, message: e.message } });
      if (e instanceof FrameError) return res.status(e.status).json({ error: { code: 'frame_dead', message: 'This app view has closed.' } });
      if (e instanceof z.ZodError) return res.status(400).json({ error: { code: 'bad_request', message: 'Check the connection settings.' } });
      next(e);
    }
  };
  app.get('/api/connections/status', wrap((req, res) => {
    const pendingSites = req.person!.isAdmin ? db.prepare(`SELECT COUNT(DISTINCT r.domain) FROM site_requests r
      JOIN apps a ON a.id = r.app_id LEFT JOIN connection_sites s ON s.domain = r.domain
      WHERE a.archived = 0 AND COALESCE(s.approved,0) = 0`).pluck().get() : 0;
    res.json({ pendingSites });
  }));
  app.get('/api/connections', wrap((req, res) => {
    const allApps = (db.prepare('SELECT * FROM apps WHERE archived = 0 ORDER BY title').all() as AppRow[]).filter(a => canUse(req.person!, a));
    const ids = new Map(allApps.map(a => [a.id, a]));
    const apps = allApps.filter(a => isUserApp(a.title));
    const requests = (db.prepare(`SELECT r.app_id AS appId, a.title AS appTitle, r.domain FROM site_requests r JOIN apps a ON a.id = r.app_id
      LEFT JOIN connection_sites s ON s.domain = r.domain WHERE COALESCE(s.approved,0) = 0 ORDER BY r.requested_at DESC`).all() as { appId: string }[]).filter(r => ids.has(r.appId));
    const messages = (db.prepare('SELECT id, app_id AS appId, destination, payload, is_sample AS sample, sent_at AS sentAt FROM sent_messages ORDER BY sent_at DESC LIMIT 500').all() as { appId: string; sample: number; payload: string }[])
      .filter(m => ids.has(m.appId) && (!m.sample || canEdit(req.person!, ids.get(m.appId)!))).slice(0, 100).map(m => ({ ...m, payload: JSON.parse(m.payload) }));
    res.json({ isAdmin: req.person!.isAdmin,
      sites: db.prepare("SELECT domain, mode, approved, secret != '' AS secretSet FROM connection_sites ORDER BY domain").all(),
      connections: db.prepare('SELECT id, destination, approved FROM send_connections ORDER BY destination').all(),
      sendsEnabled: !!db.prepare('SELECT sends_enabled FROM connection_controls WHERE id = 1').pluck().get(),
      apps: apps.map(a => ({ id: a.id, title: a.title, perHour: db.prepare('SELECT per_hour FROM app_send_quotas WHERE app_id = ?').pluck().get(a.id) ?? 30 })),
      requests, messages });
  }));
  app.put('/api/connections/sites', requireAdmin, wrap((req, res) => {
    const body = z.object({ domain: SiteDomain, mode: z.enum(['read', 'read_send']), approved: z.boolean(), secret: z.string().max(4000).regex(/^[^\r\n]*$/).optional() }).strict().parse(req.body);
    // Omitting secret preserves it; an explicit empty string removes it. Never return it.
    db.prepare(`INSERT INTO connection_sites(domain,mode,approved,secret) VALUES (?,?,?,?) ON CONFLICT(domain) DO UPDATE SET mode=excluded.mode,approved=excluded.approved,secret=COALESCE(?,connection_sites.secret)`)
      .run(body.domain, body.mode, +body.approved, body.secret ?? '', body.secret ?? null);
    audit(db, { userId: req.person!.id, action: 'connection.site', detail: { domain: body.domain, mode: body.mode, approved: body.approved } });
    res.json({ ok: true });
  }));
  app.put('/api/connections/destinations', requireAdmin, wrap((req, res) => {
    const body = z.object({ id: name, destination: z.string().trim().min(1).max(160), approved: z.boolean() }).strict().parse(req.body);
    db.prepare(`INSERT INTO send_connections(id,destination,approved) VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET destination=excluded.destination, approved=excluded.approved, revision=send_connections.revision+1`)
      .run(body.id, body.destination, +body.approved);
    audit(db, { userId: req.person!.id, action: 'connection.destination', detail: { connection: body.id, approved: body.approved } });
    res.json({ ok: true });
  }));
  app.put('/api/connections/controls', requireAdmin, wrap((req, res) => {
    const body = z.object({ sendsEnabled: z.boolean() }).strict().parse(req.body);
    db.prepare('UPDATE connection_controls SET sends_enabled = ? WHERE id = 1').run(+body.sendsEnabled);
    audit(db, { userId: req.person!.id, action: 'connection.controls', detail: body });
    res.json({ ok: true });
  }));
  app.put('/api/connections/quotas', requireAdmin, wrap((req, res) => {
    const body = z.object({ appId: z.string(), perHour: z.number().int().min(0).max(10000) }).strict().parse(req.body);
    if (!db.prepare('SELECT 1 FROM apps WHERE id = ?').get(body.appId)) throw new ConnectionError('not_found', 'No such app.', 404);
    db.prepare('INSERT INTO app_send_quotas(app_id,per_hour) VALUES (?,?) ON CONFLICT(app_id) DO UPDATE SET per_hour=excluded.per_hour').run(body.appId, body.perHour);
    audit(db, { userId: req.person!.id, appId: body.appId, action: 'connection.quota', detail: { perHour: body.perHour } });
    res.json({ ok: true });
  }));
  app.get('/api/connections/confirmations/:id', wrap((req, res) => {
    const frameId = z.string().parse(req.query.frameId);
    const { hold, connection } = reviewSend(db, req.person!, req.sessionId!, frameId, req.params.id);
    res.json({ id: hold.id, destination: connection.destination, payload: JSON.parse(hold.payload), expiresAt: hold.expires_at });
  }));
  app.post('/api/connections/confirmations/:id', wrap((req, res) => {
    const body = z.object({ frameId: z.string(), confirm: z.boolean() }).strict().parse(req.body);
    res.json(decideSend(db, req.person!, req.sessionId!, body.frameId, req.params.id, body.confirm));
  }));
}
