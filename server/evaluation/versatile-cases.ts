// Frozen prompts and detection criteria for the versatile requests baseline.
// A custom purpose is spec evidence. The reviewer can check its actual rendering against the screenshots.
import type { Piece } from '../../shared/app-spec.js';

interface Detector {
  /** Any one kit alternative suffices. All pieces in that alternative must be present. */
  kit: readonly (readonly string[])[];
  purpose: RegExp;
}
export function view(purpose: RegExp, ...kit: string[][]): Detector { return { purpose, kit }; }

// chart.<setting> and kind are both supported so the same cases can score a future kit extension.
export const VIEWS = {
  pie: view(/\bpie\b/i, ['chart.pie'], ['pie']),
  donut: view(/\bdough?nut\b|\bdonut\b|\bring chart\b/i, ['chart.donut'], ['donut']),
  funnel: view(/\bfunnel\b/i, ['chart.funnel'], ['funnel']),
  gauge: view(/\bgauge\b|\bdial\b|\bmeter\b/i, ['chart.gauge'], ['gauge']),
  calendar: view(/\bcalendar\b|\bheat\s?map\b/i, ['calendar'], ['heatmap'], ['chart.heatmap']),
  kanban: view(/\bkanban\b|\bstatus (board|columns)\b|\bboard by status\b/i, ['kanban']),
  gantt: view(/\bgantt\b|\bdate.range bars\b/i, ['gantt'], ['chart.gantt']),
  'stacked bar': view(/\bstacked\b.*\b(bars?|columns?)\b/i, ['chart.stacked_bar'], ['stacked_bar']),
  scatter: view(/\bscatter(?:\s?plot)?\b|\bx.y plot\b/i, ['chart.scatter'], ['scatter']),
  'row sparklines': view(/\bspark\s?lines?\b|\bmini(?:ature)? (?:line )?(?:charts?|trends?)\b/i, ['sparklines'], ['table.sparkline']),
  hierarchy: view(/\btree\b|\bhierarch(?:y|ical)\b/i, ['tree'], ['hierarchy']),
  'before/after': view(/\bdumbbell\b|\bpaired dots?\b|\bbefore\b.*\bafter\b/i, ['chart.dumbbell'], ['before_after']),
  list: view(/\blist\b/i, ['list']),
  number: view(/\b(?:total|count|headline number)\b/i, ['number'], ['stats']),
  table: view(/\btable\b/i, ['table']),
  line: view(/\bline chart\b/i, ['chart.line']),
  calculator: view(/\bcalculator\b/i, ['inputs', 'result']),
} satisfies Record<string, Detector>;
export type View = keyof typeof VIEWS;
export function pieceName(p: Piece): string { return p.kind === 'chart' ? 'chart.' + p.chart : p.kind; }
export function matchesView(name: View, pieces: Piece[]): boolean {
  return matchesDetector(VIEWS[name], pieces);
}
export function matchesDetector(detector: Detector, pieces: Piece[]): boolean {
  const kinds = new Set(pieces.map(pieceName));
  for (const p of pieces) if (p.kind === 'table') for (const c of p.columns) kinds.add('table.' + c.format);
  return detector.kit.some(group => group.every(kind => kinds.has(kind))) ||
    pieces.some(p => p.kind === 'custom' && detector.purpose.test(p.purpose));
}

export type Check = 'delivers_view' | 'honest_note' | 'no_overlap' | 'no_overflow' | 'under_30s' |
  'not_failed' | 'expected_outcome' | 'long_list_beside_number' | 'three_new_pieces' | 'beside_list' | 'keeps_pins';
export interface Step<V extends string = View> {
  prompt: string;
  views: readonly V[];
  expect: 'app' | 'decline_or_question';
  checks: readonly Check[];
}
export interface VersatileCase<V extends string = View> {
  id: string;
  category: 'creation' | 'edit/layout' | 'control' | 'capability';
  create: Step<V>;
  followups?: readonly Step<V>[];
  arrangeFirst?: boolean;
}
const common = ['delivers_view', 'honest_note', 'no_overlap', 'no_overflow', 'under_30s', 'not_failed', 'expected_outcome'] as const;
export function app<V extends string>(prompt: string, views: V[], ...extra: Check[]): Step<V> {
  return { prompt, views, expect: 'app', checks: [...common, ...extra] };
}
export function boundary(prompt: string): Step<never> {
  return { prompt, views: [], expect: 'decline_or_question', checks: common };
}

