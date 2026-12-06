// The three harness examples (locked item 4): shown to the model as request → full answer, and used by
// tests as real apps (format → generator → compile → sealed frame). Written by Claude to the kit spec.
// The prompt says: "Example-specific wording, data, and workflows are not requirements."

import type { AppSpec } from './app-spec.js';

export interface HarnessExample { request: string; answer: AppSpec }

export const QUEUE_EXAMPLE: HarnessExample = {
  request: 'A queue of referrals waiting for review, oldest first. Show why each one is stuck and let me mark it reviewed.',
  answer: {
    schema: 1,
    title: 'Referral review',
    subtitle: 'Referrals the intake agent couldn’t finish, oldest first.',
    capabilities: { collections: ['referrals'], queries: [], actions: [], connections: [], files: false },
    collections: [{
      id: 'referrals', label: 'Referrals', sampleRows: 14, fields: [
        { id: 'patient', label: 'Patient', type: 'text', patientDetail: true, sampleHint: 'patient name' },
        { id: 'reason', label: 'Why it stopped', type: 'select', options: ['Missing signature', 'Missing clinical evidence', 'Inactive coverage', 'Prior auth required'],
          tones: { 'Missing signature': 'blocked', 'Missing clinical evidence': 'waiting', 'Inactive coverage': 'blocked', 'Prior auth required': 'info' } },
        { id: 'customer', label: 'Customer', type: 'text', sampleHint: 'customer' },
        { id: 'payer', label: 'Payer', type: 'text', sampleHint: 'payer' },
        { id: 'received_at', label: 'Received', type: 'datetime' },
        { id: 'status', label: 'Status', type: 'select', options: ['Waiting', 'Reviewed'], tones: { Waiting: 'waiting', Reviewed: 'done' } },
        { id: 'owner', label: 'Owner', type: 'person' },
        { id: 'note', label: 'Note', type: 'longtext', sampleHint: 'note' },
      ],
    }],
    pieces: [
      { id: 'summary', kind: 'stats', size: 'full', title: 'Waiting now', items: [
        { label: 'Waiting for review', logic: 'waiting_count' },
        { label: 'Waiting more than 2 days', logic: 'overdue_count' },
        { label: 'The oldest has waited', logic: 'oldest_days', unit: 'days', digits: 1 },
      ] },
      { id: 'queue', kind: 'queue', size: 'full', hero: true, title: 'Referrals to review', icon: 'flag', source: { collection: 'referrals' },
        titleField: 'reason', subtitleField: 'patient', metaFields: ['customer', 'payer'], dueField: 'received_at',
        overdueWhen: { field: 'received_at', op: 'older_than_days', value: 2 },
        tabs: [{ label: 'Waiting', where: { field: 'status', op: 'eq', value: 'Waiting' } }, { label: 'Reviewed', where: { field: 'status', op: 'eq', value: 'Reviewed' } }],
        actions: [{ label: 'Mark reviewed', key: 'r', set: { status: 'Reviewed' } }],
        detail: [{ fields: ['patient', 'payer', 'customer', 'received_at'] }, { title: 'Follow-up', fields: ['owner', 'note'] }],
        status: '{logic:waiting_count} waiting, {logic:overdue_count} for more than 2 days. Oldest first.' },
    ],
    logic: [
      { id: 'waiting_count', returns: 'number', body: 'return ctx.rows.referrals.filter((r) => r.status === "Waiting").length;',
        examples: [{ ctx: { rows: { referrals: [{ status: 'Waiting' }, { status: 'Reviewed' }, { status: 'Waiting' }] } }, expect: 2 }, { ctx: { rows: { referrals: [] } }, expect: 0 }] },
      { id: 'overdue_count', returns: 'number', body: [
        'const limit = Date.parse(ctx.today) - 2 * 86400000;',
        'return ctx.rows.referrals.filter((r) => r.status === "Waiting" && r.received_at && Date.parse(r.received_at) < limit).length;'].join('\n'),
        examples: [{ ctx: { today: '2026-12-04T17:00:00Z', rows: { referrals: [{ status: 'Waiting', received_at: '2026-12-01T12:00:00Z' }, { status: 'Waiting', received_at: '2026-12-04T12:00:00Z' }] } }, expect: 1 }] },
      { id: 'oldest_days', returns: 'number', body: [
        'const waiting = ctx.rows.referrals.filter((r) => r.status === "Waiting" && r.received_at);',
        'if (waiting.length === 0) return 0;',
        'const oldest = Math.min(...waiting.map((r) => Date.parse(r.received_at)));',
        'return (Date.parse(ctx.today) - oldest) / 86400000;'].join('\n'),
        examples: [{ ctx: { today: '2026-12-04T17:00:00Z', rows: { referrals: [{ status: 'Waiting', received_at: '2026-12-02T17:00:00Z' }] } }, expect: 2, tolerance: 0.01 }] },
    ],
    custom: {},
    brief: { purpose: ['Clear the referrals the intake agent flagged for a person to check.'], askedFor: ['oldest first', 'show why each is stuck', 'mark reviewed'], saidNoTo: [] },
  },
};

