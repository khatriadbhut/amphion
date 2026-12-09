import { z } from 'zod';
import { CollectionSchema } from '../../shared/app-spec.js';
import { BuildPieceSchema, BuildSchema, EditOpSchema, EditSchema, KeeperSchema, PlanSchema } from './contract.js';

/** Reviewed exact-entry aliases for settings. */
export interface AliasFix { where: string; before: string; after: string; rule: string }
const settingNames: Record<string, string> = { colums: 'columns' };
const enums: Record<string, Record<string, string>> = {
  size: { Large: 'large', Small: 'small', Medium: 'medium', Full: 'full' },
  icon: { 'bar-chart': 'barChart', 'line-chart': 'lineChart' },
  key: { R: 'r' },
};
export function applyAliases(input: unknown): { value: unknown; fixes: AliasFix[] } {
  const fixes: AliasFix[] = [];
  const walk = (v: unknown, path: string[], piece = false): unknown => {
    if (Array.isArray(v)) return v.map((x, i) => walk(x, [...path, String(i)], piece));
    if (!v || typeof v !== 'object') return v;
    const out: Record<string, unknown> = Object.create(null);
    const obj = v as Record<string, unknown>;
    const inPiece = piece || typeof obj.kind === 'string';
    for (const [key, original] of Object.entries(obj)) {
      const renamed = inPiece ? settingNames[key] ?? key : key;
      if (renamed !== key && renamed in obj) { out[key] = original; continue; }
      if (renamed !== key) fixes.push({ where: [...path, key].join('.'), before: key, after: renamed, rule: 'setting spelling' });
      const replacement = inPiece && typeof original === 'string' ? enums[key]?.[original] : undefined;
      if (replacement) fixes.push({ where: [...path, renamed].join('.'), before: original as string, after: replacement, rule: 'exact enum/icon alias' });
      // Free-form code, query params, and field/row maps must remain byte-for-byte intact.
      out[renamed] = ['params', 'set', 'custom', 'examples', 'ctx', 'expect'].includes(key) ? original
        : replacement ?? walk(original, [...path, renamed], inPiece);
    }
    return out;
  };
  return { value: walk(input, []), fixes };
}

// Allowlist of display-only string paths with a schema .max(). The matched schema supplies each limit.
// Intent-filter inputs, collection field labels used by the sample generator, select values,
// connection messages, code, data and identifiers are outside this list.
const displayFields = {
  plan: ['guesses.*', 'questions.*.header', 'questions.*.question', 'questions.*.options.*.label',
    'questions.*.options.*.description', 'outline.*.does'],
  planCustom: ['*.purpose'],
  build: ['title', 'subtitle'],
  collection: ['label', 'fields.*.hint'],
  piece: ['title', 'scope', 'status', 'columns.*.label', 'tabs.*.label', 'actions.*.label',
    'detail.*.title', 'groups.*.title', 'items.*.label', 'items.*.unit', 'items.*.note',
    'label', 'unit', 'caption', 'target.label', 'legend.*', 'submitLabel', 'fields.*.label',
    'fields.*.hint', 'sentence', 'assumptions.*', 'markdown', 'purpose'],
  edit: ['custom.*.purpose'],
  editOp: ['title', 'subtitle'],
  keeper: ['ask'],
} as const;
const replyFields = {
  plan: ['understood', 'decline.reason', 'decline.alternative'],
  build: ['note'],
  edit: ['note', 'decline.reason', 'decline.alternative'],
} as const;

// Only layout dimensions belong here. Numeric settings such as digits and chart targets are meaningful as written.
const layoutHints = ['minW', 'minH'] as const;

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function shorten(text: string, max: number): string {
  const trimmed = text.trimStart();
  const prefix = trimmed.slice(0, max).replace(/[\uD800-\uDBFF]$/u, '');
  if (trimmed.length <= max || /\s/u.test(trimmed[prefix.length] ?? '')) return prefix.trimEnd();
  const wholeWords = prefix.replace(/\s+\S*$/u, '');
  return wholeWords || prefix; // A single word wider than the field still needs to fit.
}

