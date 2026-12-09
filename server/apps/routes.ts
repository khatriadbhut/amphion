import { requestSitesAtPublish } from '../connections/service.js';
import type { Express, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import type { DB } from '../db/index.js';
import { json, newId, now } from '../db/index.js';
import { requirePerson } from '../auth/sessions.js';
import { audit } from '../audit.js';
import { AppSpecSchema, crossCheck, type AppSpec } from '../../shared/app-spec.js';
import { accessOf, canEdit, canUse, isUserApp, type AppRow } from './access.js';
import { getApp, getVersion, addVersion, publish, type VersionRow } from './store.js';
import { generateSource } from './generator.js';
import { checkSpecCode } from './checks.js';
import { layoutForPieces } from '../../shared/layout/for-spec.js';
import { validate, type Layout } from '../../shared/layout/index.js';
import { compileApp } from './compile.js';
import { intentOnly } from '../harness/memory.js';
import { QUERIES } from '../company/queries.js';
import { checkSharing, SharingError } from './sharing.js';

class AppError extends Error { constructor(public status: number, message: string) { super(message); } }
const specOf = (v: VersionRow) => json<Partial<AppSpec>>(v.spec, {});

/** Fields removed from a design still exist in the app's data. The newest declaration of each
 * permanent field describes today's shape; real rows are checked too, without exposing values. */
export function dataFit(db: DB, appId: string, version: VersionRow): string | undefined {
  const current = new Map<string, AppSpec['collections'][number]['fields'][number]>();
  const versions = db.prepare('SELECT * FROM versions WHERE app_id = ? ORDER BY n').all(appId) as VersionRow[];
  for (const v of versions) for (const c of specOf(v).collections ?? []) for (const f of c.fields) current.set(`${c.id}.${f.id}`, f);
  const textTypes = new Set(['text', 'longtext', 'person', 'email', 'phone', 'select', 'date', 'datetime']);
  const numberTypes = new Set(['number', 'money', 'percent']);
  const compatible = (a: string, b: string) => a === b || (numberTypes.has(a) && numberTypes.has(b)) || (a === 'text' && textTypes.has(b));
  for (const col of specOf(version).collections ?? []) {
    for (const field of col.fields) {
      const latest = current.get(`${col.id}.${field.id}`);
      if (!latest || !compatible(field.type, latest.type)) return `“${col.label}” needs a compatible “${field.label}” field. Migrate the data before publishing.`;
    }
    const rows = db.prepare('SELECT row FROM app_data WHERE app_id = ? AND collection = ? AND is_sample = 0').iterate(appId, col.id) as Iterable<{ row: string }>;
    for (const r of rows) {
      const row = json<Record<string, unknown>>(r.row, {});
      for (const f of col.fields) {
        const v = row[f.id];
        if (v === undefined || v === null || v === '') {
          if (v === undefined || f.required) return `“${col.label}” has entries missing “${f.label}”. Migrate the data before publishing.`;
          continue;
        }
        const valid = numberTypes.has(f.type) ? typeof v === 'number' && Number.isFinite(v)
          : f.type === 'boolean' ? typeof v === 'boolean'
          : typeof v === 'string' && (f.type !== 'select' || !f.options || f.options.includes(v)) && (!['date', 'datetime'].includes(f.type) || Number.isFinite(Date.parse(v)));
        if (!valid) return `“${col.label}” has entries incompatible with “${f.label}”. Migrate the data before publishing.`;
      }
    }
  }
}

export function mountAppRoutes(app: Express, db: DB) {
  const wrap = (fn: (req: Request, res: Response) => unknown) => (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve().then(() => fn(req, res)).catch(e => {
      if (e instanceof AppError || e instanceof SharingError) return res.status(e.status).json({ error: e.message });
      if (e instanceof z.ZodError) return res.status(400).json({ error: e.issues.map(i => i.message).join('; ') });
      next(e);
    });
  };
  const access = (req: Request, edit = true) => {
    const a = getApp(db, req.params.id);
    if (!a || a.archived) throw new AppError(404, 'No such app.');
    if (!(edit ? canEdit : canUse)(req.person!, a)) throw new AppError(403, edit ? 'Only editors can view or change this draft.' : 'You don’t have access to this app.');
    return a;
  };
  const version = (a: AppRow, id: unknown) => {
    const v = typeof id === 'string' ? getVersion(db, id) : undefined;
    if (!v || v.app_id !== a.id) throw new AppError(404, 'No such version.');
    return v;
  };
  const message = (req: Request, text: string, versionId?: string) => db.prepare("INSERT INTO messages (id, app_id, role, text, version_id, created_by, created_at) VALUES (?, ?, 'amphion', ?, ?, ?, ?)").run(newId('msg'), req.params.id, text, versionId ?? null, req.person!.id, now());
  app.use('/api/apps', (_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
  app.get('/api/apps', requirePerson, wrap((req, res) => {
    const rows = db.prepare('SELECT * FROM apps WHERE archived = 0 ORDER BY updated_at DESC, id').all() as (AppRow & { updated_at: string })[];
    res.json(rows.filter(a => canUse(req.person!, a) && isUserApp(a.title)).map(a => ({ id: a.id, title: a.title, state: a.published_version_id ? 'Live' : 'Draft', updated: a.updated_at, canEdit: canEdit(req.person!, a) })));
  }));
  app.get('/api/apps/:id', requirePerson, wrap((req, res) => {
    const a = access(req, false), edit = canEdit(req.person!, a);
    const v = version(a, edit ? a.draft_version_id : a.published_version_id);
    const s = specOf(v);
    const live = a.published_version_id ? getVersion(db, a.published_version_id) : undefined;
    const recovery = edit && live?.health === 'crashed' ? (db.prepare("SELECT * FROM versions WHERE app_id = ? AND health = 'ok' AND id != ? ORDER BY n DESC").all(a.id, live.id) as VersionRow[]).find(candidate => !dataFit(db, a.id, candidate)) : undefined;
    const memory = edit ? db.prepare('SELECT brief FROM app_memory WHERE app_id = ? AND base_version_id = ?').get(a.id, v.id) as { brief: string } | undefined : undefined;
    res.json({ recovery: recovery ? { id: recovery.id, n: recovery.n } : undefined, id: a.id, title: a.title, draftVersionId: edit ? a.draft_version_id : null, publishedVersionId: a.published_version_id, revision: a.revision, canEdit: edit,
      brief: memory ? JSON.parse(memory.brief) : s.brief ?? { purpose: [], askedFor: [], saidNoTo: [] },
      dataShape: (s.collections ?? []).map(c => ({ ...c, count: db.prepare('SELECT COUNT(*) FROM app_data WHERE app_id = ? AND collection = ? AND is_sample = 0').pluck().get(a.id, c.id) })), queries: s.capabilities?.queries ?? [], pieces: s.pieces?.map(p => ({ id: p.id, title: p.title ?? p.kind })), layout: s.pieces?.length ? layoutForPieces(s.pieces, s.layout) : undefined }); // the computed layout when none is saved, so every app can be arranged
  }));
  app.get('/api/apps/:id/versions', requirePerson, wrap((req, res) => {
    const a = access(req);
    res.json((db.prepare(`SELECT v.*, u.name AS who, b.n AS based_on FROM versions v JOIN users u ON u.id = v.created_by LEFT JOIN versions b ON b.id = v.based_on_id WHERE v.app_id = ? ORDER BY v.n DESC`).all(a.id) as (VersionRow & { who: string; based_on: number | null })[])
      .map(v => ({ id: v.id, n: v.n, summary: v.summary, prompt: v.prompt, who: v.who, when: v.created_at, kind: v.kind, health: v.health, based_on: v.based_on, tags: [a.published_version_id === v.id ? 'Live' : '', a.draft_version_id === v.id ? 'Draft' : ''].filter(Boolean) })));
  }));
  app.get('/api/apps/:id/messages', requirePerson, wrap((req, res) => {
    access(req); res.json(db.prepare('SELECT m.*, v.n AS versionN, u.name AS who FROM messages m LEFT JOIN versions v ON v.id = m.version_id LEFT JOIN users u ON u.id = m.created_by WHERE m.app_id = ? ORDER BY m.rowid').all(req.params.id));
  }));
  app.get('/api/apps/:id/versions/:vid/source', requirePerson, wrap((req, res) => { const a = access(req); res.type('text/plain').send(version(a, req.params.vid).source); }));
  app.get('/api/apps/:id/sources', requirePerson, wrap((req, res) => {
    const a = access(req);
    const v = version(a, typeof req.query.version === 'string' && req.query.version ? req.query.version : a.draft_version_id);
    const s = specOf(v);
    res.json({
      versionId: v.id,
      versionN: v.n,
      isDraft: v.id === a.draft_version_id,
      revision: a.revision,
      logic: (s.logic ?? []).map(l => ({ id: l.id, returns: l.returns, body: l.body })),
      custom: Object.entries(s.custom ?? {}).map(([id, code]) => ({ id, code })),
    });
  }));
  app.put('/api/apps/:id/sources', requirePerson, wrap(async (req, res) => {
    const a = access(req);
    const body = z.object({
      revision: z.number().int(),
      logic: z.record(z.string(), z.string().min(1).max(4000)).optional(),
      custom: z.record(z.string(), z.string().min(1).max(20_000)).optional(),
    }).strict().parse(req.body);
    if (body.revision !== a.revision) throw new AppError(409, 'The draft changed. Reload before saving code edits.');
    const v = version(a, a.draft_version_id);
    const spec = AppSpecSchema.parse(JSON.parse(v.spec));
    const edited: string[] = [];
    if (body.logic) {
      for (const [id, code] of Object.entries(body.logic)) {
        const target = spec.logic.find(l => l.id === id);
        if (!target) throw new AppError(400, `Unknown logic function "${id}".`);
        if (target.body !== code) { target.body = code; edited.push(id); }
      }
    }
    if (body.custom) {
      for (const [id, code] of Object.entries(body.custom)) {
        if (!(id in spec.custom)) throw new AppError(400, `Unknown custom piece "${id}".`);
        if (spec.custom[id] !== code) { spec.custom[id] = code; edited.push(id); }
      }
    }
    if (!edited.length) return res.json({ versionId: v.id, versionN: v.n, unchanged: true });
    const refs = crossCheck(spec);
    if (refs.length) throw new AppError(400, refs[0]);
    const issues = checkSpecCode(spec);
    if (issues.length) throw new AppError(400, issues.map(i => `${i.where}: ${i.message}`).join(' '));
    const source = generateSource(spec);
    let bundle: string;
    try {
      bundle = await compileApp(source);
    } catch (e) {
      throw new AppError(400, (e as Error).message || 'Could not compile the edited code.');
    }
    const summary = edited.length === 1 ? `Edited ${edited[0]} by hand` : `Edited ${edited.length} code blocks by hand`;
    const latest = db.prepare('SELECT id FROM versions WHERE app_id = ? ORDER BY n DESC LIMIT 1').pluck().get(a.id);
    const next = db.transaction(() => {
      if (getApp(db, a.id)!.revision !== a.revision) throw new AppError(409, 'The draft changed. Reload before saving code edits.');
      const saved = addVersion(db, a.id, { kind: 'manual', summary, spec, source, bundle, createdBy: req.person!.id, health: 'ok', basedOnId: latest !== v.id ? v.id : null, meta: { manualEdits: edited } });
      message(req, summary, saved.id);
      audit(db, { appId: a.id, userId: req.person!.id, action: 'app.manual_edit', detail: { versionId: saved.id, edited } });
      return saved;
    })();
    res.json({ versionId: next.id, versionN: next.n });
  }));
  app.get('/api/apps/:id/data', requirePerson, wrap((req, res) => {
    const a = access(req);
    const v = version(a, typeof req.query.version === 'string' && req.query.version ? req.query.version : a.draft_version_id);
    const s = specOf(v);
    const qByName = new Map(QUERIES.map((q) => [q.name, q]));
    const collections = (s.collections ?? []).map((c) => {
      const savedCount = Number(db.prepare('SELECT COUNT(*) FROM app_data WHERE app_id = ? AND collection = ? AND is_sample = 0').pluck().get(a.id, c.id) ?? 0);
      const sampleCount = Number(db.prepare('SELECT COUNT(*) FROM app_data WHERE app_id = ? AND collection = ? AND is_sample = 1').pluck().get(a.id, c.id) ?? 0);
      const rows = (db.prepare('SELECT id, row, updated_at FROM app_data WHERE app_id = ? AND collection = ? AND is_sample = 1 ORDER BY created_at, id LIMIT 50').all(a.id, c.id) as { id: string; row: string; updated_at: string }[])
        .map((r) => ({ id: r.id, updatedAt: r.updated_at, values: json<Record<string, unknown>>(r.row, {}) }));
      return { id: c.id, label: c.label, fields: c.fields, savedCount, sampleCount, sampleRows: rows };
    });
    const queries = (s.capabilities?.queries ?? []).map((name) => {
      const meta = qByName.get(name);
      return {
        name,
        description: meta?.description ?? '',
        patientDetails: !!meta?.patientDetails,
        columns: meta?.columns.map((col) => ({ name: col.name, type: col.type })) ?? [],
      };
    });
    res.json({ versionN: v.n, collections, queries });
  }));
  app.put('/api/apps/:id/data/:collection/:rowId', requirePerson, wrap((req, res) => {
    const a = access(req);
    const v = version(a, typeof req.query.version === 'string' && req.query.version ? req.query.version : a.draft_version_id);
    const s = specOf(v);
    const col = (s.collections ?? []).find(c => c.id === req.params.collection);
    if (!col) throw new AppError(404, 'That collection does not exist in this version.');
    const existing = db.prepare('SELECT id, row, rev FROM app_data WHERE id = ? AND app_id = ? AND collection = ? AND is_sample = 1').get(req.params.rowId, a.id, col.id) as { id: string; row: string; rev: number } | undefined;
    if (!existing) throw new AppError(404, 'That sample row was not found.');
    const body = z.object({ values: z.record(z.string(), z.unknown()) }).strict().parse(req.body);
    const fieldById = new Map(col.fields.map(f => [f.id, f]));
    const next = { ...json<Record<string, unknown>>(existing.row, {}) };
    for (const [k, raw] of Object.entries(body.values)) {
      const f = fieldById.get(k);
      if (!f) throw new AppError(400, `Unknown field "${k}".`);
      if (raw === '' || raw === null || raw === undefined) {
        next[k] = f.type === 'boolean' ? false : null;
      } else if (['number', 'money', 'percent'].includes(f.type)) {
        const n = Number(raw);
        if (!Number.isFinite(n)) throw new AppError(400, `${f.label} must be a number.`);
        next[k] = n;
      } else if (f.type === 'boolean') {
        next[k] = raw === true || raw === 'true' || raw === 'Yes';
      } else {
        next[k] = String(raw).slice(0, 2000);
      }
    }
    const ts = now();
    db.prepare('UPDATE app_data SET row = ?, rev = rev + 1, updated_by = ?, updated_at = ?, provided = 1 WHERE id = ?').run(JSON.stringify(next), req.person!.id, ts, existing.id);
    audit(db, { appId: a.id, userId: req.person!.id, action: 'app.data_edit', detail: { collection: col.id, rowId: existing.id } });
    res.json({ id: existing.id, updatedAt: ts, values: next });
  }));
  app.delete('/api/apps/:id/data/:collection/:rowId', requirePerson, wrap((req, res) => {
    const a = access(req);
    const info = db.prepare('DELETE FROM app_data WHERE id = ? AND app_id = ? AND collection = ? AND is_sample = 1').run(req.params.rowId, a.id, req.params.collection);
    if (!info.changes) throw new AppError(404, 'That sample row was not found.');
    audit(db, { appId: a.id, userId: req.person!.id, action: 'app.data_delete', detail: { collection: req.params.collection, rowId: req.params.rowId } });
    res.json({ ok: true });
  }));
  app.post('/api/apps/:id/restore', requirePerson, wrap((req, res) => {
    const a = access(req), body = z.object({ versionId: z.string() }).strict().parse(req.body), v = version(a, body.versionId);
    const live = a.published_version_id ? version(a, a.published_version_id) : undefined;
    const line = `Restored v${v.n} to your draft. ${live ? `The team still sees v${live.n}.` : 'Nobody else sees it yet.'}`;
    db.transaction(() => {
      db.prepare('UPDATE apps SET draft_version_id = ?, title = ?, revision = revision + 1, updated_at = ? WHERE id = ?').run(v.id, specOf(v).title ?? a.title, now(), a.id);
      db.prepare('DELETE FROM app_memory WHERE app_id = ?').run(a.id);
      message(req, line); audit(db, { appId: a.id, userId: req.person!.id, action: 'app.restore', detail: { versionId: v.id } });
    })();
    res.json({ draftVersionId: v.id, publishedVersionId: a.published_version_id, line });
  }));
  app.post('/api/apps/:id/publish', requirePerson, wrap((req, res) => {
    const a = access(req), body = z.object({ versionId: z.string().optional(), force: z.boolean().optional() }).strict().parse(req.body ?? {}), v = version(a, body.versionId ?? a.draft_version_id);
    if (v.health === 'crashed' && !body.force) return res.status(409).json({ error: `v${v.n} crashed. Publish anyway?`, code: 'crashed', canForce: true });
    const reason = dataFit(db, a.id, v); if (reason) return res.status(409).json({ error: reason, code: 'data_fit' });
    checkSharing(db, a, accessOf(a), [v]); // the not-shareable rule applies to what a publish exposes
    let requestedSites: string[] = [];
    db.transaction(() => {
      requestedSites = requestSitesAtPublish(db, a.id, v);
      publish(db, a.id, v.id);
      audit(db, { userId: req.person!.id, appId: a.id, action: body.force ? 'app.force_publish' : 'app.publish', detail: { versionId: v.id, health: v.health } });
      message(req, `v${v.n} is live. ${a.published_version_id ? 'Everyone with access sees it.' : 'Only you can open it until you share it.'}`);
    })();
    res.json({ requestedSites, publishedVersionId: v.id, line: `v${v.n} is live. ${a.published_version_id ? 'Everyone with access sees it.' : 'Only you can open it until you share it.'}` });
  }));
  app.put('/api/apps/:id/layout', requirePerson, wrap(async (req, res) => {
    const a = access(req);
    const geometry = z.object({ id: z.string(), x: z.number().int().min(0).max(48), y: z.number().int().min(0).max(1000), w: z.number().int().min(1).max(48), h: z.number().int().min(1).max(1000), pinned: z.boolean() }).strict();
    const relRect = z.object({ x: z.number().int().min(0).max(48), y: z.number().int().min(0).max(1000), w: z.number().int().min(1).max(48), h: z.number().int().min(1).max(1000) }).strict();
    const sectionSchema = z.object({
      id: z.string().min(1).max(48),
      title: z.string().max(60).optional(),
      pieceIds: z.array(z.string()).max(24),
      x: z.number().int().min(0).max(48),
      y: z.number().int().min(0).max(1000),
      w: z.number().int().min(1).max(48),
      h: z.number().int().min(1).max(1000),
      collapsed: z.boolean().optional(),
      original: z.object({ w: z.number().int().min(1).max(48), rel: z.record(z.string(), relRect) }).strict().optional(),
    }).strict();
    const body = z.object({
      revision: z.number().int(),
      layout: z.object({
        order: z.array(z.string()).max(24),
        placed: z.record(z.string(), geometry),
        pieces: z.unknown().optional(),
        aiPlaced: z.array(z.string()).optional(),
        spacing: z.enum(['tight', 'normal', 'roomy']).optional(),
        sections: z.array(sectionSchema).max(16).optional(),
        sticky: z.array(z.string()).max(12).optional(),
        fillHeight: z.string().optional(),
      }).strict(),
    }).strict().parse(req.body);
    if (body.revision !== a.revision) throw new AppError(409, 'The draft changed. Reload before arranging it.');
    const v = version(a, a.draft_version_id), spec = AppSpecSchema.parse(JSON.parse(v.spec));
    const base = layoutForPieces(spec.pieces, spec.layout);
    const baseSet = new Set(base.order);
    const sameOrderSet = body.layout.order.length === base.order.length && new Set(body.layout.order).size === base.order.length && body.layout.order.every(id => baseSet.has(id));
    if (!sameOrderSet || Object.keys(body.layout.placed).length !== base.order.length) throw new AppError(400, 'Keep every piece in the layout.');
    const sections = body.layout.sections?.filter(s => s.pieceIds.every(id => baseSet.has(id)));
    const sticky = body.layout.sticky?.filter(id => baseSet.has(id));
    const fillHeight = body.layout.fillHeight && baseSet.has(body.layout.fillHeight) ? body.layout.fillHeight : undefined;
    const layout: Layout = {
      ...base,
      order: body.layout.order,
      placed: body.layout.placed,
      ...(body.layout.spacing ? { spacing: body.layout.spacing } : {}),
      ...(sections?.length ? { sections } : {}),
      ...(sticky?.length ? { sticky } : {}),
      ...(fillHeight ? { fillHeight } : {}),
    };
    const issues = validate(layout); if (issues.length) throw new AppError(400, issues.map(i => i.message).join(' '));
    const sig = (l: Layout) => JSON.stringify({ order: l.order, placed: l.placed, spacing: l.spacing, sections: l.sections, sticky: l.sticky, fillHeight: l.fillHeight });
    if (sig(base) === sig(layout)) return res.json({ versionId: v.id, unchanged: true });
    const changed = Object.keys(layout.placed).filter(id => JSON.stringify(layout.placed[id]) !== JSON.stringify(base.placed[id]));
    for (const id of changed) layout.placed[id].pinned = true;
    spec.layout = { ...layout, aiPlaced: ((spec.layout as Layout & { aiPlaced?: string[] })?.aiPlaced ?? []).filter(id => !changed.includes(id)) };
    const source = generateSource(spec), bundle = await compileApp(source);
    const latest = db.prepare('SELECT id FROM versions WHERE app_id = ? ORDER BY n DESC LIMIT 1').pluck().get(a.id);
    const next = db.transaction(() => {
      if (getApp(db, a.id)!.revision !== a.revision) throw new AppError(409, 'The draft changed. Reload before arranging it.');
      const saved = addVersion(db, a.id, { kind: 'layout', summary: 'Rearranged by hand', spec, source, bundle, createdBy: req.person!.id, health: v.health, basedOnId: latest !== v.id ? v.id : null });
      message(req, 'Rearranged by hand', saved.id); return saved;
    })();
    res.json({ versionId: next.id });
  }));
  app.put('/api/apps/:id/brief', requirePerson, wrap(async (req, res) => {
    const a = access(req), body = z.object({ ...AppSpecSchema.shape.brief.unwrap().shape, revision: z.number().int().optional() }).strict().parse(req.body);
    if (body.revision !== undefined && body.revision !== a.revision) throw new AppError(409, 'The draft changed. Reload before saving your brief.');
    const v = version(a, a.draft_version_id), s = AppSpecSchema.parse(JSON.parse(v.spec));
    const brief = intentOnly(db, { purpose: body.purpose, askedFor: body.askedFor, saidNoTo: body.saidNoTo }, '');
    if (JSON.stringify(brief) !== JSON.stringify({ purpose: body.purpose, askedFor: body.askedFor, saidNoTo: body.saidNoTo })) throw new AppError(400, 'Keep names and patient details out of the app brief.');
    if (JSON.stringify(s.brief) === JSON.stringify(brief)) return res.json({ versionId: v.id, unchanged: true });
    s.brief = brief;
    const source = generateSource(s), bundle = await compileApp(source);
    const latest = db.prepare('SELECT id FROM versions WHERE app_id = ? ORDER BY n DESC LIMIT 1').pluck().get(a.id);
    const saved = db.transaction(() => {
      if (getApp(db, a.id)!.revision !== a.revision) throw new AppError(409, 'The draft changed. Reload before saving your brief.');
      const next = addVersion(db, a.id, { kind: 'edit', summary: 'Updated the app brief', spec: s, source, bundle, createdBy: req.person!.id, health: v.health, basedOnId: v.id !== latest ? v.id : null, meta: { briefOnly: true } });
      db.prepare('DELETE FROM app_memory WHERE app_id = ?').run(a.id);
      message(req, 'Updated the app brief', next.id); return next;
    })();
    res.json({ versionId: saved.id });
  }));
}
