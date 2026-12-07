import { serverSecret } from '../config.js';
import crypto from 'node:crypto';
import { z } from 'zod';
import type { Express, Request, Response, NextFunction } from 'express';
import type { AppSpec } from '../../shared/app-spec.js';
import type { SharingSource } from '../../shared/sharing.js';
import type { DB } from '../db/index.js';
import { json, newId, now } from '../db/index.js';
import { directoryGroups } from '../auth/people.js';
import { getPerson, requirePerson, hashToken } from '../auth/sessions.js';
import { ruleFor, mayRunQuery } from '../company/access.js';
import { findQuery, runQuery, QueryError } from '../company/queries.js';
import { audit } from '../audit.js';
import { appsOrigin } from '../config.js';
import { accessOf, canEdit, type Access, type AppRow } from './access.js';
import { capabilitiesOf, getApp, getVersion, type VersionRow } from './store.js';

export class SharingError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const patientReason = "Patient details can't be shared outside Harmony.";
export const paramsKey = (params: Record<string, unknown> = {}) => JSON.stringify(Object.fromEntries(Object.entries(params).sort(([a], [b]) => a.localeCompare(b))));
const specOf = (v: VersionRow) => json<Partial<AppSpec>>(v.spec, {});

/** Historical patient labels matter: removed fields remain in saved data. Never export hidden fields. */
export function sourcesFor(db: DB, app: AppRow, version: VersionRow): SharingSource[] {
  const spec = specOf(version), caps = capabilitiesOf(version);
  const history = (db.prepare('SELECT spec FROM versions WHERE app_id = ?').all(app.id) as { spec: string }[])
    .map(v => json<Partial<AppSpec>>(v.spec, {}));
  const patientCollections = new Set(history.flatMap(s => (s.collections ?? []).filter(c => c.fields.some(f => f.patientDetail)).map(c => c.id)));
  const hasPatientDetails = patientCollections.size > 0 || history.some(s => s.capabilities?.queries?.some(q => findQuery(q)?.patientDetails));
  // Free text in a patient app carries the same restriction, even after a later field/type edit.
  if (hasPatientDetails) for (const s of history) for (const col of s.collections ?? []) {
    if (col.fields.some(f => f.type === 'text' || f.type === 'longtext')) patientCollections.add(col.id);
  }
  const out: SharingSource[] = caps.collections.map(name => {
    const col = spec.collections?.find(c => c.id === name);
    const patientDetails = patientCollections.has(name);
    return { id: `collection:${name}`, kind: 'collection', name, label: col?.label ?? name.replaceAll('_', ' '), patientDetails,
      disabledReason: patientDetails ? patientReason : !col ? 'This collection has no declared fields.' : undefined };
  });
  for (const name of caps.queries) {
    const q = findQuery(name), rule = ruleFor(name);
    const variants = new Map<string, Record<string, string | number>>();
    for (const p of spec.pieces ?? []) if ('source' in p && 'query' in p.source && p.source.query === name) {
      variants.set(paramsKey(p.source.params), p.source.params ?? {});
    }
    if (!variants.size) variants.set('{}', {});
    for (const [key, params] of variants) {
      const id = `query:${name}:${crypto.createHash('sha256').update(key).digest('hex').slice(0, 16)}`;
      out.push({ id, kind: 'query', name, params,
        label: name.replaceAll('_', ' ').replace(/^./, c => c.toUpperCase()) + (variants.size > 1 ? ` (${Object.values(params).join(', ')})` : ''),
        description: q?.description, patientDetails: !!q?.patientDetails,
        disabledReason: q?.patientDetails ? patientReason : !q || !rule ? 'This company query is unavailable.'
          : !rule.shareOutsideGroups ? "The admin hasn't allowed this data outside its groups."
          : q.params.some(p => !p.optional && params[p.name] === undefined) ? 'This query needs fixed parameters in the published app.' : undefined });
    }
  }
  return out;
}

export function teamSources(db: DB, app: AppRow, versions?: VersionRow[]): SharingSource[] {
  const active = versions ?? [...new Set([app.draft_version_id, app.published_version_id])].filter(Boolean).map(id => getVersion(db, id!)!);
  return [...new Map(active.flatMap(v => sourcesFor(db, app, v)).map(s => [s.id, s])).values()];
}

export function groupBlockedReason(group: string, sources: SharingSource[]): string | undefined {
  for (const source of sources) {
    if (source.kind !== 'query') continue;
    const rule = ruleFor(source.name);
    if (rule && !rule.shareOutsideGroups && rule.groups !== 'everyone' && !rule.groups.includes(group)) {
      return `${source.label} can't be shared outside the groups the admin allows.`;
    }
  }
}

/** Edit includes Use, so both lists must satisfy restricted-query rules. */
export function checkSharing(db: DB, app: AppRow, access: Access, versions?: VersionRow[]) {
  const sources = teamSources(db, app, versions);
  for (const group of new Set([...access.use, ...access.edit])) {
    const reason = groupBlockedReason(group, sources);
    if (reason) throw new SharingError(403, reason);
  }
}

