// The app format: what Gemini's structured answer becomes and what every version stores.
// Locked decisions: harness item 5 (output contract), item 6 (strict reading), item 7 (edits),
// item 10 (deterministic generator). The envelope is fixed; the content is free within the kit.
// Versioned (`schema`), so new fields or piece kinds never break older apps.

import { z } from 'zod';
import { CapabilitiesSchema } from './bridge.js';

export const SPEC_VERSION = 1;

const id = z.string().regex(/^[a-z][a-z0-9_]{0,47}$/, 'lowercase letters, digits and _');
const text = (max = 200) => z.string().min(1).max(max);
export const ICON_NAMES = [
  'search', 'plus', 'check', 'close', 'arrowUp', 'arrowDown', 'arrowRight', 'arrowLeft', 'minus', 'chevronDown', 'chevronRight', 'rotate', 'loader', 'alert', 'info',
  'fax', 'email', 'portal', 'phone', 'document', 'documents', 'clipboard', 'clipboardCheck', 'calendar', 'clock', 'person', 'people', 'building', 'hospital', 'clinician', 'medication',
  'delivery', 'package', 'receipt', 'money', 'percent', 'calculator', 'lineChart', 'barChart', 'checklist', 'inbox', 'flag', 'filter', 'download', 'upload', 'link', 'external', 'edit',
  'trash', 'copy', 'send', 'message', 'bell', 'shield', 'lock', 'bolt', 'agent', 'sparkles', 'pin', 'tag', 'star', 'eye', 'eyeOff', 'settings', 'more', 'grip', 'hash', 'timer',
  'done', 'failed', 'dot', 'warning', 'archive', 'bookmark', 'layers', 'activity', 'target', 'trendUp', 'trendDown',
] as const;
const icon = z.enum(ICON_NAMES);
const tone = z.enum(['done', 'waiting', 'blocked', 'info', 'neutral']);

// ---------- data: collections the app owns ----------
export const FieldType = z.enum(['text', 'longtext', 'number', 'money', 'percent', 'date', 'datetime', 'select', 'boolean', 'person', 'email', 'phone']);
export const FieldSchema = z.object({
  id,                                          // permanent: renaming the label never touches data
  label: text(80),
  type: FieldType,
  options: z.array(text(60)).max(30).optional(),            // for select
  tones: z.record(z.string(), tone).optional(),             // select value → status colour
  required: z.boolean().optional(),
  patientDetail: z.boolean().optional(),                    // name, DOB, member ID, diagnosis… (decision 3 labels)
  hint: z.string().max(160).optional(),
  sampleHint: z.string().max(120).optional(),               // guides OUR fake-data generator (never model-made rows)
}).strict();
export const CollectionSchema = z.object({
  id, label: text(80),
  fields: z.array(FieldSchema).min(1).max(80),
  sampleRows: z.number().int().min(0).max(60).default(12),
}).strict();

// ---------- where a piece gets its rows ----------
// An approved outside site (connections, locked "Internet access"): read through the builder's proxy as rows, named so
// formulas can use them as ctx.rows.<name>. Keys never appear here; the server adds them.
const site = z.string().regex(/^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/, 'a domain like api.example.com');
export const SourceSchema = z.union([
  z.object({ collection: id }).strict(),
  z.object({ query: id, params: z.record(z.string(), z.union([z.string(), z.number()])).optional() }).strict(),
  z.object({ site, path: z.string().regex(/^\/[^\s]{0,299}$/, 'a path starting with /'), name: id, params: z.record(z.string(), z.union([z.string(), z.number()])).optional() }).strict(),
]);
// A send to an admin-approved connection, only ever on a person's click (never on render or by a formula).
const send = z.object({ connection: id, fields: z.array(id).max(12).default([]), message: z.string().max(400).optional() }).strict();

// ---------- pieces (kit kinds); settings are kind-specific ----------
const base = {
  id,
  size: z.enum(['small', 'medium', 'large', 'full']),
  title: text(80).optional(),
  icon: icon.optional(),
  scope: z.string().max(60).optional(),        // "This week", "Today"
  hero: z.boolean().optional(),                // the ONE main piece
  status: z.string().max(200).optional(),      // a template sentence; {logic:name} placeholders
};
const column = z.object({ field: id, label: text(60).optional(), format: z.enum(['text', 'number', 'money', 'percent', 'date', 'datetime', 'person', 'status', 'bar', 'mono']).optional() }).strict();
const condition = z.object({ field: id, op: z.enum(['eq', 'neq', 'empty', 'notEmpty', 'before_today', 'after_today', 'lt', 'gt', 'older_than_days']), value: z.union([z.string(), z.number(), z.boolean()]).optional() }).strict();