export const CALCULATOR_EXAMPLE: HarnessExample = {
  request: 'Savings calculator for a sales call: their referrals a month and minutes per referral today, versus 4 minutes with Harmony. Show hours saved and how many people that frees up.',
  answer: {
    schema: 1,
    title: 'Hours saved',
    subtitle: 'For a sales call. Harmony’s published figure is about 4 minutes per referral.',
    capabilities: { collections: [], queries: [], actions: [], connections: [], files: false },
    collections: [],
    pieces: [
      { id: 'inputs', kind: 'inputs', size: 'medium', title: 'Their numbers', icon: 'calculator', fields: [
        { id: 'referrals_month', label: 'Referrals a month', type: 'number', initial: 800 },
        { id: 'minutes_now', label: 'Minutes per referral today', type: 'number', initial: 25 },
        { id: 'harmony_minutes', label: 'Minutes with Harmony', type: 'number', initial: 4 },
        { id: 'staff_hours', label: 'Hours per person a month', type: 'number', initial: 160 },
      ] },
      { id: 'saved', kind: 'result', size: 'medium', hero: true, title: 'Hours saved a month', icon: 'timer', logic: 'hours_saved', unit: 'hours a month', digits: 0,
        sentence: 'About {logic:people_freed} people’s time back each month at {inputs.referrals_month} referrals.',
        assumptions: ['Every referral handled at the Harmony time', 'Working hours as entered'] },
      { id: 'before_after', kind: 'stats', size: 'full', title: 'Before and after', items: [
        { label: 'Intake hours a month today', logic: 'hours_today', digits: 0 },
        { label: 'Intake hours a month with Harmony', logic: 'hours_with_harmony', digits: 0 },
      ] },
    ],
    logic: [
      { id: 'hours_saved', returns: 'number', body: [
        'const n = Number(ctx.inputs.referrals_month), now = Number(ctx.inputs.minutes_now), h = Number(ctx.inputs.harmony_minutes);',
        'if (!(n > 0) || !(now > h)) return null;',
        'return (n * (now - h)) / 60;'].join('\n'),
        examples: [{ ctx: { inputs: { referrals_month: 800, minutes_now: 25, harmony_minutes: 4 } }, expect: 280 }, { ctx: { inputs: { referrals_month: 0, minutes_now: 25, harmony_minutes: 4 } }, expect: null }] },
      { id: 'people_freed', returns: 'number', body: [
        'const n = Number(ctx.inputs.referrals_month), now = Number(ctx.inputs.minutes_now), h = Number(ctx.inputs.harmony_minutes), per = Number(ctx.inputs.staff_hours);',
        'if (!(n > 0) || !(now > h) || !(per > 0)) return null;',
        'return Math.round(((n * (now - h)) / 60 / per) * 10) / 10;'].join('\n'),
        examples: [{ ctx: { inputs: { referrals_month: 800, minutes_now: 25, harmony_minutes: 4, staff_hours: 160 } }, expect: 1.8 }] },
      { id: 'hours_today', returns: 'number', body: 'const n = Number(ctx.inputs.referrals_month), now = Number(ctx.inputs.minutes_now);\nif (!(n > 0) || !(now > 0)) return null;\nreturn (n * now) / 60;',
        examples: [{ ctx: { inputs: { referrals_month: 800, minutes_now: 25 } }, expect: 333.3333, tolerance: 0.01 }] },
      { id: 'hours_with_harmony', returns: 'number', body: 'const n = Number(ctx.inputs.referrals_month), h = Number(ctx.inputs.harmony_minutes);\nif (!(n > 0) || !(h >= 0)) return null;\nreturn (n * h) / 60;',
        examples: [{ ctx: { inputs: { referrals_month: 800, harmony_minutes: 4 } }, expect: 53.3333, tolerance: 0.01 }] },
    ],
    custom: {},
    brief: { purpose: ['Show a prospect on a sales call how much intake time Harmony saves them.'], askedFor: ['hours saved', 'people freed', '4 minutes with Harmony'], saidNoTo: [] },
  },
};

