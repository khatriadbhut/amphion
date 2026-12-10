// The harness's answer contracts (locked item 5 + item 6 "strict reading"). One Zod source per answer:
//   • the STRICT schema is what our code accepts (every length, pattern and reference),
//   • geminiSchema() derives the LIGHT schema Gemini is held to (structure, kinds, allowed values),
//     because the full one is "too many states" for Gemini (measured 2026-12-06).
// Free-form values (worked examples, query params) travel as JSON strings so the light schema stays closed.

import { z } from 'zod';
import { CollectionSchema, FieldSchema, LogicSchema, PieceSchema, AppSpecSchema } from '../../shared/app-spec.js';

const id = z.string().regex(/^[a-z][a-z0-9_]{0,47}$/);
const line = (max = 200) => z.string().min(1).max(max);
const replyLimit = 400;
const json = z.string().max(4000); // a JSON value encoded as a string; parsed and checked by our code
const decline = z.object({ reason: line(replyLimit), alternative: z.string().max(replyLimit).optional() }).strict().optional()
  .describe('Leave decline out entirely unless you refuse; never fill it to say you are not declining. If refusing, give a reason and a safe alternative when available.');

// ---------------------------------------------------------------- plan (Flash, first pass)
// Settles everything the build must not invent: what the app is, the questions worth asking,
// the reading order, which data it uses, and 2–3 worked examples per formula (decision I-2).
export const PlanSchema = z.object({
  /** "I'll build: …" — one plain sentence shown to the person. */
  understood: line(replyLimit),
  /** The things every app needs (start questions principle). The SERVER copies these into the brief. */
  brief: z.object({
    purpose: line(240),
    keepsData: z.boolean(),
    source: z.enum(['own_records', 'company_data', 'typed_in_numbers', 'mixed']),
    whoSees: z.enum(['harmony', 'prospects']),
    outcome: line(200),
  }).strict(),
  /** Short guesses the person can see (and correct) instead of being asked. */
  guesses: z.array(line(240)).max(5), // shown to the person; the rules ask for under 15 words
  /** Everything uncertain AND hard to change later, asked in ONE round (the user, 10 Dec: ask it all at once,
   *  the way Claude Code asks). Each option has a short label and a one-line meaning; the UI adds "Something else". */
  questions: z.array(z.object({
    id,
    header: line(16).describe('One or two words naming the topic, sentence case, e.g. "Audience" or "History".'),
    question: line(160).describe('Asked the way a colleague asks in chat: short, direct, second person. No restating the request.'),
    options: z.array(z.object({
      label: line(40).describe('The answer in 1 to 4 words.'),
      description: line(100).describe('One plain line: what choosing this means for the app.'),
    }).strict()).min(2).max(4),
    guess: z.number().int().min(0).max(3),
  }).strict()).max(4),
  /** Pieces in reading order. The build fills in settings; it may not add pieces the plan lacks.
   *  May be empty when asking for answers before planning, or when declining. */
  outline: z.array(z.object({
    id,
    kind: z.enum(['table', 'queue', 'list', 'detail', 'stats', 'number', 'chart', 'form', 'inputs', 'result', 'checklist', 'timeline', 'text', 'progress', 'button', 'custom']),
    size: z.enum(['small', 'medium', 'large', 'full']),
    does: line(160),
  }).strict()).max(24),
  hero: id.optional(),
  /** Company queries it reads (catalogue names only). */
  queries: z.array(id).max(6),
  /** Form shape, only when a form is in the outline. */
  formShape: z.enum(['page', 'steps', 'tabs']).optional(),
  /** Every formula, in plain words, with 2–3 worked examples written BEFORE any code. */
  formulas: z.array(z.object({
    id,
    inPlainWords: line(240),
    examples: z.array(z.object({ ctx: json, expect: json, tolerance: z.number().min(0).optional() }).strict()).max(3),
  }).strict()).max(20),
  /** Custom pieces (no kit piece fits), each written in its own small call. */
  custom: z.array(z.object({ id, purpose: line(240) }).strict()).max(3),
  dataShape: z.object({
    collections: z.array(z.object({
      id, fields: z.array(FieldSchema.pick({ id: true, type: true, options: true })).min(1).max(80),
    }).strict()).max(10),
    inputs: z.array(id).max(24 * 12),
  }).strict().optional().describe('Data shared by the build and custom writers. Include the collection and field IDs, types, and select options the custom pieces read, plus any calculator input IDs they use. Include empty arrays for unused sources. Omit when no custom piece needs either source.'),
  decline,
}).strict().refine((p) => p.decline || p.outline.length > 0 || p.questions.length > 0,
  { message: 'outline: list at least one piece, ask a question, or set decline', path: ['outline'] });