export const PieceSchema = z.discriminatedUnion('kind', [
  z.object({ ...base, kind: z.literal('table'), source: SourceSchema, columns: z.array(column).min(1).max(12), searchable: z.boolean().optional(),
    sort: z.object({ field: id, dir: z.enum(['asc', 'desc']) }).strict().optional(), highlight: condition.optional(), editable: z.boolean().optional() }).strict(),
  z.object({ ...base, kind: z.literal('queue'), source: SourceSchema, titleField: id, subtitleField: id.optional(), metaFields: z.array(id).max(4).default([]),
    dueField: id.optional(), overdueWhen: condition.optional(),
    tabs: z.array(z.object({ label: text(40), where: condition.optional() }).strict()).max(5).optional(),
    actions: z.array(z.object({ label: text(40), key: z.string().regex(/^[a-z]$/).optional(), set: z.record(id, z.union([z.string(), z.number(), z.boolean()])).default({}), send: send.optional() }).strict()).max(4).default([]),
    detail: z.array(z.object({ title: text(40).optional(), fields: z.array(id).min(1).max(12) }).strict()).min(1).max(4) }).strict(),
  z.object({ ...base, kind: z.literal('list'), source: SourceSchema, where: condition.optional(), titleField: id, subtitleField: id.optional(), pillField: id.optional(), timeField: id.optional(),
    valueField: id.optional(), valueFormat: z.enum(['number', 'percent']).optional(), rowIcon: icon.optional() }).strict(),
  z.object({ ...base, kind: z.literal('detail'), source: SourceSchema, groups: z.array(z.object({ title: text(40).optional(), fields: z.array(id).min(1).max(16) }).strict()).min(1).max(6) }).strict(),
  z.object({ ...base, kind: z.literal('stats'), items: z.array(z.object({ label: text(80), logic: id, unit: z.string().max(12).optional(), digits: z.number().int().min(0).max(3).optional(), note: z.string().max(120).optional() }).strict()).min(1).max(4) }).strict(),
  z.object({ ...base, kind: z.literal('number'), label: text(80), logic: id, unit: z.string().max(12).optional(), digits: z.number().int().min(0).max(3).optional(), caption: z.string().max(120).optional() }).strict(),
  z.object({ ...base, kind: z.literal('chart'), chart: z.enum(['line', 'bar']), logic: id /* returns [{x, y, compare?}] */, unit: z.string().max(8).optional(),
    target: z.object({ value: z.number(), label: text(40) }).strict().optional(), legend: z.array(text(40)).max(2).optional() }).strict(),
  z.object({ ...base, kind: z.literal('form'), collection: id, shape: z.enum(['page', 'steps', 'tabs']), groups: z.array(z.object({ title: text(60), fields: z.array(id).min(1).max(16) }).strict()).min(1).max(10),
    submitLabel: text(40) }).strict(),
  z.object({ ...base, kind: z.literal('inputs'), fields: z.array(z.object({ id, label: text(60), type: z.enum(['number', 'money', 'percent', 'select', 'boolean']), initial: z.union([z.number(), z.string(), z.boolean()]),
    options: z.array(text(40)).optional(), hint: z.string().max(120).optional() }).strict()).min(1).max(12) }).strict(),
  z.object({ ...base, kind: z.literal('result'), logic: id, unit: z.string().max(24).optional(), digits: z.number().int().min(0).max(3).optional(),
    sentence: z.string().max(240).optional() /* may use {inputs.x} and {logic:name} */, assumptions: z.array(text(80)).max(6).optional() }).strict(),
  z.object({ ...base, kind: z.literal('checklist'), collection: id, labelField: id, doneField: id, subField: id.optional() }).strict(),
  z.object({ ...base, kind: z.literal('timeline'), source: SourceSchema, timeField: id, textField: id, pillField: id.optional() }).strict(),
  z.object({ ...base, kind: z.literal('text'), markdown: z.string().max(4000) }).strict(),
  z.object({ ...base, kind: z.literal('progress'), items: z.array(z.object({ label: text(80), logic: id /* returns {value, max} */ }).strict()).min(1).max(8) }).strict(),
  z.object({ ...base, kind: z.literal('button'), label: text(40), send, enabledWhen: id.optional() /* logic → boolean */ }).strict(),
  z.object({ ...base, kind: z.literal('custom'), purpose: text(240), minW: z.number().int().min(1).max(48).optional(), minH: z.number().int().min(1).max(64).optional() }).strict(),
]);
export type Piece = z.infer<typeof PieceSchema>;

export function pieceLogicIds(piece: Piece): string[] {
  if ('logic' in piece) return [piece.logic];
  if ('items' in piece) return piece.items.map(item => item.logic);
  if (piece.kind === 'button' && piece.enabledWhen) return [piece.enabledWhen];
  return [];
}

