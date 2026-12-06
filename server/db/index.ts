import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { builderDbPath, companyDbPath } from '../config.js';

const migrationsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations');

export type DB = Database.Database;

/** Settings that keep SQLite well-behaved: foreign keys, WAL, a busy timeout. */
function tune(db: DB) {
  db.pragma('foreign_keys = ON');
  db.pragma('recursive_triggers = ON'); // makes INSERT OR REPLACE fire the "never delete" guard
  db.pragma('journal_mode = WAL');
  db.pragma('busy_timeout = 5000');
  db.pragma('synchronous = NORMAL');
}

/** Apply numbered SQL migrations (001_*.sql, 002_*.sql…) that haven't run yet, each in its own transaction. */
export function migrate(db: DB): string[] {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)`);
  const done = new Set(db.prepare('SELECT name FROM schema_migrations').pluck().all() as string[]);
  const files = fs.readdirSync(migrationsDir).filter((f) => /^\d{3}_.+\.sql$/.test(f)).sort();
  const applied: string[] = [];
  for (const file of files) {
    if (done.has(file)) continue;
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    db.transaction(() => {
      db.exec(sql);
      db.prepare('INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)').run(file, now());
    })();
    applied.push(file);
  }
  return applied;
}

export function openBuilderDb(file = builderDbPath()): DB {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  tune(db);
  migrate(db);
  return db;
}

/**
 * The company database is opened READ-ONLY for queries.
 * Approved write actions use a separate, narrowly-used writable handle (added with write actions).
 */
export function openCompanyDbReadOnly(file = companyDbPath()): DB {
  const db = new Database(file, { readonly: true, fileMustExist: true });
  db.pragma('query_only = ON');
  return db;
}

/** Short, URL-safe, prefixed IDs: app_k3j9…, ver_…, usr_… */
export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(9).toString('base64url')}`;
}

export function now(): string {
  return new Date().toISOString();
}

export function json<T>(text: string | null | undefined, fallback: T): T {
  if (!text) return fallback;
  try { return JSON.parse(text) as T; } catch { return fallback; }
}