export type Plan = z.infer<typeof PlanSchema>;

// ---------------------------------------------------------------- build (Flash)
// The app minus what the server owns: capabilities (derived, never self-granted), layout (engine),
// brief (server), custom code (separate calls) and logic examples (owned by the plan and preview checks).
// Titles are REQUIRED here, on EVERY kind (tuning run 1 left every piece untitled). Every branch must require the
// same shared fields: Gemini writes fields in schema order and commits to a branch as it goes, so when only stats
// had an optional title, a skipped title forced a table into an empty stats piece (run 3). Moving `kind` first
// instead was measured "too many states". A stats strip's title is simply not shown.
const titledPieces = PieceSchema.options.map((o) => o.extend({ title: line(80) }));
export const BuildPieceSchema = z.discriminatedUnion('kind', titledPieces as unknown as [typeof titledPieces[number], ...typeof titledPieces]);
const seedRows = z.array(z.string().max(2000)).max(2000)
  .describe('Each row is a JSON object encoded as a string, with the collection field ids as keys.');
export const BuildSchema = AppSpecSchema.omit({ custom: true, layout: true, brief: true, capabilities: true, logic: true, pieces: true }).extend({
  pieces: z.array(BuildPieceSchema).min(1).max(24),
  logic: z.array(LogicSchema.omit({ examples: true })).max(40),
  note: line(replyLimit).optional().describe('A short reply for the person. If you used sample rows in place of their unavailable data, say the rows are made up and invite them to paste theirs.'),
  /** Coherent example rows per collection (item 6 AMENDED): each row a JSON object string. Used only through
   *  guardSeedRows(): patient and person fields are overwritten by our generator, text is scanned. */
  sample: z.array(z.object({ collection: id, rows: seedRows,
    provided: z.boolean().optional().describe('True when the person supplied the rows or values. Preserve their order and duplicates.'),
  }).strict()).max(10),
}).strict();
export type Build = z.infer<typeof BuildSchema>;

// ---------------------------------------------------------------- custom piece (Flash, one per piece)
export const CustomPieceSchema = z.object({
  /** TSX defining `function Piece(props)`; no imports; the kit is available as K.* */
  code: z.string().min(1).max(20_000),
}).strict();

// ---------------------------------------------------------------- edit (Flash)
// Pieces and layout change through structured operations; logic and custom code through exact
// find-and-replace inside one named function or piece (locked item 7). Applied atomically.
const where = z.object({ position: z.enum(['before', 'after', 'beside', 'above', 'below', 'top']), of: id.optional() }).strict();
// A whole piece or collection travels as a JSON STRING inside an edit: nesting the full piece union in every op was
// measured "too many states" for Gemini (2026-12-07). The strict layer parses the string and validates it fully.
function jsonOf<T extends z.ZodType>(schema: T, what: string, description: string) {
  return z.string().min(2).max(20_000).describe(description).transform((text, ctx): z.infer<T> => {
    let value: unknown;
    try { value = JSON.parse(text); } catch { ctx.addIssue({ code: 'custom', message: `${what} is not valid JSON` }); return z.NEVER; }
    try { return schema.parse(value); }
    catch (e) {
      if (!(e instanceof z.ZodError)) throw e;
      for (const i of e.issues.slice(0, 6)) ctx.addIssue({ code: 'custom', path: i.path, message: i.message });
      return z.NEVER;
    }
  });
}
const editPiece = jsonOf(BuildPieceSchema, 'piece',
  'A JSON-encoded piece object. Include id, kind, size, title, and every required setting for the kind. For kind custom, purpose is required inside this object, even when it also appears in the custom writer list.');
