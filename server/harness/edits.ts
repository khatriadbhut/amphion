import type { AppSpec } from '../../shared/app-spec.js';
import { layoutForPieces, engineKind } from '../../shared/layout/for-spec.js';
import { insertAtTop, placeRelative, resize, type Layout, type Result } from '../../shared/layout/index.js';
import { SpecError } from '../apps/generator.js';
import { capabilitiesFor } from './assemble.js';
import type { Edit, Keeper } from './contract.js';

// Conservative lexer: tolerate whitespace between tokens only. Quoted strings, templates,
// comments and regexp literals stay exact (including whitespace inside them).
function tokens(s: string) {
  const pattern = /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\/\/[^\n]*|\/\*[\s\S]*?\*\/|\/(?:\\.|[^\/\n\\])+\/[a-z]*|[\w$]+|===|!==|=>|==|!=|<=|>=|\?\?|\?\.|&&|\|\||\+\+|--|\*\*|\+=|-=|\*=|\/=|\s+|[^\s]/g;
  return [...s.matchAll(pattern)].filter(m => !/^\s+$/.test(m[0])).map(m => ({ text: m[0], start: m.index!, end: m.index! + m[0].length }));
}
function matchSpan(body: string, find: string): [number, number] {
  const exact: [number, number][] = [];
  for (let i = body.indexOf(find); i !== -1; i = body.indexOf(find, i + 1)) exact.push([i, i + find.length]);
  let matches = exact;
  if (!matches.length) {
    const hay = tokens(body), needle = tokens(find);
    matches = [];
    if (needle.length) for (let i = 0; i <= hay.length - needle.length; i++) {
      if (needle.every((t, j) => t.text === hay[i + j].text)) matches.push([hay[i].start, hay[i + needle.length - 1].end]);
    }
  }
  if (matches.length !== 1) throw new SpecError([`code.find: expected exactly one match in the named body; found ${matches.length}`]);
  return matches[0];
}
export function replaceOnce(body: string, find: string, replacement: string): string {
  const [start, end] = matchSpan(body, find);
  return body.slice(0, start) + replacement + body.slice(end);
}

export function applyBrief(brief: AppSpec['brief'], changes: Keeper['brief']): AppSpec['brief'] {
  const out = structuredClone(brief);
  for (const c of changes) {
    const list = out[c.list];
    if (c.op !== 'add') {
      const at = list.indexOf(c.old ?? c.line ?? '');
      if (at < 0) throw new SpecError([`brief.${c.list}: the old line does not exist`]);
      list.splice(at, 1);
    }
    if (c.op !== 'remove' && c.line && !list.includes(c.line)) list.push(c.line);
  }
  return out;
}

