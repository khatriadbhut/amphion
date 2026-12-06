// Opening an app in a sealed frame.
// The builder asks for a frame; the server checks access, records who/what/which version, and returns:
//   • frameId — kept by the builder page; it names the frame in every bridge call (the app never sees it)
//   • src     — the frame's address on the apps host, carrying an unguessable token (only its hash is stored)

import crypto from 'node:crypto';
import type { DB } from '../db/index.js';
import { newId, now } from '../db/index.js';
import type { Person } from '../auth/sessions.js';
import { appsOrigin } from '../config.js';
import { canEdit, canUse, type AppRow } from './access.js';
import { getApp, getVersion, type VersionRow } from './store.js';

const FRAME_HOURS = 4;

export interface FrameRow {
  id: string;
  app_id: string;
  version_id: string;
  user_id: string;
  session_id: string;
  mode: 'draft' | 'published';
  read_only: number;
  token_hash: string;
  created_at: string;
  expires_at: string;
  dead_at: string | null;
}

const hash = (token: string) => crypto.createHash('sha256').update(token).digest('base64url');

export class FrameError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/**
 * mode 'draft'     → the editor's working version (or a chosen older version), uses sample data; needs Edit.
 * mode 'published' → what users see; needs Use.
 */
export function openFrame(db: DB, person: Person, sessionId: string, appId: string, opts: { mode: 'draft' | 'published'; versionId?: string; readOnly?: boolean }) {
  const app = getApp(db, appId);
  if (!app) throw new FrameError(404, 'No such app.');
  let version: VersionRow | undefined;
  if (opts.mode === 'published') {
    if (!canUse(person, app)) throw new FrameError(403, 'You don’t have access to this app.');
    if (!app.published_version_id) throw new FrameError(404, 'This app hasn’t been published yet.');
    version = getVersion(db, app.published_version_id);
  } else {
    if (!canEdit(person, app)) throw new FrameError(403, 'Only people who can edit this app can open its draft.');
    version = getVersion(db, opts.versionId ?? app.draft_version_id ?? '');
  }
  if (!version || version.app_id !== app.id) throw new FrameError(404, 'No such version.');

  const token = crypto.randomBytes(24).toString('base64url');
  const id = newId('frm');
  db.prepare(`INSERT INTO frames (id, app_id, version_id, user_id, session_id, mode, token_hash, created_at, expires_at, read_only)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(id, app.id, version.id, person.id, sessionId, opts.mode, hash(token), now(), new Date(Date.now() + FRAME_HOURS * 3600_000).toISOString(), opts.readOnly || (opts.mode === 'draft' && version.id !== app.draft_version_id) ? 1 : 0);
  return { frameId: id, src: `${appsOrigin()}/frame/${token}`, versionId: version.id, versionN: version.n };
}

/** The frame a token in a frame address belongs to (for serving the page and its code). */
export function frameByToken(db: DB, token: string): FrameRow | undefined {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return undefined;
  const f = db.prepare('SELECT * FROM frames WHERE token_hash = ?').get(hash(token)) as FrameRow | undefined;
  return f && isLive(f) ? f : undefined;
}

export function isLive(f: FrameRow): boolean {
  return !f.dead_at && f.expires_at > now();
}

/**
 * The frame named in a bridge call — only if it belongs to THIS person in THIS sign-in session,
 * is still live, and the person still has access (access is rechecked on every call).
 */
export function frameForCall(db: DB, person: Person, sessionId: string, frameId: string): { frame: FrameRow; app: AppRow; version: VersionRow } {
  const frame = db.prepare('SELECT * FROM frames WHERE id = ?').get(frameId) as FrameRow | undefined;
  if (!frame || frame.user_id !== person.id || frame.session_id !== sessionId) throw new FrameError(403, 'frame_dead');
  if (!isLive(frame)) throw new FrameError(410, 'frame_dead');
  const app = getApp(db, frame.app_id)!;
  const allowed = frame.mode === 'published' ? canUse(person, app) && app.published_version_id === frame.version_id : canEdit(person, app);
  if (!allowed) throw new FrameError(403, 'forbidden');
  return { frame, app, version: getVersion(db, frame.version_id)! };
}

export function killFrame(db: DB, person: Person, frameId: string) {
  db.prepare('UPDATE frames SET dead_at = ? WHERE id = ? AND user_id = ? AND dead_at IS NULL').run(now(), frameId, person.id);
}
