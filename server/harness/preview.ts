import crypto from 'node:crypto';
import type { DB } from '../db/index.js';
import { newId, now } from '../db/index.js';
import { appsOrigin } from '../config.js';
import { getPerson, type Person } from '../auth/sessions.js';
import { getApp } from '../apps/store.js';
import { canEdit } from '../apps/access.js';
import { mayRunQuery } from '../company/access.js';
import { runQuery } from '../company/queries.js';
import type { Op } from '../../shared/bridge.js';
import { FrameError } from '../apps/frames.js';
import type { JobRow, Pending } from './jobs.js';

const hash = (token: string) => crypto.createHash('sha256').update(token).digest('base64url');
interface PreviewFrame { id: string; job_id: string; revision_id: string; user_id: string; session_id: string; expires_at: string }
function current(db: DB, f: PreviewFrame) {
  const job = db.prepare('SELECT * FROM jobs WHERE id = ?').get(f.job_id) as JobRow;
  if (!job || job.created_by !== f.user_id || job.state !== 'checking' || !job.pending_revision || f.expires_at <= now()) return undefined;
  const pending = JSON.parse(job.pending_revision) as Pending;
  if (pending.id !== f.revision_id || pending.expiresAt <= Date.now()) return undefined;
  const session = db.prepare('SELECT user_id FROM sessions WHERE id = ? AND expires_at > ?').get(f.session_id, now()) as { user_id: string } | undefined;
  if (!session || session.user_id !== f.user_id) return undefined;
  const person = getPerson(db, f.user_id);
  if (!person || (job.app_id && !canEdit(person, getApp(db, job.app_id)!))) return undefined;
  return { job, pending, person };
}
export function openJobPreview(db: DB, job: JobRow, personId: string, sessionId: string) {
  if (job.created_by !== personId || !job.pending_revision) return undefined;
  const p = JSON.parse(job.pending_revision) as Pending;
  if (job.state !== 'checking' || p.expiresAt <= Date.now()) return undefined;
  const token = crypto.randomBytes(24).toString('base64url'), id = newId('frm');
  db.prepare('INSERT INTO job_frames (id, job_id, revision_id, user_id, session_id, token_hash, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(id, job.id, p.id, personId, sessionId, hash(token), new Date(p.expiresAt).toISOString());
  return { revisionId: p.id, frameId: id, src: `${appsOrigin()}/frame/${token}`, expiresAt: p.expiresAt };
}
export function jobPreviewByToken(db: DB, token: string) {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return undefined;
  const f = db.prepare('SELECT * FROM job_frames WHERE token_hash = ?').get(hash(token)) as PreviewFrame | undefined;
  return f ? current(db, f) : undefined;
}
/** Pending previews can read only generated samples and permitted sample company queries. No writes. */
export function pendingBridge(db: DB, person: Person, sessionId: string, frameId: string, op: Op, args: any, company: DB | undefined): { result: unknown } | undefined {
  const f = db.prepare('SELECT * FROM job_frames WHERE id = ?').get(frameId) as PreviewFrame | undefined;
  if (!f) return undefined;
  if (f.user_id !== person.id || f.session_id !== sessionId) throw new FrameError(403, 'frame_dead');
  const ctx = current(db, f);
  if (!ctx) throw new FrameError(410, 'frame_dead');
  const { job, pending } = ctx;
  if (op === 'me') return { result: { name: person.name, title: person.title } };
  if (op === 'list' && pending.spec.capabilities.collections.includes(args.collection)) {
    const rows = (pending.rows[args.collection] ?? []).map((row, i) => ({ ...row, id: `sample_${i}`, _rev: 1 }));
    const start = args.after ? rows.findIndex(row => row.id === args.after) + 1 : 0;
    if (args.after && !start) throw new FrameError(400, 'bad_request');
    return { result: rows.slice(start, start + (args.limit ?? 2000)) };
  }
  if (op === 'query' && pending.spec.capabilities.queries.includes(args.name)) {
    const owner = job.app_id ? getPerson(db, getApp(db, job.app_id)!.owner_id) : person;
    if (!owner || !mayRunQuery(owner, person, args.name).ok) throw new FrameError(403, 'forbidden');
    if (!company) throw new FrameError(503, 'not_available');
    const out = runQuery(company, args.name, args.params ?? {}, 2000);
    return { result: out };
  }
  throw new FrameError(403, 'forbidden');
}
