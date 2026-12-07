/** Canary scan (locked: step 9 "the canary scan"). Every seeded patient carries a unique 10-hex tag that also sits in
 *  its name ("DEMO Jan Leffler-12011F54C9") and member ID ("SYN-12011F54C9"). Patient data may live ONLY in the
 *  company database and travel only through the bridge at run time. This scans everything Amphion stores or logs for
 *  any patient tag, and the AI ledger for any prompt/answer text.
 *    npx tsx scripts/canary-scan.ts [extra files or folders to scan, e.g. server logs, test-results]
 *  Exit 1 on any hit. Prints table/column (or file) and the row id — never the matched value's surroundings. */
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

const company = new Database('data/company.db', { readonly: true });
const tags = new Set((company.prepare('SELECT canary FROM patients').pluck().all() as string[]).map((c) => c.replace(/^CNRY-/, '')));
company.close();
const TAG = /[0-9A-F]{10}/g;
const hitsIn = (text: string) => { const found = new Set<string>(); for (const m of text.matchAll(TAG)) if (tags.has(m[0])) found.add(m[0]); return found.size; };

const builder = new Database('data/amphion.db', { readonly: true });
const hits: string[] = [];
// app_data holds apps' OWN saved records (sample rows from our generator / guarded seeds, or what people typed) —
// never company patients; scanning it too proves no company patient was copied into an app's own data.
for (const { name } of builder.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all() as { name: string }[]) {
  const cols = (builder.prepare(`PRAGMA table_info(${name})`).all() as { name: string; type: string }[]).filter((c) => /TEXT|^$/i.test(c.type));
  if (!cols.length) continue;
  for (const row of builder.prepare(`SELECT rowid AS _r, ${cols.map((c) => `"${c.name}"`).join(', ')} FROM "${name}"`).iterate() as Iterable<Record<string, unknown>>) {
    for (const c of cols) { const v = row[c.name]; if (typeof v === 'string' && v.length >= 10) { const n = hitsIn(v); if (n) hits.push(`${name}.${c.name} rowid ${row._r}: ${n} patient tag(s)`); } }
  }
}
// The AI ledger must hold numbers and codes only: no prompt or answer text (decision F).
const ledgerCols = (builder.prepare('PRAGMA table_info(ai_calls)').all() as { name: string }[]).map((c) => c.name);
for (const banned of ['prompt', 'payload', 'content', 'request_text', 'response', 'answer']) if (ledgerCols.includes(banned)) hits.push(`ai_calls has a "${banned}" column (content must never be logged)`);
const longText = builder.prepare("SELECT COUNT(*) FROM ai_calls WHERE length(COALESCE(error,'')) > 120").pluck().get() as number;
if (longText) hits.push(`ai_calls.error: ${longText} row(s) longer than an error code (possible content)`);
builder.close();

// Extra files/folders: logs, test results, exported sessions.
const walk = (p: string): string[] => fs.statSync(p).isDirectory() ? fs.readdirSync(p).flatMap((f) => walk(path.join(p, f))) : [p];
for (const target of process.argv.slice(2)) {
  if (!fs.existsSync(target)) continue;
  for (const f of walk(target)) {
    if (!/\.(log|txt|md|json|jsonl|html|ts)$/.test(f) || fs.statSync(f).size > 50_000_000) continue;
    const n = hitsIn(fs.readFileSync(f, 'utf8')); if (n) hits.push(`${f}: ${n} patient tag(s)`);
  }
}

console.log(hits.length ? `LEAKS FOUND (${hits.length}):\n- ${hits.join('\n- ')}` : `No patient canary found in the builder database${process.argv.length > 2 ? ` or ${process.argv.slice(2).join(', ')}` : ''}; the AI ledger holds no content. (${tags.size} canaries checked)`);
process.exit(hits.length ? 1 : 0);
