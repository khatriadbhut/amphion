import { fetchSite, sendMessage } from '../connections/service.js';
import { ConnectionError } from '../connections/errors.js';
import type { ProxyDeps } from '../connections/proxy.js';
import { pendingBridge } from '../harness/preview.js';
// Server side of the bridge: POST /api/bridge { frameId, op, args }.
// Identity, app, version and mode come from the frame record (server state), never from the app's message.

import type { Request, Response } from 'express';
import { z } from 'zod';
import type { DB } from '../db/index.js';
import { json, newId, now } from '../db/index.js';
import { OPS, OP_NAMES, type Op, type BridgeErrorCode } from '../../shared/bridge.js';
import { FrameError, frameForCall, type FrameRow } from './frames.js';
import { capabilitiesOf } from './store.js';
import { QueryError, runQuery } from '../company/queries.js';
import { audit } from '../audit.js';
import { mayRunQuery } from '../company/access.js';
import { getPerson, type Person } from '../auth/sessions.js';

const CallBody = z.object({
  frameId: z.string().regex(/^frm_[A-Za-z0-9_-]{6,40}$/),
  op: z.enum(OP_NAMES as [Op, ...Op[]]),
  args: z.unknown(),
}).strict();

class BridgeError extends Error {
  constructor(public code: BridgeErrorCode, message: string, public status = 400) { super(message); }
}

// ---------- rate limits (token buckets): per frame 40/s (bursts of 80), per person 100/s across all frames ----------
const buckets = new Map<string, { tokens: number; at: number }>();
export function take(key: string, rate: number, burst: number): boolean {
  const t = Date.now();
  const b = buckets.get(key) ?? { tokens: burst, at: t };
  b.tokens = Math.min(burst, b.tokens + ((t - b.at) / 1000) * rate);
  b.at = t;
  const ok = b.tokens >= 1;
  if (ok) b.tokens -= 1;
  buckets.set(key, b);
  if (buckets.size > 50_000) buckets.clear(); // bounded memory
  return ok;
}
const MAX_REPLY_BYTES = 5_000_000;

export interface BridgeDeps {
  db: DB;
  proxy?: ProxyDeps;
  /** Read-only company database for this frame mode (drafts may use a separate sample copy). Absent before seeding. */
  company: (mode: 'draft' | 'published') => DB | undefined;
  ownerOf: (appId: string) => string;
}

export function bridgeHandler(deps: BridgeDeps) {
  return async (req: Request, res: Response) => {
    const send = (ok: boolean, payload: { result?: unknown; error?: { code: BridgeErrorCode; message: string } }, status = 200) =>
      res.status(status).json({ ok, ...payload });
    try {
      const body = CallBody.safeParse(req.body);
      if (!body.success) throw new BridgeError('bad_request', 'Malformed bridge call.');
      const { frameId, op } = body.data;
      if (!take(`p:${req.person!.id}`, 100, 200) || !take(`f:${frameId}`, 40, 80)) throw new BridgeError('rate_limited', 'Too many calls; slow down.', 429);

      if (hasDunderKey(body.data.args)) throw new BridgeError('bad_request', 'Field names cannot start with __.');
      const pendingArgs = OPS[op].safeParse(body.data.args ?? {});
      if (!pendingArgs.success) throw new BridgeError('bad_request', `Bad arguments for ${op}.`);
      try {
        const pending = pendingBridge(deps.db, req.person!, req.sessionId!, frameId, op, pendingArgs.data, deps.company('draft'));
        if (pending) { send(true, { result: pending.result }); return; }
      } catch (e) {
        if (e instanceof FrameError) throw new BridgeError(e.message as BridgeErrorCode, e.message, e.status);
        throw e;
      }

      let ctx;
      try {
        ctx = frameForCall(deps.db, req.person!, req.sessionId!, frameId);
      } catch (e) {
        if (e instanceof FrameError) throw new BridgeError(e.message === 'forbidden' ? 'forbidden' : 'frame_dead', e.message === 'forbidden' ? 'You no longer have access to this app.' : 'This app view has closed. Reload to continue.', e.status);
        throw e;
      }

      if (hasDunderKey(body.data.args)) throw new BridgeError('bad_request', 'Field names can’t start with "__".');
      const parsed = OPS[op].safeParse(body.data.args ?? {});
      if (!parsed.success) throw new BridgeError('bad_request', `Bad arguments for ${op}: ${parsed.error.issues[0]?.message ?? 'invalid'}`);
      const result = await dispatch(deps, req.person!, ctx.frame, capabilitiesOf(ctx.version), op, parsed.data as never);
      if (JSON.stringify(result).length > MAX_REPLY_BYTES) throw new BridgeError('bad_request', 'That is too much data for one reply; ask for fewer rows.', 413);
      send(true, { result });
    } catch (e) {
      if (e instanceof BridgeError || e instanceof ConnectionError) return send(false, { error: { code: e.code, message: e.message } }, e.status);
      if (e instanceof QueryError) return send(false, { error: { code: 'bad_request', message: e.message } }, 400);
      console.error('bridge error', e);
      send(false, { error: { code: 'server_error', message: 'Something went wrong on the server.' } }, 500);
    }
  };
}

