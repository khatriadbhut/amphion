// Named, read-only queries over the company database.
// Apps never send SQL: they ask for a query by name (with typed parameters), and the server runs it.
// "Today" is the sample data's own clock (meta.clock), so the data looks the same whenever it is run.

import type { DB } from '../db/index.js';
import type { QueryColumn } from '../../shared/query.js';

export interface QueryParam { name: string; type: 'string' | 'number'; description: string; optional?: boolean }
export interface NamedQuery {
  name: string;
  description: string;
  /** true if rows contain patient details (names, DOB, member IDs). Such apps get patient-detail labels. */
  patientDetails: boolean;
  params: QueryParam[];
  columns: QueryColumn[];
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
    columns: [
      { name: 'exception_id', type: 'text' }, { name: 'referral_id', type: 'text' },
      { name: 'opened_at', type: 'datetime' }, { name: 'reason', type: 'text' },
      { name: 'severity', type: 'select', values: ['Low', 'Medium', 'High'], tones: { Low: 'neutral', Medium: 'waiting', High: 'blocked' } },
      { name: 'owner', type: 'person' }, { name: 'customer', type: 'text' },
      { name: 'patient_name', type: 'person' }, { name: 'payer', type: 'text' },
      { name: 'items', type: 'longtext' }, { name: 'received_at', type: 'datetime' },
    ],
    sql: `
      SELECT e.id AS exception_id, r.id AS referral_id, e.opened_at, e.reason,
             CASE e.severity WHEN 'low' THEN 'Low' WHEN 'medium' THEN 'Medium' WHEN 'high' THEN 'High' END AS severity, e.owner,
             c.name AS customer, p.name AS patient_name, py.name AS payer,
             (SELECT group_concat(json_extract(value, '$.code') || ' ' || json_extract(value, '$.description') || ' ×' || json_extract(value, '$.qty'), ', ')
              FROM json_each(r.items)) AS items, r.received_at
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
    columns: [
      { name: 'pa_id', type: 'text' }, { name: 'customer', type: 'text' },
      { name: 'patient_name', type: 'person' }, { name: 'payer', type: 'text' }, { name: 'item_code', type: 'text' },
      { name: 'status', type: 'select', values: ['Draft', 'Submitted', 'Pending', 'More info needed', 'Approved', 'Partially approved'],
        tones: { Draft: 'neutral', Submitted: 'info', Pending: 'waiting', 'More info needed': 'blocked', Approved: 'done', 'Partially approved': 'done' } },
      { name: 'submitted_at', type: 'datetime' }, { name: 'days_pending', type: 'number' },
      { name: 'auth_number', type: 'text' }, { name: 'valid_to', type: 'date' },
      { name: 'units_approved', type: 'number' }, { name: 'units_used', type: 'number' },
    ],
    sql: `
      SELECT a.id AS pa_id, c.name AS customer, p.name AS patient_name, py.name AS payer, a.item_code,
             CASE a.status WHEN 'draft' THEN 'Draft' WHEN 'submitted' THEN 'Submitted' WHEN 'pending' THEN 'Pending'
                  WHEN 'more_info' THEN 'More info needed' WHEN 'approved' THEN 'Approved' WHEN 'partially_approved' THEN 'Partially approved' END AS status,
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
    columns: [
      { name: 'pa_id', type: 'text' }, { name: 'customer', type: 'text' },
      { name: 'patient_name', type: 'person' }, { name: 'payer', type: 'text' },
      { name: 'item_code', type: 'text' }, { name: 'auth_number', type: 'text' },
      { name: 'valid_to', type: 'date' }, { name: 'days_left', type: 'number' },
      { name: 'units_approved', type: 'number' }, { name: 'units_used', type: 'number' },
    ],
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
    columns: [
      { name: 'customer_id', type: 'text' }, { name: 'customer', type: 'text' },
      { name: 'vertical', type: 'select', values: ['DME/HME', 'Infusion'] },
      { name: 'lifecycle', type: 'select', values: ['Live', 'Onboarding', 'At risk'], tones: { Live: 'done', Onboarding: 'info', 'At risk': 'blocked' } },
      { name: 'owner', type: 'person' }, { name: 'orders_7d', type: 'number' }, { name: 'orders_prev_7d', type: 'number' },
      { name: 'autonomy_7d', type: 'percent' }, { name: 'autonomy_prev_7d', type: 'percent' },
      { name: 'open_backlog', type: 'number' }, { name: 'renewal_date', type: 'date' }, { name: 'days_to_renewal', type: 'number' },
    ],
    sql: `
      SELECT c.id AS customer_id, c.name AS customer, c.vertical,
        CASE c.lifecycle WHEN 'live' THEN 'Live' WHEN 'onboarding' THEN 'Onboarding' WHEN 'at_risk' THEN 'At risk' END AS lifecycle, c.owner,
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
    columns: [
      { name: 'section', type: 'select', values: ['Weekly', 'Minutes per referral', 'Top exception'] },
      { name: 'label', type: 'text' }, { name: 'value', type: 'number' },
      // Weekly rows contain a percentage, but the minutes section contains machine minutes.
      { name: 'value2', type: 'number' },
    ],
    sql: `
      SELECT 'Weekly' AS section, strftime('%Y-W%W', r.received_at) AS label,
             COUNT(*) AS value,
             (SELECT ROUND(100.0 * AVG(o.human_touched = 0), 1) FROM orders o
               WHERE o.customer_id = @customer_id AND strftime('%Y-W%W', o.created_at) = strftime('%Y-W%W', r.received_at)) AS value2
      FROM referrals r
      WHERE r.customer_id = @customer_id AND r.received_at >= date(${TODAY}, '-90 days')
      GROUP BY label
      UNION ALL
      SELECT 'Minutes per referral', 'Human', ROUND(SUM(human_minutes) / COUNT(DISTINCT referral_id), 2), ROUND(SUM(machine_minutes) / COUNT(DISTINCT referral_id), 2)
      FROM agent_runs WHERE customer_id = @customer_id AND started_at >= date(${TODAY}, '-90 days')
      UNION ALL
      SELECT * FROM (
        SELECT 'Top exception', reason, COUNT(*), NULL FROM exceptions
        WHERE customer_id = @customer_id AND opened_at >= date(${TODAY}, '-90 days')
        GROUP BY reason ORDER BY COUNT(*) DESC LIMIT 5)`,
  },
  {
    name: 'ai_cost_per_referral',
    description: 'AI spend per customer per day, and cost per referral, for the last N days (default 30).',
    patientDetails: false,
    params: [{ name: 'days', type: 'number', description: 'Window in days (default 30)', optional: true }],
    columns: [
      { name: 'day', type: 'date' }, { name: 'customer', type: 'text' },
      { name: 'cost_usd', type: 'money' }, { name: 'referrals', type: 'number' }, { name: 'cost_per_referral', type: 'money' },
    ],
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
    columns: [
      { name: 'week', type: 'text' }, { name: 'customer', type: 'text' },
      { name: 'orders', type: 'number' }, { name: 'autonomous_orders', type: 'number' }, { name: 'autonomy_pct', type: 'percent' },
    ],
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
    columns: [{ name: 'customer', type: 'text' }, { name: 'faxes', type: 'number' }, { name: 'latest_at', type: 'datetime' }],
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
  return { rows: rows.slice(0, limit), columns: q.columns, truncated: rows.length > limit, patientDetails: q.patientDetails };
}

export class QueryError extends Error {}