export const EditOpSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('add_piece'), piece: editPiece, at: where }).strict(),
  z.object({ op: z.literal('replace_piece'), piece: editPiece }).strict(),   // same id, new settings
  z.object({ op: z.literal('remove_piece'), id }).strict(),
  z.object({ op: z.literal('move_piece'), id, at: where }).strict(),
  z.object({ op: z.literal('resize_piece'), id, size: z.enum(['small', 'medium', 'large', 'full']) }).strict(),
  z.object({ op: z.literal('set_collection'), collection: jsonOf(CollectionSchema, 'collection', 'A JSON-encoded collection object with permanent field ids.') }).strict(),
  z.object({ op: z.literal('set_rows'), collection: id, rows: seedRows }).strict(),
  z.object({ op: z.literal('add_rows'), collection: id, rows: seedRows }).strict(), // appends; existing draft rows stay
  z.object({ op: z.literal('add_logic'), logic: LogicSchema.omit({ examples: true }) }).strict(),
  z.object({ op: z.literal('remove_logic'), id }).strict(),
  z.object({ op: z.literal('set_title'), title: line(80), subtitle: z.string().max(200).optional() }).strict(),
]);
export const EditSchema = z.object({
  ops: z.array(EditOpSchema).max(20),
  code: z.array(z.object({ in: z.enum(['logic', 'custom']), id, find: z.string().min(1).max(4000), replace: z.string().max(4000) }).strict()).max(12),
  /** New custom pieces this change needs (written by their own calls). */
  custom: z.array(z.object({ id, purpose: line(240) }).strict()).max(3)
    .describe('Separate writer instructions for new custom pieces. Include the same id and purpose in the JSON-encoded piece.'),
  /** What changed, in plain words: becomes the version note. */
  note: line(replyLimit),
  /** Set when the request conflicts with the brief; the context keeper fixes the brief next time. */
  briefMismatch: z.string().max(240).optional(),
  decline,
}).strict();
export type Edit = z.infer<typeof EditSchema>;

// ---------------------------------------------------------------- context keeper (Flash-Lite, first on every message)
export const KeeperSchema = z.object({
  type: z.enum(['new', 'repeat', 'preference', 'question', 'undo']),
  /** Indexes of earlier exchanges this message repeats, and how many similar attempts so far. */
  repeats: z.array(z.number().int().min(0)).max(10),
  attempts: z.number().int().min(0).max(20),
  /** Brief changes; the SERVER applies them. Intent only: no patient or staff names. */
  brief: z.array(z.object({
    op: z.enum(['add', 'replace', 'remove']),
    list: z.enum(['purpose', 'askedFor', 'saidNoTo']),
    line: z.string().max(200).optional(),
    old: z.string().max(200).optional(),
  }).strict()).max(8),
  /** Which earlier exchanges Flash should see (default: the last 2; up to ~5 on repeats). */
  show: z.array(z.number().int().min(0)).max(6),
  note: z.string().max(300),
  /** One short question for missing replacement rows, or on the third similar attempt. */
  ask: z.string().max(200).optional(),
}).strict();
export type Keeper = z.infer<typeof KeeperSchema>;

// ---------------------------------------------------------------- the light schema for Gemini
const DROP = new Set(['$schema', 'pattern', 'maxLength', 'minLength', 'minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum',
  'maxItems', 'minItems', 'default', 'propertyNames', 'format']);
function lighten(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(lighten);
  if (!v || typeof v !== 'object') return v;
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v)) {
    if (DROP.has(k)) continue;
    if (k === 'const') out.enum = [x];            // Gemini ignored const (invented piece kinds); a one-value enum is enforced
    else if (k === 'oneOf') out.anyOf = lighten(x);
    else out[k] = lighten(x);
  }
  return out;
}
/** The schema Gemini is held to, derived from the strict one. Our strict parse still runs afterwards. */
export function geminiSchema(schema: z.ZodType): Record<string, unknown> {
  return lighten(z.toJSONSchema(schema, { target: 'draft-2020-12', io: 'input', unrepresentable: 'any' })) as Record<string, unknown>;
}
