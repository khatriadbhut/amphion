// AI usage, read from the spend ledger (ai_calls: numbers and codes only, never content).
// Settings → Usage shows a person their own; admins also see the company total and each person.
// `npm run usage` prints the company view in the terminal.
import type { Express } from 'express';
import type { DB } from '../db/index.js';
import { requirePerson } from '../auth/sessions.js';
import { DEFAULT_SPEND_CAP_USD } from './ledger.js';

/** costUsd = what the ledger charged. worstCaseUsd = the part charged at the FULL reservation because the call failed
 *  without reporting usage (aborted, timed out, network error): the real bill is likely lower; only the provider's
 *  billing console knows it. measuredUsd = costUsd - worstCaseUsd. */
export interface UsageRow { calls: number; failed: number; inputTokens: number; cachedTokens: number; outputTokens: number; costUsd: number; measuredUsd: number; worstCaseUsd: number; medianMs: number | null }
export interface Usage {
  scope: 'mine' | 'company';
  capUsd: number; spentUsd: number; inFlightUsd: number; remainingUsd: number;
  total: UsageRow;
  byModel: (UsageRow & { model: string; provider: string })[];
  byDay: (UsageRow & { day: string })[];      // last 7 days, UTC
  byPerson?: (UsageRow & { person: string })[]; // admins only; calls not made by a job = "Scripts and tests"
  failures: { error: string; calls: number }[];
}

type Call = { model: string; provider: string; status: string; cost_usd: number | null; reserved_usd: number | null; input_tokens: number | null; cached_tokens: number | null; output_tokens: number | null; ms: number | null; error: string | null; created_at: string; person: string | null };

const r4 = (n: number) => Math.round(n * 10_000) / 10_000;
const unknownUsage = (c: Call) => c.status === 'failed' && (c.cost_usd ?? 0) > 0 && (c.input_tokens ?? 0) === 0 && (c.output_tokens ?? 0) === 0;
function roll(calls: Call[]): UsageRow {
  const done = calls.filter((c) => c.status !== 'reserved');
  const ms = done.filter((c) => c.status === 'ok' && c.ms != null).map((c) => c.ms!).sort((a, b) => a - b);
  return {
    calls: calls.length, failed: calls.filter((c) => c.status === 'failed').length,
    inputTokens: done.reduce((s, c) => s + (c.input_tokens ?? 0), 0), cachedTokens: done.reduce((s, c) => s + (c.cached_tokens ?? 0), 0),
    outputTokens: done.reduce((s, c) => s + (c.output_tokens ?? 0), 0),
    costUsd: r4(done.reduce((s, c) => s + (c.cost_usd ?? 0), 0)),
    worstCaseUsd: r4(done.filter(unknownUsage).reduce((s, c) => s + (c.cost_usd ?? 0), 0)),
    measuredUsd: r4(done.filter((c) => !unknownUsage(c)).reduce((s, c) => s + (c.cost_usd ?? 0), 0)),
    medianMs: ms.length ? ms[Math.floor(ms.length / 2)] : null,
  };
}
const group = <K extends string>(calls: Call[], key: (c: Call) => string, name: K) =>
  [...calls.reduce((m, c) => m.set(key(c), [...(m.get(key(c)) ?? []), c]), new Map<string, Call[]>())].map(([k, cs]) => ({ [name]: k, ...roll(cs) }) as UsageRow & Record<K, string>);

export function usage(db: DB, opts: { personId?: string; capUsd?: number } = {}): Usage {
  const calls = db.prepare(`SELECT c.model, c.provider, c.status, c.cost_usd, c.reserved_usd, c.input_tokens, c.cached_tokens, c.output_tokens, c.ms, c.error, c.created_at,
      u.name AS person FROM ai_calls c LEFT JOIN jobs j ON j.id = c.request_id LEFT JOIN users u ON u.id = j.created_by
      ${opts.personId ? 'WHERE j.created_by = ?' : ''} ORDER BY c.rowid`).all(...(opts.personId ? [opts.personId] : [])) as Call[];
  // The cap always counts the whole company's spend, including calls still in flight (their reservation).
  const all = db.prepare("SELECT COALESCE(SUM(CASE WHEN status = 'reserved' THEN 0 ELSE cost_usd END), 0) AS spent, COALESCE(SUM(CASE WHEN status = 'reserved' THEN reserved_usd ELSE 0 END), 0) AS flight FROM ai_calls").get() as { spent: number; flight: number };
  const capUsd = opts.capUsd ?? DEFAULT_SPEND_CAP_USD;
  const since = new Date(Date.now() - 6 * 86_400_000).toISOString().slice(0, 10);
  const failures = [...calls.filter((c) => c.status === 'failed').reduce((m, c) => m.set(c.error ?? 'unknown', (m.get(c.error ?? 'unknown') ?? 0) + 1), new Map<string, number>())]
    .map(([error, n]) => ({ error, calls: n })).sort((a, b) => b.calls - a.calls);
  return {
    scope: opts.personId ? 'mine' : 'company',
    capUsd, spentUsd: Math.round(all.spent * 10_000) / 10_000, inFlightUsd: Math.round(all.flight * 10_000) / 10_000,
    remainingUsd: Math.max(0, Math.round((capUsd - all.spent - all.flight) * 10_000) / 10_000),
    total: roll(calls),
    byModel: group(calls, (c) => `${c.provider}\u0000${c.model}`, 'key').map(({ key, ...r }: any) => ({ provider: key.split('\u0000')[0], model: key.split('\u0000')[1], ...r })).sort((a, b) => b.costUsd - a.costUsd),
    byDay: group(calls.filter((c) => c.created_at.slice(0, 10) >= since), (c) => c.created_at.slice(0, 10), 'day').sort((a, b) => a.day.localeCompare(b.day)),
    ...(opts.personId ? {} : { byPerson: group(calls, (c) => c.person ?? 'Scripts and tests', 'person').sort((a, b) => b.costUsd - a.costUsd) }),
    failures,
  };
}

export function mountUsage(app: Express, db: DB) {
  app.get('/api/usage', requirePerson, (req, res) => {
    const company = req.query.scope === 'company';
    if (company && !req.person!.isAdmin) return res.status(403).json({ error: 'Only an admin can see company usage.' });
    res.json(usage(db, company ? {} : { personId: req.person!.id }));
  });
}
