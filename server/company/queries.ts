// Named, read-only queries over the company database.
// Apps never send SQL: they ask for a query by name (with typed parameters), and the server runs it.
// "Today" is the sample data's own clock (meta.clock), so the data looks the same whenever it is run.

import type { DB } from '../db/index.js';

export interface QueryParam { name: string; type: 'string' | 'number'; description: string; optional?: boolean }
export interface NamedQuery {
  name: string;
  description: string;
  /** true if rows contain patient details (names, DOB, member IDs). Such apps get patient-detail labels. */
  patientDetails: boolean;
  params: QueryParam[];
  columns: string[];
  sql: string;
}

const CLOCK = `(SELECT value FROM meta WHERE key = 'clock')`;
const TODAY = `substr(${CLOCK}, 1, 10)`;

export const QUERIES: NamedQuery[] = [
  {
    name: 'flagged_referrals_today',
    description: 'Referrals flagged for human review today (open exceptions), oldest first, with reason and customer.',
    patientDetails: true,
    params: [{ name: 'customer_id', type: 'string', description: 'Only this customer', optional: true }],
    columns: ['exception_id', 'referral_id', 'opened_at', 'reason', 'severity', 'owner', 'customer', 'patient_name', 'payer', 'items', 'received_at'],
    sql: `
      SELECT e.id AS exception_id, r.id AS referral_id, e.opened_at, e.reason, e.severity, e.owner,
             c.name AS customer, p.name AS patient_name, py.name AS payer, r.items, r.received_at
      FROM exceptions e
      JOIN referrals r ON r.id = e.referral_id
      JOIN customers c ON c.id = e.customer_id
      JOIN patients p ON p.id = r.patient_id
      JOIN payers py ON py.id = r.payer_id
      WHERE e.status = 'open' AND substr(e.opened_at, 1, 10) = ${TODAY}
        AND (@customer_id IS NULL OR e.customer_id = @customer_id)
      ORDER BY e.opened_at ASC`,
  },
  {
    name: 'pa_board',
    description: 'Every prior authorization that is in progress or approved: payer, item, dates, days pending, units and expiry.',
    patientDetails: true,
    params: [{ name: 'customer_id', type: 'string', description: 'Only this customer', optional: true }],
    columns: ['pa_id', 'customer', 'patient_name', 'payer', 'item_code', 'status', 'submitted_at', 'days_pending', 'auth_number', 'valid_to', 'units_approved', 'units_used'],
    sql: `
      SELECT a.id AS pa_id, c.name AS customer, p.name AS patient_name, py.name AS payer, a.item_code, a.status,
             a.submitted_at,
             CASE WHEN a.decision_at IS NULL AND a.submitted_at IS NOT NULL
                  THEN CAST(julianday(${CLOCK}) - julianday(a.submitted_at) AS INTEGER) END AS days_pending,
             a.auth_number, a.valid_to, a.units_approved, a.units_used
      FROM prior_auths a
      JOIN referrals r ON r.id = a.referral_id
      JOIN customers c ON c.id = a.customer_id
      JOIN patients p ON p.id = r.patient_id
      JOIN payers py ON py.id = a.payer_id
      WHERE (a.status IN ('draft','submitted','pending','more_info') OR (a.status IN ('approved','partially_approved') AND a.valid_to >= ${TODAY}))
        AND (@customer_id IS NULL OR a.customer_id = @customer_id)
      ORDER BY a.status IN ('approved','partially_approved'), a.submitted_at`,
  },
  {
    name: 'pa_expiring_soon',
    description: 'Approved prior authorizations that expire within N days (default 30), soonest first.',
    patientDetails: true,
    params: [{ name: 'days', type: 'number', description: 'Window in days (default 30)', optional: true }],
    columns: ['pa_id', 'customer', 'patient_name', 'payer', 'item_code', 'auth_number', 'valid_to', 'days_left', 'units_approved', 'units_used'],
    sql: `
      SELECT a.id AS pa_id, c.name AS customer, p.name AS patient_name, py.name AS payer, a.item_code, a.auth_number,
             a.valid_to, CAST(julianday(a.valid_to) - julianday(${TODAY}) AS INTEGER) AS days_left,
             a.units_approved, a.units_used
      FROM prior_auths a
      JOIN referrals r ON r.id = a.referral_id
      JOIN customers c ON c.id = a.customer_id
      JOIN patients p ON p.id = r.patient_id
      JOIN payers py ON py.id = a.payer_id
      WHERE a.status IN ('approved','partially_approved')
        AND a.valid_to BETWEEN ${TODAY} AND date(${TODAY}, '+' || COALESCE(@days, 30) || ' days')
      ORDER BY a.valid_to`,
  },
  {
    name: 'customer_health',
    description: 'One row per customer for the last 7 days vs the 7 before: orders, % processed with zero human actions, open review backlog, renewal date.',
    patientDetails: false,
    params: [],
    columns: ['customer_id', 'customer', 'vertical', 'lifecycle', 'owner', 'orders_7d', 'orders_prev_7d', 'autonomy_7d', 'autonomy_prev_7d', 'open_backlog', 'renewal_date', 'days_to_renewal'],
    sql: `
      SELECT c.id AS customer_id, c.name AS customer, c.vertical, c.lifecycle, c.owner,
        (SELECT COUNT(*) FROM orders o WHERE o.customer_id = c.id AND o.created_at >= date(${TODAY}, '-7 days')) AS orders_7d,
        (SELECT COUNT(*) FROM orders o WHERE o.customer_id = c.id AND o.created_at >= date(${TODAY}, '-14 days') AND o.created_at < date(${TODAY}, '-7 days')) AS orders_prev_7d,
        (SELECT ROUND(100.0 * AVG(o.human_touched = 0), 1) FROM orders o WHERE o.customer_id = c.id AND o.created_at >= date(${TODAY}, '-7 days')) AS autonomy_7d,
        (SELECT ROUND(100.0 * AVG(o.human_touched = 0), 1) FROM orders o WHERE o.customer_id = c.id AND o.created_at >= date(${TODAY}, '-14 days') AND o.created_at < date(${TODAY}, '-7 days')) AS autonomy_prev_7d,
        (SELECT COUNT(*) FROM exceptions e WHERE e.customer_id = c.id AND e.status = 'open') AS open_backlog,
        c.renewal_date, CAST(julianday(c.renewal_date) - julianday(${TODAY}) AS INTEGER) AS days_to_renewal
      FROM customers c ORDER BY c.name`,
  },
  {
    name: 'qbr_one_pager',
    description: 'Quarterly review for one customer: weekly referral volume, % autonomous, minutes per referral, plus top 5 exception reasons (last 90 days).',
    patientDetails: false,
    params: [{ name: 'customer_id', type: 'string', description: 'The customer' }],
    columns: ['section', 'label', 'value', 'value2'],
    sql: `
      SELECT 'weekly' AS section, strftime('%Y-W%W', r.received_at) AS label,
             COUNT(*) AS value,
             (SELECT ROUND(100.0 * AVG(o.human_touched = 0), 1) FROM orders o
               WHERE o.customer_id = @customer_id AND strftime('%Y-W%W', o.created_at) = strftime('%Y-W%W', r.received_at)) AS value2
      FROM referrals r
      WHERE r.customer_id = @customer_id AND r.received_at >= date(${TODAY}, '-90 days')
      GROUP BY label
      UNION ALL
      SELECT 'minutes_per_referral', 'human', ROUND(SUM(human_minutes) / COUNT(DISTINCT referral_id), 2), ROUND(SUM(machine_minutes) / COUNT(DISTINCT referral_id), 2)
      FROM agent_runs WHERE customer_id = @customer_id AND started_at >= date(${TODAY}, '-90 days')
      UNION ALL
      SELECT * FROM (
        SELECT 'top_exception', reason, COUNT(*), NULL FROM exceptions
        WHERE customer_id = @customer_id AND opened_at >= date(${TODAY}, '-90 days')
        GROUP BY reason ORDER BY COUNT(*) DESC LIMIT 5)`,
  },
  {
    name: 'ai_cost_per_referral',
    description: 'AI spend per customer per day, and cost per referral, for the last N days (default 30).',
    patientDetails: false,
    params: [{ name: 'days', type: 'number', description: 'Window in days (default 30)', optional: true }],
    columns: ['day', 'customer', 'cost_usd', 'referrals', 'cost_per_referral'],
    sql: `
      SELECT substr(u.at, 1, 10) AS day, c.name AS customer, ROUND(SUM(u.cost_usd), 4) AS cost_usd,
             COUNT(DISTINCT ar.referral_id) AS referrals,
             ROUND(SUM(u.cost_usd) / COUNT(DISTINCT ar.referral_id), 4) AS cost_per_referral
      FROM ai_usage u
      JOIN agent_runs ar ON ar.id = u.run_id
      JOIN customers c ON c.id = u.customer_id
      WHERE u.at >= date(${TODAY}, '-' || COALESCE(@days, 30) || ' days')
      GROUP BY day, c.name ORDER BY day, c.name`,
  },
  {
    name: 'autonomy_rate_by_customer_week',
    description: 'Share of orders created with zero human actions, per customer per week.',
    patientDetails: false,
    params: [{ name: 'weeks', type: 'number', description: 'How many weeks back (default 12)', optional: true }],
    columns: ['week', 'customer', 'orders', 'autonomous_orders', 'autonomy_pct'],
    sql: `
      SELECT strftime('%Y-W%W', o.created_at) AS week, c.name AS customer, COUNT(*) AS orders,
             SUM(o.human_touched = 0) AS autonomous_orders, ROUND(100.0 * AVG(o.human_touched = 0), 1) AS autonomy_pct
      FROM orders o JOIN customers c ON c.id = o.customer_id
      WHERE o.created_at >= date(${TODAY}, '-' || (7 * COALESCE(@weeks, 12)) || ' days')
      GROUP BY week, c.name ORDER BY week, c.name`,
  },
  {
    name: 'faxes_received_today',
    description: 'How many faxes arrived today, in total and per customer, with the time of the latest one.',
    patientDetails: false,
    params: [],
    columns: ['customer', 'faxes', 'latest_at'],
    // per-customer rows plus a total row (SQLite has no ROLLUP)
    sql: `
      SELECT c.name AS customer, COUNT(*) AS faxes, MAX(r.received_at) AS latest_at
      FROM referrals r JOIN customers c ON c.id = r.customer_id
      WHERE r.channel = 'fax' AND substr(r.received_at, 1, 10) = ${TODAY}
      GROUP BY c.name
      UNION ALL
      SELECT 'All customers', COUNT(*), MAX(received_at) FROM referrals
      WHERE channel = 'fax' AND substr(received_at, 1, 10) = ${TODAY}`,
  },
];