const sentences = new Intl.Segmenter('en', { granularity: 'sentence' });
function shortenReply(text: string, max: number): string {
  const trimmed = text.trim();
  if (trimmed.length <= max) return trimmed;
  let end = 0;
  for (const { segment, index } of sentences.segment(trimmed)) {
    const sentence = segment.trimEnd();
    if (index + sentence.length > max) break;
    if (/[.!?]["'”’)\]]*$/u.test(sentence)) end = index + sentence.length;
  }
  return end ? trimmed.slice(0, end) : `${shorten(trimmed, max - 1)}…`;
}

function clipFields(value: unknown, schema: z.core.$ZodType, paths: readonly string[], prefix: string, fixes: AliasFix[], mode: 'display' | 'reply' = 'display') {
  const clip = (value: unknown, schema: z.core.$ZodType, [key, ...rest]: string[], where: string): unknown => {
    while (schema instanceof z.ZodOptional || schema instanceof z.ZodDefault) schema = schema.unwrap();
    if (key === undefined) {
      if (typeof value !== 'string' || !(schema instanceof z.ZodString) || schema.maxLength === null || value.length <= schema.maxLength) return value;
      const after = mode === 'reply' ? shortenReply(value, schema.maxLength) : shorten(value, schema.maxLength);
      // Keep whole template references so shortening cannot hide a missing logic or input id.
      const references = /\{(?:logic:|inputs\.)[^{}]+\}/g;
      if (mode === 'display' && value.match(references)?.length !== after.match(references)?.length) return value;
      fixes.push({ where, before: value, after, rule: 'display length' });
      return after;
    }
    if (key === '*' && Array.isArray(value) && schema instanceof z.ZodArray) {
      return value.map((item, i) => clip(item, schema.element, rest, `${where}.${i}`));
    }
    if (record(value) && Object.hasOwn(value, key) && schema instanceof z.ZodObject && schema.shape[key]) {
      value[key] = clip(value[key], schema.shape[key], rest, where ? `${where}.${key}` : key);
    }
    return value;
  };
  for (const path of paths) clip(value, schema, path.split('.'), prefix);
}

function mergeSampleBatches(answer: Record<string, unknown>, fixes: AliasFix[]) {
  if (!Array.isArray(answer.sample)) return;
  const batches = new Map<string, { index: number; count: number; batch: { collection: string; rows: unknown[]; provided?: boolean } }>();
  answer.sample = answer.sample.flatMap((batch, index) => {
    if (!record(batch) || typeof batch.collection !== 'string' || !Array.isArray(batch.rows)
      || (batch.provided !== undefined && typeof batch.provided !== 'boolean')
      || Object.keys(batch).some(key => !['collection', 'rows', 'provided'].includes(key))) return [batch];
    const provided = batch.provided === true;
    const first = batches.get(batch.collection);
    if (!first) {
      const copy = { ...batch, collection: batch.collection, rows: [...batch.rows],
        ...(typeof batch.provided === 'boolean' ? { provided: batch.provided } : {}) };
      batches.set(batch.collection, { index, count: 1, batch: copy });
      return [copy];
    }
    first.count++;
    if (provided && !first.batch.provided) first.batch.rows.length = 0;
    if (provided || !first.batch.provided) first.batch.rows = first.batch.rows.concat(batch.rows);
    first.batch.provided ||= provided;
    return [];
  });
  for (const [collection, batch] of batches) {
    if (batch.count === 1) continue;
    fixes.push({ where: `sample.${batch.index}`, before: `${batch.count} batches for ${collection}`, after: collection, rule: 'merged sample batches' });
  }
}

const pieceId = PlanSchema.shape.hero.unwrap();
function optionalPieceReference(object: Record<string, unknown>, key: string, ids: ReadonlySet<unknown>, where: string, fixes: AliasFix[]) {
  if (!Object.hasOwn(object, key)) return;
  const before = object[key];
  if (pieceId.safeParse(before).success && ids.has(before)) return;
  // Match the app id convention (lowercase_with_underscores) without changing any declared id.
  const slug = typeof before === 'string' ? before.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_') : '';
  const after = pieceId.safeParse(slug).success && ids.has(slug) ? slug : '';
  if (after) object[key] = after;
  else delete object[key];
  fixes.push({ where, before: typeof before === 'string' ? before : JSON.stringify(before) ?? String(before), after,
    rule: after ? 'optional reference slug' : 'dropped invalid optional reference' });
}

function normalizeDecline(answer: Record<string, unknown>, work: unknown, fixes: AliasFix[]) {
  if (!Object.hasOwn(answer, 'decline')) return;
  const decline = answer.decline;
  const reason = record(decline) ? decline.reason : undefined;
  if (!(Array.isArray(work) && work.length) && !(typeof reason === 'string' && !reason.trim())) return;
  delete answer.decline;
  fixes.push({ where: 'decline', before: typeof reason === 'string' ? reason : JSON.stringify(decline) ?? String(decline),
    after: '', rule: 'decline with work' });
}

function normalizePlanCustom(plan: Record<string, unknown>, fixes: AliasFix[]) {
  if (!Array.isArray(plan.outline) || !Array.isArray(plan.custom)) return;

  const outline = new Map<string, unknown>();
  for (const piece of plan.outline) {
    if (record(piece) && piece.kind === 'custom' && typeof piece.id === 'string') outline.set(piece.id, piece.does);
  }

  const custom = new Map<string, Record<string, unknown>>();
  const rule = 'plan custom from outline';
  for (const piece of plan.custom) {
    let dropped = piece;
    if (record(piece) && typeof piece.id === 'string' && outline.has(piece.id)) {
      const existing = custom.get(piece.id);
      if (!existing || (typeof existing.purpose !== 'string' && typeof piece.purpose === 'string')) {
        custom.set(piece.id, { ...piece });
        if (!existing) continue;
        dropped = existing;
      }
    }
    fixes.push({ where: 'custom', before: JSON.stringify(dropped) ?? String(dropped), after: '', rule });
  }
  for (const [id, does] of outline) {
    const before = custom.get(id);
    if (typeof before?.purpose === 'string') continue;
    const after = { ...before, id, purpose: does };
    custom.set(id, after);
    fixes.push({ where: 'custom', before: before ? JSON.stringify(before) : '', after: JSON.stringify(after), rule });
  }
  plan.custom = [...custom.values()];
}

export function normalizeAnswer(input: unknown, schema: z.ZodType, existingPieceIds: readonly string[]) {
  const { value, fixes } = applyAliases(input);
  if (!record(value)) return { value, fixes };
  const normalizePiece = (piece: unknown, where: string, inEdit = false) => {
    if (!record(piece)) return;
    const branch = BuildPieceSchema.options.find(option => option.shape.kind.value === piece.kind);
    if (!branch) return;
    clipFields(piece, branch, displayFields.piece, where, fixes);
    const shape: z.ZodRawShape = branch.shape;
    for (const key of layoutHints) {
      const before = piece[key];
      let hint = shape[key];
      if (hint instanceof z.ZodOptional) hint = hint.unwrap();
      if (typeof before !== 'number' || !Number.isFinite(before) || !(hint instanceof z.ZodNumber)) continue;
      const after = Math.max(hint.minValue ?? -Infinity, Math.min(hint.maxValue ?? Infinity, before));
      if (before === after) continue;
      piece[key] = after;
      fixes.push({ where: `${where}.${key}`, before: String(before), after: String(after), rule: 'layout hint clamp' });
    }
    if (inEdit && piece.kind === 'custom' && !Object.hasOwn(piece, 'purpose') && branch.shape.title.safeParse(piece.title).success) {
      const title = piece.title as string;
      piece.purpose = title;
      fixes.push({ where: `${where}.purpose`, before: '', after: title, rule: 'custom purpose from title' });
    }
  };
  if (schema === PlanSchema) {
    normalizeDecline(value, value.outline, fixes);
    clipFields(value, PlanSchema, displayFields.plan, '', fixes);
    clipFields(value, PlanSchema, replyFields.plan, '', fixes, 'reply');
    normalizePlanCustom(value, fixes);
    clipFields(value.custom, PlanSchema.shape.custom, displayFields.planCustom, 'custom', fixes);
    const ids = new Set(Array.isArray(value.outline) ? value.outline.filter(record).map(piece => piece.id) : []);
    optionalPieceReference(value, 'hero', ids, 'hero', fixes);
  } else if (schema === BuildSchema) {
    clipFields(value, BuildSchema, displayFields.build, '', fixes);
    clipFields(value, BuildSchema, replyFields.build, '', fixes, 'reply');
    mergeSampleBatches(value, fixes);
    if (Array.isArray(value.pieces)) value.pieces.forEach((piece, i) => normalizePiece(piece, `pieces.${i}`));
    if (Array.isArray(value.collections)) value.collections.forEach((collection, i) => clipFields(collection, CollectionSchema, displayFields.collection, `collections.${i}`, fixes));
  } else if (schema === EditSchema) {
    normalizeDecline(value, value.ops, fixes);
    clipFields(value, EditSchema, displayFields.edit, '', fixes);
    clipFields(value, EditSchema, replyFields.edit, '', fixes, 'reply');
    const ids = new Set(existingPieceIds);
    if (Array.isArray(value.ops)) value.ops.forEach((op, i) => {
      if (!record(op)) return;
      const where = `ops.${i}`;
      const branch = EditOpSchema.options.find(option => option.shape.op.value === op.op);
      if (!branch) return;
      clipFields(op, branch, displayFields.editOp, where, fixes);
      const normalizeJson = (key: string, normalize: (value: unknown, where: string) => void) => {
        if (typeof op[key] !== 'string') return;
        let decoded: unknown;
        try { decoded = JSON.parse(op[key]); } catch { return; } // The edit schema reports malformed JSON.
        const before = fixes.length;
        normalize(decoded, `${where}.${key}`);
        if (fixes.length !== before) op[key] = JSON.stringify(decoded);
        return decoded;
      };
      if (op.op === 'add_piece' || op.op === 'replace_piece') {
        const piece = normalizeJson('piece', (piece, path) => normalizePiece(piece, path, true));
        if (op.op === 'add_piece' && record(piece) && typeof piece.id === 'string') ids.add(piece.id);
      }
      if (op.op === 'set_collection') normalizeJson('collection', (collection, path) => clipFields(collection, CollectionSchema, displayFields.collection, path, fixes));
      if (op.op === 'remove_piece' && typeof op.id === 'string') ids.delete(op.id);
      // For a relative placement, of is required by applyEdit even though the wire schema makes it optional.
      if ((op.op === 'add_piece' || op.op === 'move_piece') && record(op.at) && op.at.position === 'top') {
        optionalPieceReference(op.at, 'of', ids, `${where}.at.of`, fixes);
      }
    });
  } else if (schema === KeeperSchema) clipFields(value, KeeperSchema, displayFields.keeper, '', fixes);
  return { value, fixes };
}
