// The three examples (locked item 4): referral queue + savings calculator + fax-to-order dashboard, each shown as
// request → plan → app under the verbatim instruction. The plan's outline, ids and worked examples are DERIVED
// from the finished app (so they can never disagree); only the human sentences are written here, by Claude.

import { HARNESS_EXAMPLES, type HarnessExample } from '../../../shared/examples.js';
import type { Plan } from '../contract.js';

// Locked verbatim (item 4).
const INSTRUCTION = 'Examples demonstrate valid JSON, component usage, and minimal visual style. Choose the components, reading order, fields, labels, and logic from the current request. Reuse demonstrated patterns when they fit. Example-specific wording, data, and workflows are not requirements. Prefer the smallest app that fully serves the request.';

interface Human {
  understood: string;
  brief: Plan['brief'];
  guesses: string[];
  does: Record<string, string>;
  says: Record<string, string>;
}

const HUMAN: Record<string, Human> = {
  'Referral review': {
    understood: 'A queue of referrals waiting for review, oldest first, showing why each stopped, with a key to mark one reviewed.',
    brief: { purpose: 'Clear the referrals the intake agent flagged for a person to check.', keepsData: true, source: 'own_records', whoSees: 'harmony', outcome: 'Every flagged referral reviewed, oldest first.' },
    guesses: ['Waiting more than 2 days counts as overdue', 'Reviewed referrals stay visible under their own tab', 'The referrals are kept in this app'],
    does: { summary: 'How many are waiting, how many are overdue, and how long the oldest has waited.', queue: 'The referrals to work through, oldest first, with why each stopped and a Mark reviewed action.' },
    says: { waiting_count: 'Referrals still waiting.', overdue_count: 'Waiting referrals received more than 2 days ago.', oldest_days: 'Days since the oldest waiting referral arrived; 0 when none wait.' },
  },
  'Hours saved': {
    understood: 'A calculator for a sales call: referrals a month and minutes per referral today vs 4 minutes with Harmony, giving hours saved and people freed.',
    brief: { purpose: 'Show a prospect on a sales call how much intake time Harmony saves them.', keepsData: false, source: 'typed_in_numbers', whoSees: 'prospects', outcome: 'Hours saved a month and the people that frees up.' },
    guesses: ['A working month is 160 hours per person, editable', 'No patient or customer data is used, so it is safe to show a prospect'],
    does: { inputs: 'Their referrals a month, minutes per referral today, minutes with Harmony, and hours per person a month.', saved: 'Hours saved a month, with the people it frees up.', before_after: 'Intake hours a month today against with Harmony.' },
    says: { hours_saved: 'Referrals a month × (minutes today − minutes with Harmony) ÷ 60; nothing when inputs are missing or Harmony is not faster.', people_freed: 'Hours saved ÷ hours per person a month, to one decimal.', hours_today: 'Referrals a month × minutes today ÷ 60.', hours_with_harmony: 'Referrals a month × minutes with Harmony ÷ 60.' },
  },
  'Fax to order': {
    understood: 'A dashboard of faxes received today, the weekly share of orders with no human steps against a 60% target, and each customer’s numbers.',
    brief: { purpose: 'See how much of the fax-to-order flow runs with no human steps, overall and per customer.', keepsData: false, source: 'company_data', whoSees: 'harmony', outcome: 'Spot customers below the 60% target before their renewal.' },
    guesses: ['Weeks run Monday to Sunday', 'Customers are compared over the last 7 days', 'Customers renewing within 45 days are highlighted'],
    does: { numbers: 'Faxes today, this week’s share with no human steps, and how many customers are below target.', trend: 'The weekly share with no human steps against the 60% target.', below: 'The customers below the target, with their share.', customers: 'Every customer’s orders, share with no human steps, open flags and days to renewal.' },
    says: { faxes_today: 'Faxes received today across all customers.', autonomy_by_week: 'For each week: orders with no human steps ÷ all orders, as a percent.', autonomy_this_week: 'The same share for the latest week.', vs_target: '"above" when this week’s share is at least 60%, otherwise "below".', below_target_count: 'Customers whose 7-day share is under 60%.' },
  },
};

export function planFor(ex: HarnessExample): Plan {
  const a = ex.answer;
  const h = HUMAN[a.title];
  if (!h) throw new Error(`No plan sentences for example "${a.title}"`);
  return {
    understood: h.understood,
    brief: h.brief,
    guesses: h.guesses,
    questions: [],
    outline: a.pieces.map((p) => ({ id: p.id, kind: p.kind, size: p.size, does: h.does[p.id] ?? missing(a.title, p.id) })),
    ...(a.pieces.find((p) => p.hero) ? { hero: a.pieces.find((p) => p.hero)!.id } : {}),
    queries: a.capabilities.queries,
    formulas: a.logic.map((l) => ({
      id: l.id,
      inPlainWords: h.says[l.id] ?? missing(a.title, l.id),
      examples: l.examples.map((e) => ({ ctx: JSON.stringify(e.ctx), expect: JSON.stringify(e.expect), ...(e.tolerance !== undefined ? { tolerance: e.tolerance } : {}) })),
    })),
    custom: [],
  };
}
function missing(title: string, id: string): never { throw new Error(`Example "${title}": no sentence for "${id}"`); }

// Seed rows the build writes (item 6 AMENDED): coherent with each other and with today's date; patient and
// person fields left empty (our generator fills them). Only the queue example has its own collection.
const SEED: Record<string, { collection: string; rows: Record<string, unknown>[] }[]> = {
  'Referral review': [{ collection: 'referrals', rows: [
    { patient: '', reason: 'Missing signature', customer: 'Tallowmere Medical Supply', payer: 'Aetna Commercial', received_at: '2026-12-01T15:20:00Z', status: 'Waiting', owner: '', note: 'Order came without the physician signature; asked the clinic to re-send.' },
    { patient: '', reason: 'Prior auth required', customer: 'Corriveau Home Infusion', payer: 'Humana Medicare Advantage', received_at: '2026-12-02T09:05:00Z', status: 'Waiting', owner: '', note: 'Submitted on the payer portal, decision expected Monday.' },
    { patient: '', reason: 'Inactive coverage', customer: 'Quillfield Respiratory', payer: 'State Medicaid', received_at: '2026-12-04T11:40:00Z', status: 'Waiting', owner: '', note: 'Eligibility check says coverage ended in November; checking for a new plan.' },
    { patient: '', reason: 'Missing clinical evidence', customer: 'Larkspur Infusion Partners', payer: 'Cigna', received_at: '2026-11-30T16:10:00Z', status: 'Reviewed', owner: '', note: 'Sleep study arrived, sent on to order entry.' },
  ] }],
};

/** The app as the BUILD call answers it: no capabilities, layout, brief, custom code or logic examples (server-owned). */
export function buildFor(ex: HarnessExample) {
  const { capabilities, layout, brief, custom, logic, ...rest } = ex.answer;
  const sample = (SEED[ex.answer.title] ?? []).map((s) => ({ collection: s.collection, rows: s.rows.map((r) => JSON.stringify(r)) }));
  return { ...rest, logic: logic.map(({ examples, ...l }) => l), sample };
}

export function examplesBlock(): string {
  const body = HARNESS_EXAMPLES.map((ex, n) => [
    `<example n="${n + 1}">`,
    `<request>${ex.request}</request>`,
    `<plan>${JSON.stringify(planFor(ex))}</plan>`,
    `<app>${JSON.stringify(buildFor(ex))}</app>`,
    `</example>`,
  ].join('\n')).join('\n');
  return `${INSTRUCTION}\n<examples>\n${body}\n</examples>`;
}
