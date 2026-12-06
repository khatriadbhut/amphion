// Immutable versions and draft/live pointers. The lifecycle routes enforce access and publish checks.

import type { DB } from '../db/index.js';
import { json, newId, now } from '../db/index.js';
import { CapabilitiesSchema, type Capabilities } from '../../shared/bridge.js';
import type { AppRow } from './access.js';

export interface VersionRow {
  id: string;
  app_id: string;
  n: number;
  parent_id: string | null;
  based_on_id: string | null;
  kind: string;
  prompt: string | null;
  summary: string;
  spec: string;
  source: string;
  bundle: string;
  data_schema_version: number;
  health: 'unchecked' | 'ok' | 'crashed';
  created_by: string;
  created_at: string;
}

export function getApp(db: DB, appId: string): AppRow | undefined {
  return db.prepare('SELECT * FROM apps WHERE id = ?').get(appId) as AppRow | undefined;
}

export function getVersion(db: DB, versionId: string): VersionRow | undefined {
  return db.prepare('SELECT * FROM versions WHERE id = ?').get(versionId) as VersionRow | undefined;
}

/** The capabilities a version declared. Anything malformed means "nothing". */
export function capabilitiesOf(version: VersionRow): Capabilities {
  const spec = json<{ capabilities?: unknown }>(version.spec, {});
  const parsed = CapabilitiesSchema.safeParse(spec.capabilities ?? {});
  return parsed.success ? parsed.data : CapabilitiesSchema.parse({});
}

export interface NewVersion {
  kind: 'generate' | 'edit' | 'manual' | 'layout' | 'data_migration';
  prompt?: string | null;
  summary: string;
  spec: unknown;
  source: string;
  bundle: string;
  createdBy: string;
  health?: 'unchecked' | 'ok' | 'crashed';
  meta?: unknown;
  basedOnId?: string | null;
}

/** Creates an app with its first version, set as the draft. */
export function createApp(db: DB, opts: { title: string; ownerId: string; access?: { use: string[]; edit: string[] }; first: NewVersion }): { app: AppRow; version: VersionRow } {
  return db.transaction(() => {
    const appId = newId('app');
    const t = now();
    db.prepare(`INSERT INTO apps (id, title, owner_id, created_at, updated_at, access) VALUES (?, ?, ?, ?, ?, ?)`)
      .run(appId, opts.title, opts.ownerId, t, t, JSON.stringify(opts.access ?? { use: [], edit: [] }));
    const version = addVersion(db, appId, opts.first);
    return { app: getApp(db, appId)!, version };
  })();
}

/** Adds the next version (n + 1) on top of the current draft and makes it the draft. */
export function addVersion(db: DB, appId: string, v: NewVersion): VersionRow {
  return db.transaction(() => {
    const app = getApp(db, appId);
    if (!app) throw new Error('No such app');
    const n = ((db.prepare('SELECT MAX(n) FROM versions WHERE app_id = ?').pluck().get(appId) as number | null) ?? 0) + 1;
    const id = newId('ver');
    db.prepare(`INSERT INTO versions (id, app_id, n, parent_id, based_on_id, kind, prompt, summary, spec, source, bundle, data_schema_version, created_by, created_at, health, meta)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, appId, n, app.draft_version_id, v.basedOnId ?? null, v.kind, v.prompt ?? null, v.summary, JSON.stringify(v.spec), v.source, v.bundle, app.data_schema_version, v.createdBy, now(), v.health ?? 'unchecked', JSON.stringify(v.meta ?? {}));
    db.prepare('UPDATE apps SET draft_version_id = ?, revision = revision + 1, updated_at = ? WHERE id = ?').run(id, now(), appId);
    return getVersion(db, id)!;
  })();
}

export function publish(db: DB, appId: string, versionId: string) {
  db.prepare('UPDATE apps SET published_version_id = ?, revision = revision + 1, updated_at = ? WHERE id = ?').run(versionId, now(), appId);
}