export function findQuery(name: string): NamedQuery | undefined {
  return QUERIES.find((q) => q.name === name);
}

/** Validates parameters against the query's declared types; unknown parameters are rejected. */
export function runQuery(db: DB, name: string, params: Record<string, unknown> = {}, limit = 5000) {
  const q = findQuery(name);
  if (!q) throw new QueryError(`There is no query called "${name}".`);
  const bound: Record<string, unknown> = {};
  for (const key of Object.keys(params)) {
    if (!q.params.some((p) => p.name === key)) throw new QueryError(`"${name}" has no parameter "${key}".`);
  }
  for (const p of q.params) {
    const v = params[p.name];
    if (v === undefined || v === null || v === '') {
      if (!p.optional) throw new QueryError(`"${name}" needs "${p.name}".`);
      bound[p.name] = null;
    } else if (p.type === 'number') {
      const num = Number(v);
      if (!Number.isFinite(num) || num < 0 || num > 3650) throw new QueryError(`"${p.name}" must be a number.`);
      bound[p.name] = Math.floor(num);
    } else {
      if (typeof v !== 'string' || v.length > 200) throw new QueryError(`"${p.name}" must be text.`);
      bound[p.name] = v;
    }
  }
  const rows = db.prepare(q.sql).all(bound) as Record<string, unknown>[];
  return { rows: rows.slice(0, limit), truncated: rows.length > limit, patientDetails: q.patientDetails };
}

export class QueryError extends Error {}
