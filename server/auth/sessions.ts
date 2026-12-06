import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import type { DB } from '../db/index.js';
import { json, now } from '../db/index.js';

export const SESSION_COOKIE = 'amphion_session';
const SESSION_HOURS = 12;

export interface Person {
  id: string;
  name: string;
  email: string;
  title: string;
  groups: string[];
  isAdmin: boolean;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request { person?: Person; sessionId?: string }
  }
}

/** Only a hash of the cookie value is stored, so a copy of the database can't be used to sign in. */
export const hashToken = (token: string) => crypto.createHash('sha256').update(token).digest('base64url');

export function getPerson(db: DB, userId: string): Person | undefined {
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as any;
  if (!row) return undefined;
  return { id: row.id, name: row.name, email: row.email, title: row.title, groups: json(row.groups, []), isAdmin: !!row.is_admin };
}

/** Stand-in sign-in: pick a person. Real deployments put single sign-on here. */
export function startSession(db: DB, res: Response, userId: string): Person | undefined {
  const person = getPerson(db, userId);
  if (!person) return undefined;
  const token = crypto.randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + SESSION_HOURS * 3600_000);
  db.prepare('INSERT INTO sessions (id, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').run(hashToken(token), userId, now(), expires.toISOString());
  // Host-only cookie on the builder host: never sent to the apps host (127.0.0.1).
  res.cookie(SESSION_COOKIE, token, { httpOnly: true, sameSite: 'strict', path: '/', expires });
  return person;
}

export function endSession(db: DB, req: Request, res: Response) {
  const token = readCookie(req, SESSION_COOKIE);
  if (token) {
    const sid = hashToken(token);
    db.prepare('DELETE FROM sessions WHERE id = ?').run(sid);
    db.prepare(`UPDATE frames SET dead_at = ? WHERE session_id = ? AND dead_at IS NULL`).run(now(), sid); // signing out kills open frames
  }
  res.clearCookie(SESSION_COOKIE, { path: '/' });
}

/** Attaches req.person when the session cookie is valid. */
export function sessionMiddleware(db: DB) {
  const find = db.prepare('SELECT user_id, expires_at FROM sessions WHERE id = ?');
  return (req: Request, _res: Response, next: NextFunction) => {
    const token = readCookie(req, SESSION_COOKIE);
    if (token) {
      const sid = hashToken(token);
      const row = find.get(sid) as { user_id: string; expires_at: string } | undefined;
      if (row && row.expires_at > now()) { req.person = getPerson(db, row.user_id); req.sessionId = sid; }
    }
    next();
  };
}

export function requirePerson(req: Request, res: Response, next: NextFunction) {
  if (!req.person) return res.status(401).json({ error: 'Sign in first.' });
  next();
}

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.person?.isAdmin) return res.status(403).json({ error: 'Only an admin can do this.' });
  next();
}

function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k !== name) continue;
    try { return decodeURIComponent(v.join('=')); } catch { return undefined; } // malformed → signed out
  }
  return undefined;
}