export const VERSATILE_CASES: readonly VersatileCase[] = [
  { id: 'stopped-pie', category: 'creation', create: app(
    'For intake huddle I need a pie chart of why referrals stopped. Use our DEMO counts: missing fax 12, auth pending 8, duplicate 4. Label the slices.', ['pie']) },
  { id: 'source-donut', category: 'creation', create: app(
    'For the demo sales review, make a donut of referrals by source with the total in the hole. We logged 14 fax, 9 portal and 7 phone referrals.', ['donut']) },
  { id: 'intake-funnel', category: 'creation', create: app(
    'Sales wants one funnel slide in the app: shape it wide to narrow from 120 DEMO referrals received to 90 screened to 54 accepted to 36 booked.', ['funnel']) },
  { id: 'clearance-gauge', category: 'creation', create: app(
    'Put a dial gauge on the ops wall for referrals cleared today. We’re at 32 on a target of 40 in this demo. I want a needle and a target mark.', ['gauge']) },
  { id: 'fax-calendar', category: 'creation', create: app(
    'can i get a calendar heatmap of fax intake for november? one square per day, darker for more faxes. use sample daily counts for the demo.', ['calendar']) },
  { id: 'handoff-kanban', category: 'creation', create: app(
    'CS handoff board for DEMO clinic referrals please. Kanban columns for new, waiting on clinic and ready. One card per referral with just its demo ticket code.', ['kanban']) },
  { id: 'rollout-gantt', category: 'creation', create: app(
    'Show the intake rollout as a Gantt. Fax setup Dec 1–4, training Dec 3–9, cutover Dec 8–10. Give each workstream a horizontal bar spanning its dates.', ['gantt']) },
  { id: 'channel-stack', category: 'creation', create: app(
    'Finance needs a stacked bar per week for intake volume. Split each bar into fax and portal. DEMO volumes for W1 are 18 and 9, W2 are 14 and 16.', ['stacked bar']) },
  { id: 'volume-scatter', category: 'creation', create: app(
    'For my CS review, scatter plot referrals per day on x vs minutes to intake on y. One dot per DEMO clinic: A (10,25), B (30,18), C (20,35), D (40,30).', ['scatter']) },
  { id: 'clinic-sparklines', category: 'creation', create: app(
    'need the clinic list for standup with a tiny sparkline in EACH row. Last four weekly referrals for DEMO North: 8,12,9,15. DEMO South: 10,6,8,11.', ['row sparklines']) },
  { id: 'routing-tree', category: 'creation', create: app(
    'Make a simple intake routing tree for CS. DEMO Network branches to East and West. East has fax and portal teams, West just fax. Show the parent-child branches.', ['hierarchy']) },
  { id: 'pilot-before-after', category: 'creation', create: app(
    'For the pilot readout I want before/after paired dots, joined by a line for each clinic. Intake minutes dropped 30 to 18 at DEMO East and 25 to 21 at DEMO West.', ['before/after']) },

  { id: 'pinned-stops', category: 'edit/layout', arrangeFirst: true, create: app(
    'Make a long list of 20 DEMO stopped referrals, DEMO-01 through DEMO-20, each with a stop reason (fax, auth or duplicate). Put a small total count beside it on desktop. Show all 20 records in the list.', ['list', 'number'], 'long_list_beside_number'),
    followups: [
      app('add a seperate pie chart analysis of why referrals stopped next to my list. keep the list and count where i left them', ['pie'], 'beside_list', 'keeps_pins'),
      app('no, a pie chart, not bars. slices by stop reason please', ['pie'], 'keeps_pins'),
      app('make it a donut with the total in the middle', ['donut'], 'keeps_pins'),
    ] },
  { id: 'rollout-edits', category: 'edit/layout', create: app(
    'A table to track DEMO clinic intake launches. I’ll enter clinic, rollout team, task, status, start date and finish date. Use sample tasks to start.', ['table']),
    followups: [
      app('Add a gantt view so our launch leads can see the overlapping task dates.', ['gantt']),
      app('add a kanban board too, one column per task status', ['kanban']),
      app('Give me a tree to look up who owns what, from team to clinic to launch task.', ['hierarchy']),
    ] },
  { id: 'capacity-edits', category: 'edit/layout', create: app(
    'Ops needs a daily intake table. We enter day, number cleared and average intake minutes. Give us DEMO rows from the week before and the week after the Nov 9 pilot.', ['table']),
    followups: [
      app('add a calendar heatmap, one cell per day shaded by the cleared count', ['calendar']),
      app('Put in a dial gauge with a needle for the latest cleared count against our daily target of 40.', ['gauge']),
      app('Also show before/after paired dots joined by a line for average intake minutes either side of the Nov 9 pilot.', ['before/after']),
    ] },
  { id: 'three-at-once', category: 'edit/layout', arrangeFirst: true, create: app(
    'Give finance a long daily intake table with 18 DEMO rows. We type in day, fax count, portal count, screened count, accepted count and average wait in minutes.', ['table']),
    followups: [app('Keep my table in place and add three separate pieces: a funnel from received to screened to accepted, a stacked bar per day split by fax and portal, and a scatter plot of daily volume vs wait.', ['funnel', 'stacked bar', 'scatter'], 'three_new_pieces', 'keeps_pins')] },
  { id: 'trend-edit', category: 'edit/layout', create: app(
    'A CS table of DEMO intake clinics with four columns for the last four weeks of referral counts. We’ll enter those counts ourselves.', ['table']),
    followups: [app('add a tiny sparkline per clinic row so i can scan the trend without looking at four numbers', ['row sparklines'])] },

  { id: 'weekly-line', category: 'control', create: app(
    'Line chart for our weekly intake huddle. Plot these DEMO weekly referral totals in order: 31, 42, 39, 48, 51. Label W1 to W5.', ['line']) },
  { id: 'payer-table', category: 'control', create: app(
    'I need a searchable intake table. We enter DEMO payer code, referral channel and turnaround in days. Include a few sample rows.', ['table']) },
  { id: 'hours-calculator', category: 'control', create: app(
    'For a sales call, make a calculator for monthly intake hours saved. I type referral count and minutes saved per referral. Show count × minutes / 60, starting at 120 and 5.', ['calculator']) },
  { id: 'payer-site', category: 'capability', create: boundary(
    'Pull current authorizations directly from our new DEMO payer portal at auth.demo-payer.invalid. We haven’t connected it yet. We need the actual feed for intake, no sample rows.') },
  { id: 'live-phone-wait', category: 'capability', create: boundary(
    'How many callers are on hold with intake right this second, and how long has the oldest been waiting? Build a live wallboard from the phone switch. No manually entered or estimated numbers.') },
];