export function applyEdit(original: AppSpec, edit: Edit, custom: Record<string, string> = {}): AppSpec {
  const spec = structuredClone(original);
  let layout = layoutForPieces(spec.pieces, spec.layout);
  // Keep prior AI coordinates reserved while applying operations, as the engine does for new moves.
  const aiPlaced = new Set((spec.layout as (Layout & { aiPlaced?: string[] }) | undefined)?.aiPlaced ?? []);
  for (const id of layout.order) if (aiPlaced.has(id)) layout.placed[id].pinned = true;
  const handPinned = (id: string) => layout.placed[id]?.pinned && !aiPlaced.has(id);
  const touched = new Set<string>();
  const need = (id: string) => {
    const p = spec.pieces.find(p => p.id === id);
    if (!p) throw new SpecError([`piece "${id}": does not exist`]);
    return p;
  };
  const accept = (r: Result) => { if (!r.ok) throw new SpecError([`layout: ${r.message}`]); layout = r.layout; };
  for (const op of edit.ops) {
    if (op.op === 'set_rows' || op.op === 'add_rows') continue; // The harness applies draft data against the final collection shape.
    const key = op.op === 'set_title' ? 'title' : op.op === 'set_collection' ? `collection:${op.collection.id}`
      : op.op === 'add_logic' ? `logic:${op.logic.id}` : op.op === 'remove_logic' ? `logic:${op.id}`
        : `piece:${'piece' in op ? op.piece.id : op.id}`;
    const aspect = op.op === 'move_piece' ? 'position' : op.op === 'resize_piece' ? 'size' : 'whole';
    if (touched.has(`${key}:whole`) || touched.has(`${key}:${aspect}`) || (aspect === 'whole' && [...touched].some(t => t.startsWith(`${key}:`)))) throw new SpecError([`${key}: overlapping operations; combine into one operation`]);
    touched.add(`${key}:${aspect}`);
    if (op.op === 'set_title') { spec.title = op.title; if (op.subtitle !== undefined) spec.subtitle = op.subtitle; }
    else if (op.op === 'set_collection') {
      const old = spec.collections.find(c => c.id === op.collection.id);
      for (const f of old?.fields ?? []) {
        const next = op.collection.fields.find(n => n.id === f.id);
        const renamed = !next && op.collection.fields.some(n => n.label === f.label && !old!.fields.some(prior => prior.id === n.id));
        // Field ids and types are permanent because saved rows depend on them (locked: data belongs to the app). The
        // problem says what to do instead, so a repair can succeed: a new field, the old one removed (its values stay
        // hidden, never deleted), and the reply says so (edge tests, 10 Dec).
        if (renamed || (next && next.type !== f.type)) throw new SpecError([`collection "${op.collection.id}" field "${f.id}": `
          + `an existing field's id and type can't change, because saved rows use them. Keep "${f.id}" as it is, or remove it `
          + `(its saved values stay hidden, not deleted) and add a NEW field with a new id${next ? ` and type ${next.type}` : ''}, `
          + `then point pieces and formulas at the new field. Say in the note that new entries use the new field.`]);
      }
      if (old) spec.collections[spec.collections.indexOf(old)] = op.collection;
      else spec.collections.push(op.collection);
    } else if (op.op === 'add_logic') {
      if (spec.logic.some(l => l.id === op.logic.id)) throw new SpecError([`logic "${op.logic.id}": already exists; use a code edit`]);
      spec.logic.push({ ...op.logic, examples: [] });
    } else if (op.op === 'remove_logic') {
      if (!spec.logic.some(l => l.id === op.id)) throw new SpecError([`logic "${op.id}": does not exist`]);
      spec.logic = spec.logic.filter(l => l.id !== op.id);
    } else {
      const id = 'piece' in op ? op.piece.id : op.id;
      const old = spec.pieces.find(p => p.id === id);
      if (op.op === 'add_piece') {
        if (old) throw new SpecError([`piece "${id}": already exists`]);
        spec.pieces.push(op.piece);
      } else {
        need(id);
        if (op.op === 'remove_piece') { spec.pieces = spec.pieces.filter(p => p.id !== id); delete spec.custom[id]; }
        if (op.op === 'replace_piece') {
          spec.pieces = spec.pieces.map(p => p.id === id ? op.piece : p);
          if (!handPinned(id)) layout = layoutForPieces(spec.pieces, layout);
        }
        if (op.op === 'resize_piece') {
          if (handPinned(id)) throw new SpecError([`piece "${id}": hand-placed size is preserved`]);
          spec.pieces = spec.pieces.map(p => p.id === id ? { ...p, size: op.size } : p);
          const desired = layoutForPieces([ { ...need(id), size: op.size } ]).placed[id];
          // In place when it fits; otherwise (it would cross the grid edge or a neighbour) place it again at the new
          // size, as for any AI-placed piece. Hand-sized pieces never get here. "Outside" is for people arranging.
          const r = resize(layout, id, desired);
          if (r.ok) layout = r.layout;
          else { delete layout.placed[id]; layout = layoutForPieces(spec.pieces, layout); }
          aiPlaced.add(id);
        }
      }
      if (op.op === 'remove_piece') { aiPlaced.delete(id); delete layout.placed[id]; if (layout.pieces) delete layout.pieces[id]; layout.order = layout.order.filter(i => i !== id); }
      if (op.op === 'add_piece' || op.op === 'move_piece') {
        if (old && handPinned(id)) throw new SpecError([`piece "${id}": hand-placed pieces cannot be moved by AI`]);
        const at = op.at;
        if (at.position !== 'top' && (!at.of || at.of === id)) throw new SpecError([`piece "${id}": choose another existing piece for at.of`]);
        if (at.of) need(at.of);
        spec.pieces = spec.pieces.filter(p => p.id !== id);
        const index = at.position === 'top' ? 0 : spec.pieces.findIndex(p => p.id === at.of) + (['after', 'below', 'beside'].includes(at.position) ? 1 : 0);
        spec.pieces.splice(index, 0, op.op === 'add_piece' ? op.piece : old!);
        if (at.position === 'top') {
          delete layout.placed[id]; layout.order = layout.order.filter(i => i !== id);
          layout = insertAtTop(layout, { id, kind: engineKind(need(id).kind), size: need(id).size }).layout;
        } else {
          layout = layoutForPieces(spec.pieces, layout);
          accept(placeRelative(layout, id, at.position === 'beside' ? { beside: at.of } : ['before', 'above'].includes(at.position) ? { above: at.of } : { below: at.of })); aiPlaced.add(id);
        }
      }
    }
  }
  const groups = new Map<string, Edit['code']>();
  for (const c of edit.code) {
    const key = `${c.in}:${c.id}`;
    if (c.in === 'logic' && touched.has(`logic:${c.id}:whole`)) throw new SpecError([`${key}: overlapping edits`]);
    groups.set(key, [...(groups.get(key) ?? []), c]);
  }
  for (const [key, changes] of groups) {
    const first = changes[0];
    const target = first.in === 'logic' ? spec.logic.find(l => l.id === first.id) : undefined;
    const body = first.in === 'logic' ? target?.body : spec.custom[first.id];
    if (typeof body !== 'string') throw new SpecError([`${key}: does not exist`]);
    const spans = changes.map(c => ({ span: matchSpan(body, c.find), replacement: c.replace })).sort((a, b) => a.span[0] - b.span[0]);
    for (let i = 1; i < spans.length; i++) if (spans[i].span[0] < spans[i - 1].span[1]) throw new SpecError([`${key}: overlapping code edits; combine into one edit`]);
    let result = body;
    for (const { span: [start, end], replacement } of spans.reverse()) result = result.slice(0, start) + replacement + result.slice(end);
    if (target) target.body = result; else spec.custom[first.id] = result;
  }
  Object.assign(spec.custom, Object.fromEntries(Object.entries(custom).filter(([id]) => spec.pieces.some(p => p.kind === 'custom' && p.id === id))));
  layout.order = spec.pieces.map(p => p.id);
  layout.pieces = Object.fromEntries(spec.pieces.map(p => [p.id, { id: p.id, kind: engineKind(p.kind), size: p.size }]));
  const aiIds = layout.order.filter(id => aiPlaced.has(id));
  for (const id of aiIds) layout.placed[id].pinned = false;
  spec.layout = { ...layout, aiPlaced: aiIds };
  for (const [id, placed] of Object.entries(original.layout && typeof original.layout === 'object' && 'placed' in original.layout ? (original.layout as Layout).placed : {})) {
    if (placed.pinned && !aiPlaced.has(id) && spec.pieces.some(p => p.id === id) && JSON.stringify((spec.layout as Layout).placed[id]) !== JSON.stringify(placed)) throw new SpecError([`piece "${id}": preserve hand placement`]);
  }
  spec.capabilities = capabilitiesFor(spec.collections, spec.pieces, spec.logic);
  // Reference checks below include declarative links and explicit JS ctx references.
  for (const p of original.pieces) if (p.kind === 'inputs' && !spec.pieces.some(n => n.id === p.id)) {
    for (const field of p.fields) for (const l of spec.logic) {
      const ref = new RegExp(`\\binputs\\s*(?:\\.\\s*${field.id}\\b|\\[\\s*['"]${field.id}['"])`);
      if (ref.test(l.body)) throw new SpecError([`cannot remove piece "${p.id}": input "${field.id}" is used by logic "${l.id}"`]);
    }
  }
  const removed = [...original.logic.filter(l => !spec.logic.some(n => n.id === l.id)).map(l => l.id), ...original.pieces.filter(p => !spec.pieces.some(n => n.id === p.id)).map(p => p.id)];
  for (const id of removed) {
    for (const p of spec.pieces) if (JSON.stringify(p).includes(`{logic:${id}}`) || ('logic' in p && p.logic === id) || ('items' in p && p.items.some(i => 'logic' in i && i.logic === id))) throw new SpecError([`cannot remove "${id}": used by piece "${p.id}"`]);
    for (const l of spec.logic) if (new RegExp(`\\b(?:logic|pieces)\\s*(?:\\.\\s*${id}\\b|\\[\\s*['"]${id}['"])`).test(l.body)) throw new SpecError([`cannot remove "${id}": used by logic "${l.id}"`]);
  }
  return spec;
}
