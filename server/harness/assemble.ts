import { AppSpecSchema, crossCheck, pieceLogicIds, type AppSpec, type Piece } from '../../shared/app-spec.js';
import { layoutForPieces } from '../../shared/layout/for-spec.js';
import { validate, type Layout } from '../../shared/layout/index.js';
import { QUERIES } from '../company/queries.js';
import { generateSource, SpecError } from '../apps/generator.js';
import { checkSpecCode } from '../apps/checks.js';
import { compileApp } from '../apps/compile.js';
import type { Build, Plan } from './contract.js';
import type { AliasFix } from './aliases.js';

const KNOWN_QUERIES = new Set(QUERIES.map(q => q.name));
const LOGIC_ROW_REF = /\bctx\.rows(?:\.([a-z][a-z0-9_]*)|\[['"]([a-z][a-z0-9_]*)['"]\])/g;

export function capabilitiesFor(collections: AppSpec['collections'], pieces: Piece[], logic: { body: string }[] = []): AppSpec['capabilities'] {
  const collectionIds = new Set(collections.map(c => c.id));
  const pieceQueries = pieces.flatMap(p => 'source' in p && 'query' in p.source ? [p.source.query] : []);
  const unknown = [...new Set(pieceQueries)].filter(q => !KNOWN_QUERIES.has(q));
  if (unknown.length) throw new SpecError(unknown.map(q => `source.query "${q}": unknown company query; use a name from the catalogue`));
  const logicQueries = logic.flatMap(l => [...l.body.matchAll(LOGIC_ROW_REF)].map(m => m[1] ?? m[2]).filter(q => KNOWN_QUERIES.has(q) && !collectionIds.has(q)));
  const queries = [...new Set([...pieceQueries, ...logicQueries])];
  // sites and connections come only from what pieces actually use (a site source; a send on a click), never from the
  // model; whether each is approved is enforced by the bridge at run time and turned into admin requests at Publish
  const sites = [...new Set(pieces.flatMap(p => 'source' in p && 'site' in p.source ? [p.source.site] : []))];
  const connections = [...new Set(pieces.flatMap(p => p.kind === 'button' ? [p.send.connection] : p.kind === 'queue' ? p.actions.flatMap(a => a.send ? [a.send.connection] : []) : []))];
  return { collections: collections.map(c => c.id), queries, actions: [], connections, ...(sites.length ? { sites } : {}), files: false };
}
function templateLogicIds(piece: Piece): string[] {
  const texts = [piece.status];
  if (piece.kind === 'result') texts.push(piece.sentence, ...piece.assumptions ?? []);
  if (piece.kind === 'button') texts.push(piece.send.message);
  return texts.flatMap(text => [...(text ?? '').matchAll(/\{logic:([a-z][a-z0-9_]*)\}/g)].map(match => match[1]));
}
export function fromBuild(build: Build, plan: Plan, customCode: Record<string, string>, fixes?: AliasFix[]): AppSpec {
  const { sample: _sample, note: _note, ...app } = build;
  const problems: string[] = [];
  const record = (where: string, id: string, keep: boolean, rule: string) => {
    if (fixes && !fixes.some(fix => fix.where === where && fix.before === id && fix.rule === rule)) {
      fixes.push({ where, before: id, after: keep ? id : '', rule });
    }
  };
  const outlined = new Set(plan.outline.map(piece => piece.id));
  const pieces = build.pieces.filter((piece, i) => {
    if (outlined.has(piece.id)) return true;
    record(`pieces.${i}`, piece.id, false, 'dropped piece outside plan outline');
    return false;
  });
  if (pieces.length !== plan.outline.length || pieces.some((p, i) => p.id !== plan.outline[i]?.id || p.kind !== plan.outline[i]?.kind)) {
    problems.push('pieces: restore the plan outline with the same ids, kinds and reading order');
  }
  if (plan.dataShape) {
    for (const planned of plan.dataShape.collections) {
      const collection = build.collections.find(c => c.id === planned.id);
      if (!collection) { problems.push(`collections: restore planned collection "${planned.id}" for custom pieces`); continue; }
      for (const field of planned.fields) {
        const actual = collection.fields.find(f => f.id === field.id);
        if (actual?.type !== field.type || (field.options && JSON.stringify(actual.options) !== JSON.stringify(field.options))) {
          problems.push(`collection "${planned.id}" field "${field.id}": restore the field ID, type and select options in the plan's dataShape`);
        }
      }
    }
    const inputs = new Set(pieces.flatMap(p => p.kind === 'inputs' ? p.fields.map(f => f.id) : []));
    for (const input of plan.dataShape.inputs) if (!inputs.has(input)) problems.push(`inputs: restore planned input "${input}" for custom pieces`);
  }
  const references = new Set(pieces.flatMap(p => [...pieceLogicIds(p), ...templateLogicIds(p)]));
  const logic = build.logic.flatMap((l, i) => {
    const formula = plan.formulas.find(f => f.id === l.id);
    if (!formula) {
      const keep = references.has(l.id);
      record(`logic.${i}`, l.id, keep, keep ? 'accepted referenced unplanned logic' : 'dropped unreferenced unplanned logic');
      if (!keep) return [];
    }
    const examples = (formula?.examples ?? []).flatMap((e, i) => {
      try { return [{ ...e, ctx: JSON.parse(e.ctx), expect: JSON.parse(e.expect) }]; }
      catch { problems.push(`plan.formulas.${l.id}.examples.${i}: ctx and expect must be valid JSON`); return []; }
    });
    return [{ ...l, examples }];
  });
  for (const f of plan.formulas) if (!build.logic.some(l => l.id === f.id)) problems.push(`logic: implement planned formula "${f.id}"`);
  if (problems.length) throw new SpecError(problems);
  return AppSpecSchema.parse({ ...app, pieces, logic, custom: customCode,
    capabilities: capabilitiesFor(build.collections, pieces, logic), layout: layoutForPieces(pieces),
    brief: { purpose: [plan.brief.purpose], askedFor: [plan.understood.slice(0, 200)], saidNoTo: [] } });
}
export interface Checked { spec?: AppSpec; source?: string; bundle?: string; problems: string[] }
export async function checkAll(input: unknown, known?: { connections: Set<string> }): Promise<Checked> {
  const parsed = AppSpecSchema.safeParse(input);
  if (!parsed.success) return { problems: parsed.error.issues.map(i => `${i.path.join('.')}: ${i.message}`) };
  const spec = parsed.data;
  const problems = crossCheck(spec);
  try {
    const expected = capabilitiesFor(spec.collections, spec.pieces, spec.logic);
    for (const k of ['collections', 'queries', 'actions', 'connections'] as const) {
      if (JSON.stringify([...spec.capabilities[k]].sort()) !== JSON.stringify([...expected[k]].sort())) problems.push(`capabilities.${k}: must be derived from the app's own collections and piece sources; do not grant extra capabilities`);
    }
    if (spec.capabilities.files) problems.push('capabilities.files: file access is not available');
    // a send must name a connection an admin set up (fixed destinations); unknown sites are fine in a draft and
    // become admin requests at Publish, but a made-up connection can never work, so the model must remove it
    if (known) for (const c of spec.capabilities.connections) if (!known.connections.has(c)) problems.push(`send connection "${c}": no such approved connection; remove the send, or decline and say an admin needs to add it`);
  } catch (e) { problems.push(...(e as SpecError).problems); }
  const unique = (ids: string[], where: string) => {
    const seen = new Set<string>();
    for (const id of ids) { if (seen.has(id)) problems.push(`${where} "${id}": duplicate id; give every entry a permanent unique id`); seen.add(id); }
  };
  unique(spec.collections.map(c => c.id), 'collection'); unique(spec.logic.map(l => l.id), 'logic');
  for (const c of spec.collections) unique(c.fields.map(f => f.id), `collection "${c.id}" field`);
  unique(spec.pieces.flatMap(p => p.kind === 'inputs' ? p.fields.map(f => f.id) : []), 'input field');
  const logic = new Set(spec.logic.map(l => l.id));
  for (const p of spec.pieces) {
    for (const id of templateLogicIds(p)) {
      if (!logic.has(id)) problems.push(`piece "${p.id}": template references missing logic "${id}"; restore the function or remove the placeholder`);
    }
    const collection = 'collection' in p ? p.collection : 'source' in p && 'collection' in p.source ? p.source.collection : undefined;
    const fields = collection ? spec.collections.find(c => c.id === collection)?.fields.map(f => f.id)
      : 'source' in p && 'query' in p.source ? QUERIES.find(q => q.name === ('source' in p && 'query' in p.source ? p.source.query : ''))?.columns.map(c => c.name) : undefined;
    const refs: string[] = [];
    if (p.kind === 'table') refs.push(...p.columns.map(c => c.field));
    if (p.kind === 'queue') refs.push(p.titleField, ...[p.subtitleField, p.dueField].filter((f): f is string => !!f), ...p.metaFields, ...p.detail.flatMap(g => g.fields));
    if (p.kind === 'list') refs.push(...[p.titleField, p.subtitleField, p.pillField, p.timeField].filter((f): f is string => !!f));
    if (p.kind === 'detail') refs.push(...p.groups.flatMap(g => g.fields));
    if (p.kind === 'timeline') refs.push(...[p.timeField, p.textField, p.pillField].filter((f): f is string => !!f));
    if ('sort' in p && p.sort) refs.push(p.sort.field);
    for (const condition of ['where' in p ? p.where : undefined, 'highlight' in p ? p.highlight : undefined, 'overdueWhen' in p ? p.overdueWhen : undefined]) if (condition) refs.push(condition.field);
    if (p.kind === 'queue') { for (const a of p.actions) refs.push(...Object.keys(a.set)); for (const t of p.tabs ?? []) if (t.where) refs.push(t.where.field); }
    if (p.kind === 'list' && p.valueField) refs.push(p.valueField);
    if (fields) for (const field of refs) if (!fields.includes(field)) problems.push(`piece "${p.id}" field "${field}": not in its source; choose an existing source field`);
  }
  if (spec.layout !== undefined) {
    try {
      problems.push(...validate(spec.layout as Layout).map(i => `layout ${i.ids.join(', ')}: ${i.message}`));
      const layout = spec.layout as Layout;
      if (JSON.stringify(layout.order) !== JSON.stringify(spec.pieces.map(p => p.id))) problems.push('layout.order: must match pieces in reading order');
    } catch { problems.push('layout: supply a valid layout from the layout engine'); }
  }
  problems.push(...checkSpecCode(spec).map(i => `${i.where}: ${i.message}. ${i.fix}`));
  if (problems.length) return { spec, problems };
  try { const source = generateSource(spec); return { spec, source, bundle: await compileApp(source), problems: [] }; }
  catch (e) { return { spec, problems: [`compile: ${e instanceof Error ? e.message : 'fix invalid source'}`] }; }
}
