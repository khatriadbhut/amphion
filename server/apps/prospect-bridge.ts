import { z } from 'zod';
import type { Request, Response } from 'express';
import { OPS, OP_NAMES, type Op } from '../../shared/bridge.js';
import type { DB } from '../db/index.js';
import { json } from '../db/index.js';
import { appsOrigin } from '../config.js';
import { capabilitiesOf, getVersion } from './store.js';
import { paramsKey, prospectByToken } from './sharing.js';
import { hasDunderKey, take } from './bridge.js';

const Body = z.object({ frameId: z.literal('prospect').optional(), op: z.enum(OP_NAMES as [Op, ...Op[]]), args: z.unknown() }).strict();

/** No sessions, owner credentials, or live data access here. Authority is ONLY the link's frozen snapshot. */
export function prospectBridge(db: DB) {
  return (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const fail = (status: number, code: string, message: string) => res.status(status).json({ ok: false, error: { code, message } });
    if (req.headers.origin !== appsOrigin()) return fail(403, 'forbidden', 'Cross-site request refused.');
    const link = prospectByToken(db, req.params.token);
    if (!link) return fail(410, 'frame_dead', 'This prospect link has closed.');
    if (!take(`prospect:${link.id}`, 40, 80)) return fail(429, 'rate_limited', 'Too many calls; slow down.');
    const body = Body.safeParse(req.body);
    if (!body.success || hasDunderKey(body.data.args)) return fail(400, 'bad_request', 'Malformed bridge call.');
    const { op } = body.data, args = OPS[op].safeParse(body.data.args ?? {});
    if (!args.success) return fail(400, 'bad_request', `Bad arguments for ${op}.`);
    if (op !== 'me' && op !== 'list' && op !== 'query') return fail(403, 'forbidden', 'Prospect links are read-only. Changes cannot be saved.');
    if (op === 'me') return res.json({ ok: true, result: { name: 'Guest', title: 'Prospect preview' } });
    const version = getVersion(db, link.version_id)!;
    const caps = capabilitiesOf(version);
    const a = args.data as { collection?: string; name?: string; params?: Record<string, unknown>; limit?: number; after?: string };
    const kind = op === 'list' ? 'collection' : 'query', name = op === 'list' ? a.collection! : a.name!;
    if (!(kind === 'collection' ? caps.collections : caps.queries).includes(name)) return fail(403, 'not_declared', 'This app does not use that data source.');
    const snapshot = db.prepare('SELECT payload FROM prospect_snapshots WHERE link_id = ? AND kind = ? AND name = ? AND params = ?')
      .get(link.id, kind, name, kind === 'query' ? paramsKey(a.params) : '{}') as { payload: string } | undefined;
    let result: unknown;
    if (kind === 'collection') {
      const rows = snapshot ? json<{ id: string }[]>(snapshot.payload, []) : [];
      const start = a.after ? rows.findIndex(r => r.id === a.after) + 1 : 0;
      if (a.after && start === 0) return fail(404, 'not_found', 'That page marker is no longer valid.');
      result = rows.slice(start, start + (a.limit ?? 2000));
    } else result = snapshot ? json(snapshot.payload, {}) : { rows: [], columns: [], truncated: false, patientDetails: false };
    if (Buffer.byteLength(JSON.stringify(result)) > 5_000_000) return fail(413, 'bad_request', 'That is too much data for one reply.');
    return res.json({ ok: true, result });
  };
}