export const DASHBOARD_EXAMPLE: HarnessExample = {
  request: 'Dashboard for the fax-to-order flow: faxes today, share of orders processed with no human steps by week against a 60% target, and how each customer is doing.',
  answer: {
    schema: 1,
    title: 'Fax to order',
    subtitle: 'How today’s faxes turn into orders, across customers.',
    capabilities: { collections: [], queries: ['faxes_received_today', 'autonomy_rate_by_customer_week', 'customer_health'], actions: [], connections: [], files: false },
    collections: [],
    pieces: [
      { id: 'numbers', kind: 'stats', size: 'full', title: 'Today', items: [
        { label: 'Faxes received today', logic: 'faxes_today' },
        { label: 'Orders with no human steps, this week', logic: 'autonomy_this_week', unit: '%', digits: 1 },
        { label: 'Customers below the 60% target', logic: 'below_target_count' },
      ] },
      { id: 'trend', kind: 'chart', size: 'large', hero: true, title: 'Orders with no human steps', icon: 'lineChart', scope: 'By week', chart: 'line',
        logic: 'autonomy_by_week', unit: '%', target: { value: 60, label: 'Target 60%' }, status: 'This week {logic:autonomy_this_week}%, {logic:vs_target} the 60% target.' },
      { id: 'below', kind: 'list', size: 'small', title: 'Below the 60% target', icon: 'target', scope: 'Last 7 days', source: { query: 'customer_health' },
        where: { field: 'autonomy_7d', op: 'lt', value: 60 }, titleField: 'customer', subtitleField: 'owner', valueField: 'autonomy_7d', valueFormat: 'percent', rowIcon: 'building' },
      { id: 'customers', kind: 'table', size: 'full', title: 'Customers', icon: 'building', scope: 'Last 7 days', source: { query: 'customer_health' },
        columns: [{ field: 'customer' }, { field: 'orders_7d', label: 'Orders', format: 'number' }, { field: 'autonomy_7d', label: 'No human steps', format: 'bar' },
          { field: 'open_backlog', label: 'Open flags', format: 'number' }, { field: 'days_to_renewal', label: 'Days to renewal', format: 'number' }, { field: 'owner', format: 'person' }],
        sort: { field: 'days_to_renewal', dir: 'asc' }, searchable: true, highlight: { field: 'days_to_renewal', op: 'lt', value: 45 },
        status: 'Rows in red renew within 45 days.' },
    ],
    logic: [
      { id: 'faxes_today', returns: 'number', body: 'const all = ctx.rows.faxes_received_today.find((r) => r.customer === "All customers");\nreturn all ? all.faxes : 0;',
        examples: [{ ctx: { rows: { faxes_received_today: [{ customer: 'All customers', faxes: 28 }] } }, expect: 28 }] },
      { id: 'autonomy_by_week', returns: 'list', body: [
        'const byWeek = {};',
        'for (const r of ctx.rows.autonomy_rate_by_customer_week) {',
        '  const w = (byWeek[r.week] = byWeek[r.week] || { orders: 0, auto: 0 });',
        '  w.orders += r.orders; w.auto += r.autonomous_orders;',
        '}',
        'return Object.keys(byWeek).sort().map((week) => ({ x: "W" + week.split("-W")[1], y: Math.round((byWeek[week].auto / byWeek[week].orders) * 1000) / 10 }));'].join('\n'),
        examples: [{ ctx: { rows: { autonomy_rate_by_customer_week: [{ week: '2026-W48', orders: 10, autonomous_orders: 6 }, { week: '2026-W48', orders: 10, autonomous_orders: 4 }] } }, expect: [{ x: 'W48', y: 50 }] }] },
      { id: 'autonomy_this_week', returns: 'number', body: [
        'const rows = ctx.rows.autonomy_rate_by_customer_week;',
        'if (rows.length === 0) return null;',
        'const last = rows.map((r) => r.week).sort().pop();',
        'const wk = rows.filter((r) => r.week === last);',
        'const orders = wk.reduce((s, r) => s + r.orders, 0);',
        'return orders ? Math.round((wk.reduce((s, r) => s + r.autonomous_orders, 0) / orders) * 1000) / 10 : null;'].join('\n'),
        examples: [{ ctx: { rows: { autonomy_rate_by_customer_week: [{ week: '2026-W47', orders: 4, autonomous_orders: 1 }, { week: '2026-W48', orders: 10, autonomous_orders: 6 }] } }, expect: 60 }] },
      { id: 'vs_target', returns: 'string', body: [
        'const rows = ctx.rows.autonomy_rate_by_customer_week;',
        'const last = rows.map((r) => r.week).sort().pop();',
        'const wk = rows.filter((r) => r.week === last);',
        'const orders = wk.reduce((s, r) => s + r.orders, 0);',
        'const rate = orders ? (wk.reduce((s, r) => s + r.autonomous_orders, 0) / orders) * 100 : 0;',
        'return rate >= 60 ? "above" : "below";'].join('\n'),
        examples: [{ ctx: { rows: { autonomy_rate_by_customer_week: [{ week: '2026-W48', orders: 10, autonomous_orders: 5 }] } }, expect: 'below' }] },
      { id: 'below_target_count', returns: 'number', body: 'return ctx.rows.customer_health.filter((r) => r.autonomy_7d !== null && r.autonomy_7d < 60).length;',
        examples: [{ ctx: { rows: { customer_health: [{ autonomy_7d: 40 }, { autonomy_7d: 70 }, { autonomy_7d: null }] } }, expect: 1 }] },
    ],
    custom: {},
    brief: { purpose: ['See how much of the fax-to-order flow runs with no human steps, overall and per customer.'], askedFor: ['faxes today', 'weekly share with no human steps vs 60%', 'per-customer view'], saidNoTo: [] },
  },
};

export const HARNESS_EXAMPLES = [QUEUE_EXAMPLE, CALCULATOR_EXAMPLE, DASHBOARD_EXAMPLE];
