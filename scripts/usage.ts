// AI usage from the spend ledger: `npm run usage` (company view), or `npm run usage -- --since 2026-12-07T04:00`.
import Database from 'better-sqlite3';
import { usage } from '../server/ai/usage.js';

const arg = (k: string) => (process.argv.includes(`--${k}`) ? process.argv[process.argv.indexOf(`--${k}`) + 1] : undefined);
const db = new Database('data/amphion.db', { readonly: true });
const u = usage(db as any);
const usd = (n: number) => `$${n.toFixed(4)}`;
const tok = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)}K` : String(n));
const secs = (ms: number | null) => (ms == null ? '—' : `${(ms / 1000).toFixed(1)} s`);

console.log(`Charged ${usd(u.spentUsd)} of $${u.capUsd} cap · in flight ${usd(u.inFlightUsd)} · left ${usd(u.remainingUsd)}`);
console.log(`  measured ${usd(u.total.measuredUsd)} · worst case for calls that failed without usage ${usd(u.total.worstCaseUsd)} (real bill likely lower)\n`);
function table(title: string, rows: any[], key: string) {
  console.log(title);
  console.log(`  ${key.padEnd(26)} ${'calls'.padStart(6)} ${'failed'.padStart(6)} ${'in'.padStart(8)} ${'cached'.padStart(8)} ${'out'.padStart(8)} ${'charged'.padStart(10)} ${'worst'.padStart(9)} ${'median'.padStart(8)}`);
  for (const r of rows) {
    console.log(`  ${String(r[key]).slice(0, 26).padEnd(26)} ${String(r.calls).padStart(6)} ${String(r.failed).padStart(6)} ${tok(r.inputTokens).padStart(8)} ${tok(r.cachedTokens).padStart(8)} ${tok(r.outputTokens).padStart(8)} ${usd(r.costUsd).padStart(10)} ${usd(r.worstCaseUsd).padStart(9)} ${secs(r.medianMs).padStart(8)}`);
  }
  console.log('');
}
table('By model', u.byModel, 'model');
table('Last 7 days (UTC)', u.byDay, 'day');
table('By person', u.byPerson ?? [], 'person');
console.log('Failures by code:', u.failures.map((f) => `${f.error} ×${f.calls}`).join(', ') || 'none');
const since = arg('since');
if (since) {
  const rows = db.prepare("SELECT model, COUNT(*) AS calls, SUM(status = 'failed') AS failed, ROUND(SUM(cost_usd), 4) AS cost FROM ai_calls WHERE created_at >= ? GROUP BY model").all(since);
  console.log(`\nSince ${since}:`, rows);
}
db.close();
