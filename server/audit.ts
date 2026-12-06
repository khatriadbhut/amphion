// Audit log: who did what to which app. Never patient details or row contents.
import type { DB } from './db/index.js';
import { newId, now } from './db/index.js';

export function audit(db: DB, e: { userId?: string; appId?: string; action: string; detail?: Record<string, unknown> }) {
  db.prepare('INSERT INTO audit_log (id, at, user_id, app_id, action, detail) VALUES (?, ?, ?, ?, ?, ?)')
    .run(newId('aud'), now(), e.userId ?? null, e.appId ?? null, e.action, JSON.stringify(e.detail ?? {}));
}