// ---------- logic: small named functions, written inside the JSON ----------
// The body is plain JavaScript returning a value. It receives one argument `ctx`:
//   ctx.inputs  (values of `inputs` pieces), ctx.rows.<collection or query id> (arrays), ctx.today (data clock, ISO).
//   ctx.days(from, to) and ctx.daysAgo(date) count signed calendar days between ISO dates.
// The plan writes 2–3 worked examples per formula BEFORE code (decision I-2); our checks run them.
export const LogicSchema = z.object({
  id,
  body: z.string().min(1).max(4000),
  returns: z.enum(['number', 'string', 'boolean', 'list', 'object']),
  examples: z.array(z.object({ ctx: z.record(z.string(), z.unknown()), expect: z.unknown(), tolerance: z.number().min(0).optional() }).strict()).max(3).default([]),
}).strict();

export const AppSpecSchema = z.object({
  schema: z.literal(SPEC_VERSION),
  title: text(80),
  subtitle: z.string().max(200).optional(),
  capabilities: CapabilitiesSchema,
  collections: z.array(CollectionSchema).max(10).default([]),
  pieces: z.array(PieceSchema).min(1).max(24),             // in READING ORDER
  logic: z.array(LogicSchema).max(40).default([]),
  custom: z.record(id, z.string().max(20_000)).default({}), // piece id → TSX, from separate calls
  layout: z.unknown().optional(),                           // the layout engine's Layout (positions, pinned flags)
  // The app brief (memory between edits): intent only, owned by the server, re-inserted on every save.
  brief: z.object({ purpose: z.array(z.string().max(240)).max(4).default([]), askedFor: z.array(z.string().max(200)).max(20).default([]), saidNoTo: z.array(z.string().max(200)).max(20).default([]) }).strict().default({ purpose: [], askedFor: [], saidNoTo: [] }),
}).strict();
export type AppSpec = z.infer<typeof AppSpecSchema>;

/** Cross-reference checks the schema can't express: every reference resolves (item 7 guard 2: never guessed). */
export function crossCheck(spec: AppSpec): string[] {
  const problems: string[] = [];
  const cols = new Map(spec.collections.map((c) => [c.id, new Set(c.fields.map((f) => f.id))]));
  const logic = new Set(spec.logic.map((l) => l.id));
  const pieceIds = new Set<string>();
  const queries = new Set(spec.capabilities.queries);
  const needCol = (c: string, where: string) => { if (!cols.has(c)) problems.push(`${where}: no collection "${c}"`); };
  const needField = (c: string | undefined, f: string | undefined, where: string) => { if (c && f && cols.has(c) && !cols.get(c)!.has(f)) problems.push(`${where}: collection "${c}" has no field "${f}"`); };
  const needLogic = (l: string, where: string) => { if (!logic.has(l)) problems.push(`${where}: no logic "${l}"`); };
  const srcCol = (s: z.infer<typeof SourceSchema>, where: string) => {
    if ('site' in s) { if (cols.has(s.name) || queries.has(s.name)) problems.push(`${where}: site source name "${s.name}" clashes with a collection or query`); return undefined; }
    if ('collection' in s) { needCol(s.collection, where); return s.collection; }
    if (!queries.has(s.query)) problems.push(`${where}: query "${s.query}" isn't declared in capabilities`);
    return undefined;
  };
  for (const p of spec.pieces) {
    const where = `piece "${p.id}"`;
    if (pieceIds.has(p.id)) problems.push(`${where}: duplicate id`);
    pieceIds.add(p.id);
    for (const id of pieceLogicIds(p)) needLogic(id, where);
    switch (p.kind) {
      case 'table': { const c = srcCol(p.source, where); p.columns.forEach((k) => needField(c, k.field, where)); break; }
      case 'queue': { p.actions.forEach((a) => { if (!Object.keys(a.set).length && !a.send) problems.push(`${where}: action "${a.label}" must set fields or send`); });
        const c = srcCol(p.source, where); [p.titleField, p.subtitleField, p.dueField, ...p.metaFields, ...p.detail.flatMap((g) => g.fields)].forEach((f) => needField(c, f, where)); break; }
      case 'list': { const c = srcCol(p.source, where); [p.titleField, p.subtitleField, p.pillField, p.timeField].forEach((f) => needField(c, f, where)); break; }
      case 'detail': { const c = srcCol(p.source, where); p.groups.flatMap((g) => g.fields).forEach((f) => needField(c, f, where)); break; }
      case 'timeline': { const c = srcCol(p.source, where); [p.timeField, p.textField, p.pillField].forEach((f) => needField(c, f, where)); break; }
      case 'form': { needCol(p.collection, where); p.groups.flatMap((g) => g.fields).forEach((f) => needField(p.collection, f, where)); break; }
      case 'checklist': { needCol(p.collection, where); [p.labelField, p.doneField, p.subField].forEach((f) => needField(p.collection, f, where)); break; }
      case 'custom': if (!spec.custom[p.id]) problems.push(`${where}: custom piece has no code yet`); break;
    }
  }
  for (const c of spec.collections) if (!spec.capabilities.collections.includes(c.id)) problems.push(`collection "${c.id}" isn't declared in capabilities`);
  if (spec.pieces.filter((p) => p.hero).length > 1) problems.push('only one piece can be the main (hero) piece');
  return problems;
}