export interface ProspectRow {
  id: string; app_id: string; version_id: string; prospect_name: string; token: string;
  created_by: string; created_at: string; expires_at: string; revoked_at: string | null; preview: number;
}

export function prospectToken(linkId: string): string {
  return crypto.createHmac('sha256', serverSecret()).update(`prospect:${linkId}`).digest('base64url');
}
export function prospectByToken(db: DB, token: string): ProspectRow | undefined {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return;
  const row = db.prepare('SELECT p.* FROM prospect_links p JOIN apps a ON a.id = p.app_id WHERE p.token_hash = ? AND a.archived = 0').get(hashToken(token)) as ProspectRow | undefined;
  return row && !row.revoked_at && row.expires_at > now() ? row : undefined;
}

type Company = () => DB | undefined;
const SourcesBody = z.object({ sources: z.array(z.string().max(150)).max(100).default([]), versionId: z.string().min(1).max(64).optional() }).strict();
const CreateBody = SourcesBody.extend({ name: z.string().trim().min(1).max(120), expiresAt: z.iso.datetime().optional() }).strict();

function snapshotLink(db: DB, company: Company, app: AppRow, personId: string, body: z.infer<typeof CreateBody>, preview = false) {
  const version = app.published_version_id ? getVersion(db, app.published_version_id) : undefined;
  if (!version) throw new SharingError(409, 'Publish a version before making a prospect link.');
  if (body.versionId && body.versionId !== version.id) throw new SharingError(409, 'The published version changed. Reopen Prospect link to review it before sharing.');
  const sources = sourcesFor(db, app, version), selected = [...new Set(body.sources)];
  const owner = getPerson(db, app.owner_id), viewer = getPerson(db, personId)!;
  const expiresAt = preview ? new Date(Date.now() + 15 * 60_000).toISOString() : new Date(body.expiresAt ?? Date.now() + 30 * 86400_000).toISOString();
  if (Date.parse(expiresAt) <= Date.now()) throw new SharingError(400, 'Choose an expiry in the future.');
  if (!preview && db.prepare('SELECT id FROM prospect_links WHERE app_id = ? AND lower(prospect_name) = lower(?) AND preview = 0 AND revoked_at IS NULL AND expires_at > ?').get(app.id, body.name, now())) {
    throw new SharingError(409, 'This prospect already has an active link. Revoke it before making another.');
  }
  const chosen = selected.map(id => {
    const source = sources.find(s => s.id === id);
    if (!source) throw new SharingError(400, 'Choose a data source from the published app.');
    if (source.disabledReason) throw new SharingError(403, source.disabledReason);
    if (source.kind === 'query') {
      const allowed = owner ? mayRunQuery(owner, viewer, source.name) : { ok: false as const, reason: 'This app has no owner.' };
      if (!allowed.ok) throw new SharingError(403, allowed.reason);
    }
    return source;
  });
  return db.transaction(() => {
    db.prepare('DELETE FROM prospect_links WHERE preview = 1 AND expires_at <= ?').run(now());
    // the token is DERIVED (HMAC of the id under the server key): the rep can copy the link again later, yet the
    // database holds only its hash — a copy of the database can't open any prospect link (review finding)
    const id = newId('prl'), token = prospectToken(id);
    db.prepare(`INSERT INTO prospect_links (id, app_id, version_id, prospect_name, token_hash, token, created_by, created_at, expires_at, preview)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, app.id, version.id, body.name, hashToken(token), `derived:${id}`, personId, now(), expiresAt, preview ? 1 : 0);
    let bytes = 0;
    for (const source of chosen) {
      let payload: unknown;
      if (source.kind === 'collection') {
        const col = specOf(version).collections!.find(c => c.id === source.name)!;
        const rows = db.prepare('SELECT id, rev, row, updated_at FROM app_data WHERE app_id = ? AND collection = ? AND is_sample = 0 ORDER BY created_at, id LIMIT 50001').all(app.id, source.name) as { id: string; rev: number; row: string; updated_at: string }[];
        if (rows.length > 50_000) throw new SharingError(413, 'This source has too many rows for a prospect link.');
        payload = rows.map(r => {
          const values = json<Record<string, unknown>>(r.row, {});
          return { ...Object.fromEntries(col.fields.filter(f => Object.hasOwn(values, f.id)).map(f => [f.id, values[f.id]])), id: r.id, _rev: r.rev, _updatedAt: r.updated_at };
        });
      } else {
        const companyDb = company();
        if (!companyDb) throw new SharingError(503, 'The company database is unavailable.');
        payload = runQuery(companyDb, source.name, source.params ?? {}, 50_000);
        if ((payload as { truncated: boolean }).truncated) throw new SharingError(413, 'This source has too many rows for a prospect link.');
      }
      const text = JSON.stringify(payload); bytes += Buffer.byteLength(text);
      if (bytes > 20_000_000) throw new SharingError(413, 'The selected data is too large for a prospect link.');
      db.prepare('INSERT INTO prospect_snapshots (link_id, source_id, kind, name, params, payload) VALUES (?, ?, ?, ?, ?, ?)')
        .run(id, source.id, source.kind, source.name, paramsKey(source.params), text);
    }
    audit(db, { userId: personId, appId: app.id, action: preview ? 'prospect.preview' : 'prospect.create', detail: { linkId: id, versionId: version.id, sources: selected, expiresAt } });
    return { id, url: `${appsOrigin()}/p/${token}`, versionN: version.n, expiresAt };
  })();
}

export function mountSharingRoutes(app: Express, db: DB, company: Company) {
  const wrap = (fn: (req: Request, res: Response) => unknown) => (req: Request, res: Response, next: NextFunction) => {
    try { fn(req, res); } catch (e) {
      if (e instanceof SharingError) return res.status(e.status).json({ error: e.message });
      if (e instanceof QueryError) return res.status(400).json({ error: e.message });
      if (e instanceof z.ZodError) return res.status(400).json({ error: e.issues.map(i => i.message).join('; ') });
      next(e);
    }
  };
  const editable = (req: Request) => {
    const app = getApp(db, req.params.id);
    if (!app || app.archived) throw new SharingError(404, 'No such app.');
    if (!canEdit(req.person!, app)) throw new SharingError(403, 'Only editors can share this app.');
    return app;
  };
  app.get('/api/apps/:id/access', requirePerson, wrap((req, res) => {
    const a = editable(req), sources = teamSources(db, a);
    const live = a.published_version_id ? getVersion(db, a.published_version_id) : undefined;
    res.json({ owner: getPerson(db, a.owner_id)?.name ?? 'The creator', access: accessOf(a),
      groups: directoryGroups(db).map(g => ({ ...g, blockedReason: groupBlockedReason(g.id, sources) })),
      teamSources: sources, sources: live ? sourcesFor(db, a, live) : [], publishedVersion: live ? { id: live.id, n: live.n } : null });
  }));
  app.put('/api/apps/:id/access', requirePerson, wrap((req, res) => {
    const a = editable(req), body = z.object({ use: z.array(z.string()).max(100), edit: z.array(z.string()).max(100) }).strict().parse(req.body);
    const groups = new Set(directoryGroups(db).map(g => g.id));
    if ([...body.use, ...body.edit].some(g => !groups.has(g))) throw new SharingError(400, 'Choose groups from the company directory.');
    const access = { use: [...new Set(body.use)].filter(g => !body.edit.includes(g)), edit: [...new Set(body.edit)] };
    checkSharing(db, a, access);
    db.transaction(() => {
      db.prepare('UPDATE apps SET access = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(access), now(), a.id);
      audit(db, { userId: req.person!.id, appId: a.id, action: 'app.share', detail: { before: accessOf(a), after: access } });
    })();
    res.json(access);
  }));
  app.post('/api/apps/:id/prospect-links/preview', requirePerson, wrap((req, res) => {
    const a = editable(req), body = SourcesBody.parse(req.body ?? {});
    res.status(201).json(snapshotLink(db, company, a, req.person!.id, { ...body, name: 'Preview' }, true));
  }));
  app.post('/api/apps/:id/prospect-links', requirePerson, wrap((req, res) => {
    const a = editable(req), body = CreateBody.parse(req.body);
    res.status(201).json(snapshotLink(db, company, a, req.person!.id, body));
  }));
  app.get('/api/apps/:id/prospect-links', requirePerson, wrap((req, res) => {
    const a = editable(req);
    const rows = db.prepare(`SELECT p.*, v.n AS version_n, (SELECT COUNT(*) FROM prospect_opens o WHERE o.link_id = p.id) AS opens,
      (SELECT MAX(at) FROM prospect_opens o WHERE o.link_id = p.id) AS last_opened_at FROM prospect_links p JOIN versions v ON v.id = p.version_id
      WHERE p.app_id = ? AND p.preview = 0 ORDER BY p.created_at DESC, p.id`).all(a.id) as (ProspectRow & { version_n: number; opens: number; last_opened_at: string | null })[];
    res.json(rows.map(p => ({ id: p.id, name: p.prospect_name, url: `${appsOrigin()}/p/${prospectToken(p.id)}`, versionN: p.version_n, createdAt: p.created_at,
      expiresAt: p.expires_at, revokedAt: p.revoked_at, opens: p.opens, lastOpenedAt: p.last_opened_at,
      sources: db.prepare('SELECT source_id FROM prospect_snapshots WHERE link_id = ? ORDER BY source_id').pluck().all(p.id) })));
  }));
  app.delete('/api/apps/:id/prospect-links/:linkId', requirePerson, wrap((req, res) => {
    const a = editable(req);
    const link = db.prepare('SELECT * FROM prospect_links WHERE id = ? AND app_id = ?').get(req.params.linkId, a.id) as ProspectRow | undefined;
    if (!link) throw new SharingError(404, 'No such prospect link.');
    db.transaction(() => {
      const result = db.prepare('UPDATE prospect_links SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL').run(now(), link.id);
      if (result.changes) audit(db, { userId: req.person!.id, appId: a.id, action: 'prospect.revoke', detail: { linkId: link.id } });
    })();
    res.json({ ok: true });
  }));
}