/** Any key starting with "__" anywhere in the arguments (e.g. __proto__) is refused outright, not silently dropped. */
export function hasDunderKey(v: unknown, depth = 0): boolean {
  if (depth > 8 || v === null || typeof v !== 'object') return false;
  return Object.keys(v).some((k) => k.startsWith('__') || hasDunderKey((v as Record<string, unknown>)[k], depth + 1));
}

type Caps = ReturnType<typeof capabilitiesOf>;

function dispatch(deps: BridgeDeps, person: Person, frame: FrameRow, caps: Caps, op: Op, args: any): unknown {
  const { db } = deps;
  if ((frame.read_only || (frame.mode === 'draft' && db.prepare('SELECT draft_version_id FROM apps WHERE id = ?').pluck().get(frame.app_id) !== frame.version_id)) && ['save', 'remove', 'action', 'files'].includes(op)) throw new BridgeError('forbidden', 'Old versions are read-only. Restore this version to edit it.', 403);
  const sample = frame.mode === 'draft' ? 1 : 0; // drafts work on sample rows, never on real ones
  const needCollection = (c: string) => {
    if (!caps.collections.includes(c)) throw new BridgeError('not_declared', `This app version doesn't use a "${c}" collection.`, 403);
  };
  const rowOut = (r: { id: string; rev: number; row: string; updated_at: string }) => ({ ...json<Record<string, unknown>>(r.row, {}), id: r.id, _rev: r.rev, _updatedAt: r.updated_at });

  switch (op) {
    case 'me':
      return { name: person.name, title: person.title };

    case 'list': {
      needCollection(args.collection);
      const after = args.after
        ? db.prepare('SELECT created_at, id FROM app_data WHERE id = ? AND app_id = ? AND collection = ? AND is_sample = ?').get(args.after, frame.app_id, args.collection, sample) as { created_at: string; id: string } | undefined
        : undefined;
      if (args.after && !after) throw new BridgeError('not_found', 'That page marker is no longer valid.', 404);
      const rows = db.prepare(`SELECT id, rev, row, updated_at FROM app_data WHERE app_id = ? AND collection = ? AND is_sample = ?
                               AND (? IS NULL OR created_at > ? OR (created_at = ? AND id > ?))
                               ORDER BY created_at, id LIMIT ?`)
        .all(frame.app_id, args.collection, sample, after?.created_at ?? null, after?.created_at ?? null, after?.created_at ?? null, after?.id ?? null, args.limit ?? 2000) as any[];
      return rows.map(rowOut);
    }

    case 'save': {
      needCollection(args.collection);
      const text = JSON.stringify(args.row);
      if (text.length > 64_000) throw new BridgeError('bad_request', 'That row is too large (64 KB max).');
      if (!args.id) {
        const count = db.prepare('SELECT COUNT(*) FROM app_data WHERE app_id = ? AND is_sample = ?').pluck().get(frame.app_id, sample) as number;
        if (count >= 50_000) throw new BridgeError('bad_request', 'This app has reached its row limit.');
        const id = newId('row');
        const t = now();
        db.prepare(`INSERT INTO app_data (id, app_id, collection, row, rev, is_sample, created_by, created_at, updated_by, updated_at, provided)
                    VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?)`).run(id, frame.app_id, args.collection, text, sample, person.id, t, person.id, t, sample);
        audit(db, { userId: person.id, appId: frame.app_id, action: 'row.create', detail: { collection: args.collection, sample: !!sample } });
        return rowOut({ id, rev: 1, row: text, updated_at: t });
      }
      if (!args.rev) throw new BridgeError('bad_request', 'Updating a row needs the rev you last saw.');
      const t = now();
      const r = db.prepare(`UPDATE app_data SET row = ?, rev = rev + 1, updated_by = ?, updated_at = ?, provided = is_sample
                            WHERE id = ? AND app_id = ? AND collection = ? AND is_sample = ? AND rev = ?`)
        .run(text, person.id, t, args.id, frame.app_id, args.collection, sample, args.rev);
      if (r.changes === 0) {
        const exists = db.prepare('SELECT rev FROM app_data WHERE id = ? AND app_id = ? AND collection = ? AND is_sample = ?').pluck().get(args.id, frame.app_id, args.collection, sample);
        if (exists === undefined) throw new BridgeError('not_found', 'That row no longer exists.', 404);
        throw new BridgeError('conflict', 'Someone else changed this row. Reload it and try again.', 409);
      }
      audit(db, { userId: person.id, appId: frame.app_id, action: 'row.update', detail: { collection: args.collection, sample: !!sample } });
      return rowOut({ id: args.id, rev: args.rev + 1, row: text, updated_at: t });
    }

    case 'remove': {
      needCollection(args.collection);
      const r = db.prepare('DELETE FROM app_data WHERE id = ? AND app_id = ? AND collection = ? AND is_sample = ? AND rev = ?').run(args.id, frame.app_id, args.collection, sample, args.rev);
      if (r.changes === 0) {
        const exists = db.prepare('SELECT 1 FROM app_data WHERE id = ? AND app_id = ? AND collection = ? AND is_sample = ?').get(args.id, frame.app_id, args.collection, sample);
        if (!exists) throw new BridgeError('not_found', 'That row no longer exists.', 404);
        throw new BridgeError('conflict', 'Someone else changed this row. Reload it and try again.', 409);
      }
      audit(db, { userId: person.id, appId: frame.app_id, action: 'row.remove', detail: { collection: args.collection, sample: !!sample } });
      return { removed: true };
    }

    case 'query': {
      if (!caps.queries.includes(args.name)) throw new BridgeError('not_declared', `This app version doesn't use the "${args.name}" query.`, 403);
      const owner = getPerson(db, deps.ownerOf(frame.app_id));
      const allowed = owner ? mayRunQuery(owner, person, args.name) : { ok: false as const, reason: 'This app has no owner.' };
      if (!allowed.ok) throw new BridgeError('forbidden', allowed.reason, 403);
      const company = deps.company(frame.mode);
      if (!company) throw new BridgeError('not_available', 'The company database isn’t set up. Run `npm run seed`.', 503);
      const out = runQuery(company, args.name, args.params ?? {}, 2000);
      return { rows: out.rows, columns: out.columns, truncated: out.truncated, patientDetails: out.patientDetails };
    }

    case 'fetch':
      return fetchSite(db, person, frame, args.site, args.path, args.params, deps.proxy);
    case 'send':
      return sendMessage(db, person, frame, args.connection, args.payload);
    // These separate building blocks remain disabled.
    case 'action':
    case 'files':
      throw new BridgeError('not_available', `"${op}" isn’t switched on yet.`, 501);
  }
}
