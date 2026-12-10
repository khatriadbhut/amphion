import { availableForAi } from '../connections/service.js';
import { intentOnly } from './memory.js';
import type { AppSpec } from '../../shared/app-spec.js';
import { AppSpecSchema } from '../../shared/app-spec.js';
import { getApp, getVersion } from '../apps/store.js';
import { layoutForPieces } from '../../shared/layout/for-spec.js';
import { json, newId, now } from '../db/index.js';
import { getPerson } from '../auth/sessions.js';
import { MeasuredAiError } from '../ai/measured-provider.js';
import { MODELS } from '../ai/model-choice.js';
import { SpecError } from '../apps/generator.js';
import { KeeperSchema, EditSchema, CustomPieceSchema, type Keeper, type Edit } from './contract.js';
import { keeperPrompt, editPrompt, customPiecePrompt, type Exchange } from './prompts.js';
import { applyBrief, applyEdit } from './edits.js';
import { type Harness, type JobContext, type Task, problemsOf } from './jobs.js';
import { KEEPER_TIMEOUT_MS, THINKING } from './settings.js';
import { CUSTOM_WORK_LIMIT_MS } from '../ai/budget.js';

interface Message { id: string; text: string; note: string; failed: number; keeper_skipped: number }
const NOTHING_CHANGED = 'Nothing changed. Try saying what to change in a different way.';
// One retry when an edit leaves the app exactly as it was: either make the change (adding a piece the person names
// that the app lacks) or say what is already true, so the reply is never only "try saying it differently".
const NO_CHANGE_RETRY = 'These operations leave the app exactly as it was. Read the request again. If it needs a change, return the '
  + 'operations that make it; if it names a piece the app does not have (a queue, a chart, a table, a button), add that piece. '
  + 'If the app already does exactly what was asked, return empty ops and set decline.reason to one plain sentence saying '
  + 'what is already true (for example: "The count is already at the top."). If it cannot be done with these operations, '
  + 'return empty ops and set decline.reason to why, in plain words, and decline.alternative to the closest thing you can do.';
export function maySeeAppData(h: Harness, c: JobContext) {
  // Admin policy in settings: directory group ID -> explicit opt-in, e.g. {"intake-ops":true}.
  const stored = h.db.prepare("SELECT value FROM settings WHERE key = 'ai_may_see_app_data'").pluck().get() as string | undefined;
  const policy = json<Record<string, unknown> | null>(stored, null);
  return !!policy && getPerson(h.db, c.row.created_by)?.groups.some(group => Object.hasOwn(policy, group) && policy[group] === true) === true;
}

export function dataShape(h: Harness, c: JobContext, spec: AppSpec, maySeeReal: boolean) {
  const app = maySeeReal && c.row.app_id ? getApp(h.db, c.row.app_id) : undefined;
  const published = app?.published_version_id && app.published_version_id !== c.row.base_version_id
    ? getVersion(h.db, app.published_version_id) : undefined;
  const liveCollections = published ? AppSpecSchema.parse(JSON.parse(published.spec)).collections : [];
  const count = h.db.prepare('SELECT COUNT(*) FROM app_data WHERE app_id = ? AND collection = ? AND is_sample = ?').pluck();
  const examples = h.db.prepare(`SELECT row FROM app_data WHERE app_id = ? AND collection = ? AND is_sample = ?
    AND (is_sample = 0 OR provided = 0) ORDER BY created_at, id LIMIT 5`).pluck();
  const providedRows = h.db.prepare(`SELECT row FROM app_data WHERE app_id = ? AND collection = ? AND is_sample = 1 AND provided = 1
    ORDER BY created_at, id LIMIT 50`).pluck();
  const providedCount = h.db.prepare('SELECT COUNT(*) FROM app_data WHERE app_id = ? AND collection = ? AND is_sample = 1 AND provided = 1').pluck();
  return spec.collections.map(({ id, fields }) => {
    const sensitive = ({ patientDetail, type }: typeof fields[number]) => patientDetail || type === 'person' || type === 'email' || type === 'phone';
    const liveSensitive = new Set(liveCollections.find(col => col.id === id)?.fields.filter(sensitive).map(f => f.id));
    const preview = (sample: boolean) => (examples.all(c.row.app_id, id, Number(sample)) as string[]).map(raw => {
      const row = json<Record<string, unknown> | null>(raw, null);
      return Object.fromEntries(fields.flatMap((f): [string, unknown][] => {
        const value = row?.[f.id];
        if (value == null) return [];
        if (sensitive(f) || (!sample && liveSensitive.has(f.id))) {
          return [[f.id, sample ? '[sample person]' : '[redacted]']];
        }
        if (typeof value === 'string') return [[f.id, value.slice(0, 120)]];
        return typeof value === 'number' || typeof value === 'boolean' ? [[f.id, value]] : [];
      }));
    });
    // The person's own draft rows (typed into the chat or the Data view): the edit can change, add or remove one only by
    // re-sending the whole list with set_rows, so it has to see them. Sensitive values go out as "[kept]" with the row's
    // _ref, and prepareDraftRows puts the real values back, so they never reach the model and are never overwritten.
    const own = (providedRows.all(c.row.app_id, id) as string[]).map(raw => json<Record<string, unknown> | null>(raw, null) ?? {});
    const ownRows = providedCount.get(c.row.app_id, id) as number;
    return { id, fields: fields.map(({ id, type, options }) => ({ id, type, options })),
      sampleRows: count.get(c.row.app_id, id, 1) as number, realRows: count.get(c.row.app_id, id, 0) as number,
      sampleExamples: preview(true), ...(maySeeReal ? { realExamples: preview(false) } : {}),
      ...(ownRows ? { providedRows: ownRows, providedExamples: own.map((row, ref) => ({ _ref: ref, ...Object.fromEntries(fields.flatMap((f): [string, unknown][] =>
        row[f.id] == null || row[f.id] === '' ? [] : sensitive(f) ? [[f.id, '[kept]']]
          : [[f.id, typeof row[f.id] === 'string' ? (row[f.id] as string).slice(0, 300) : row[f.id]]])) })) } : {}) };
  });
}
export async function runChange(h: Harness, c: JobContext) {
  const version = getVersion(h.db, c.row.base_version_id!)!;
  const original = AppSpecSchema.parse(JSON.parse(version.spec));
  const memory = h.db.prepare('SELECT brief FROM app_memory WHERE app_id = ? AND base_version_id = ?').get(c.row.app_id, version.id) as { brief: string } | undefined;
  if (memory) original.brief = AppSpecSchema.shape.brief.parse(JSON.parse(memory.brief));
  c.original = original;
  const prior = h.db.prepare("SELECT id, text, note, failed, keeper_skipped FROM messages WHERE app_id = ? AND role = 'person' AND id != ? ORDER BY rowid")
    .all(c.row.app_id, c.messageId) as Message[];
  const exchanges: Exchange[] = prior.map(m => ({ message: m.text, note: `${m.keeper_skipped ? '[keeper_skipped; catch up] ' : ''}${m.note}`, failed: !!m.failed }));
  h.event(c, 'planning', 'Remembering your earlier requests…');
  const keeperTask: Task = { stage: 'edit', purpose: 'keeper', thinking: THINKING.keeper, prompt: keeperPrompt({ brief: original.brief, exchanges, message: c.row.request }), schema: KeeperSchema, duration: 0 };
  c.tasks.push(keeperTask);
  let keeper: Keeper;
  try {
    // Bound the keeper separately so a hung call still leaves time for the edit.
    const controller = c.controller;
    const keeperController = new AbortController();
    const forward = () => keeperController.abort();
    controller.signal.addEventListener('abort', forward, { once: true });
    const timeout = setTimeout(() => keeperController.abort(), Math.min(KEEPER_TIMEOUT_MS[MODELS[c.choice ?? 'gemini'].provider], c.budget.remainingActiveMs()));
    c.controller = keeperController;
    try { keeper = await h.call(c, keeperTask, undefined, false); }
    finally { clearTimeout(timeout); controller.signal.removeEventListener('abort', forward); c.controller = controller; }
    for (const n of [...keeper.show, ...keeper.repeats]) if (n >= exchanges.length) throw new Error('invalid exchange index');
    AppSpecSchema.shape.brief.parse(applyBrief(original.brief, keeper.brief)); // validate before marking catch-up complete
    h.db.prepare('UPDATE messages SET keeper_skipped = 0 WHERE app_id = ? AND id != ?').run(c.row.app_id, c.messageId);
  } catch (e) {
    if (e instanceof MeasuredAiError && ['credits_exhausted', 'spend_cap_exceeded'].includes(e.errorCode)) throw e;
    keeper = { type: 'new', repeats: [], attempts: 0, brief: [], show: exchanges.slice(-2).map((_, n) => Math.max(0, exchanges.length - 2) + n), note: '' };
    h.db.prepare('UPDATE messages SET keeper_skipped = 1 WHERE id = ?').run(c.messageId);
  }
  c.keeper = keeper;
  // Preferences and rejections survive failed code attempts. Feature asks enter only a successful revision.
  const persistent = keeper.brief.filter(b => keeper.type === 'preference' || b.list === 'saidNoTo');
  const persistentBrief = intentOnly(h.db, applyBrief(original.brief, persistent), c.row.request);
  if (persistent.length) h.db.prepare('INSERT INTO app_memory (app_id, base_version_id, brief) VALUES (?, ?, ?) ON CONFLICT(app_id) DO UPDATE SET base_version_id = excluded.base_version_id, brief = excluded.brief')
    .run(c.row.app_id, version.id, JSON.stringify(persistentBrief));
  // The keeper may ask only on the 3rd similar attempt (its rules). Haiku asks for small things a sensible default
  // settles ("what discount %?"), which stalled most edits once the keeper had time to answer (10 Dec regression).
  // Below the 3rd attempt the question becomes guidance: the edit picks the likely option and says which in its note.
  if (keeper.ask && keeper.attempts < 3) {
    keeper = { ...keeper, note: `${keeper.note} Unsure: ${keeper.ask} Choose the most likely option and say which you chose.`.slice(0, 600), ask: undefined };
    c.keeper = keeper;
  }
  if (keeper.ask) {
    h.db.prepare('UPDATE messages SET note = ? WHERE id = ?').run(`Clarification requested: ${keeper.ask}`, c.messageId);
    clearTimeout(c.deadline); c.budget.pauseForUser();
    h.db.prepare('UPDATE jobs SET result = ? WHERE id = ?').run(JSON.stringify({ question: keeper.ask }), c.row.id);
    c.resume = async () => {};
    h.event(c, 'waiting_for_answers', 'Waiting for your answer…'); return;
  }
  // No preference shortcut (10 Dec): a stated preference can need a change ("dont want the reference number step" while
  // the app shows it), and the shortcut that saved memory without an edit silently dropped such requests twice in
  // random tests. Preferences are remembered above (app_memory) and still go through the edit; when nothing needs to
  // change, the reply says what is already true.
  const selected = [...new Set(keeper.show)].map(n => exchanges[n]);
  // Always retain refusals/manual edits in the brief/current app. Skipped messages are supplied to the
  // keeper on its next call along with every intervening exchange; Flash gets the default last two.
  const task: Task = { stage: 'edit', purpose: 'build', thinking: THINKING.edit, prompt: editPrompt({ available: availableForAi(h.db), app: original, exchanges: selected, keeperNote: keeper.note, request: c.row.request }), schema: EditSchema, duration: 0 };
  if (keeper.type === 'question') task.prompt.request += '\nThis is a question about the app. Answer in note. Return empty ops, code and custom arrays; make no changes.';
  c.tasks.push(task);
  h.event(c, 'building', `Building ${original.pieces[0].title ?? original.pieces[0].kind}…`);
  let edit: Edit = await h.parsed(c, task);
  const answerOnly = () => {
    // Free-form edit notes can claim work that did not happen. Only question replies use them here.
    // A decline's reason and alternative are checked text the person needs; they are never replaced.
    const declined = edit.decline ? [edit.decline.reason, edit.decline.alternative].filter(Boolean).join(' ') : '';
    const answer = keeper.type === 'question' ? declined || edit.note : declined ? `Nothing changed. ${declined}` : NOTHING_CHANGED;
    h.db.transaction(() => {
      // The displayed reply can answer with saved values. Keep that text out of future model exchanges.
      h.db.prepare('UPDATE messages SET note = ? WHERE id = ?').run(task.sawRealRows ? 'Answered a question about the app rows.' : answer, c.messageId);
      h.db.prepare("INSERT INTO messages (id, app_id, role, text, created_at, job_id) VALUES (?, ?, 'amphion', ?, ?, ?)")
        .run(newId('msg'), c.row.app_id, answer, now(), c.row.id);
      h.finish(c, { answer, unchanged: true, ...(edit.decline ? { decline: edit.decline } : {}) });
    })();
  };
  // A decline must carry a real reason. Filler ("placeholder", "n/a", "none") is a model slip, not a refusal: drop it,
  // and the unchanged-edit retry below asks again.
  const filler = (d?: Edit['decline']) => !!d && /^\s*(placeholder|n\/?a|none|null|todo|tbd|\.+|-+|no reason|not declining|reason)?\s*\.?\s*$/i.test(d.reason);
  if (filler(edit.decline)) edit = { ...edit, decline: undefined };
  // Questions cannot become changes even if a model returns editing operations.
  if (keeper.type === 'question' || edit.decline) { answerOnly(); return; }
  const signature = (s: AppSpec) => {
    const l = layoutForPieces(s.pieces, s.layout);
    return JSON.stringify([s.title, s.subtitle, s.collections, s.pieces, s.logic, s.custom, l.order, l.placed]);
  };
  const custom: Record<string, string> = {};
  const customTasks = new Map<string, Task>();
  const assemble = () => {
    const allowed = new Set([...original.pieces, ...edit.ops.flatMap(o => 'piece' in o ? [o.piece] : [])].filter(p => p.kind === 'custom').map(p => p.id));
    if (new Set(edit.custom.map(p => p.id)).size !== edit.custom.length || edit.custom.some(p => !allowed.has(p.id))) throw new SpecError(['custom: name each requested custom piece exactly once, using its piece id']);
    const spec = applyEdit(original, edit, Object.fromEntries(Object.entries(custom).filter(([id]) => allowed.has(id))));
    spec.brief = applyBrief(original.brief, keeper.brief);
    const ask = c.row.request.slice(0, 200);
    if (!keeper.brief.length && !spec.brief.askedFor.includes(ask)) spec.brief.askedFor = [...spec.brief.askedFor.slice(-19), ask];
    spec.brief = intentOnly(h.db, spec.brief, c.row.request);
    return spec;
  };
  const writeCustom = async () => {
    await Promise.all(edit.custom.filter(piece => !customTasks.has(piece.id)).map(async piece => {
      h.event(c, 'writing_custom', `Writing ${piece.purpose}…`);
      const customTask: Task = { stage: 'custom', purpose: 'custom_piece', thinking: THINKING.custom, prompt: customPiecePrompt({ piece, app: assemble() }), schema: CustomPieceSchema, duration: 0 };
      customTasks.set(piece.id, customTask); c.tasks.push(customTask);
      custom[piece.id] = (await h.parsed(c, customTask)).code;
    }));
  };
  let retriedNoChange = false;
  const validate = async (initial: string[] = [], pieceId?: string | null) => {
    let problems = initial;
    for (;;) {
      if (problems.length) {
        const id = pieceId === null ? undefined : pieceId && customTasks.has(pieceId) ? pieceId : [...customTasks.keys()].find(id => problems.every(p => p.includes(`custom.${id}`) || p.includes(`custom "${id}"`) || p.includes(`custom piece "${id}"`)));
        if (id) custom[id] = (await h.parsed(c, customTasks.get(id)!, problems)).code;
        else edit = await h.parsed(c, task, problems);
      }
      if (filler(edit.decline)) edit = { ...edit, decline: undefined };
      if (edit.decline) { answerOnly(); return; }
      try {
        assemble();
        if (edit.custom.length) h.extendBudget(c, CUSTOM_WORK_LIMIT_MS);
        await writeCustom();
        const candidate = assemble();
        const sameDesign = signature(candidate) === signature(original) && JSON.stringify(persistentBrief) === JSON.stringify(original.brief);
        // add_rows appends to the stored draft rows (the model sees at most a few of them, so it could never re-send
        // them all to add one: "add DEMO Willow" replaced ten sample rows with one, 10 Dec).
        const storedRows = (collection: string) => (h.db.prepare('SELECT row FROM app_data WHERE app_id = ? AND collection = ? AND is_sample = 1 ORDER BY created_at, id')
          .pluck().all(c.row.app_id, collection) as string[]);
        const sample = edit.ops.flatMap((op, i) => op.op === 'set_rows' ? [{ collection: op.collection, rows: op.rows, provided: true, path: `ops.${i}` }]
          : op.op === 'add_rows' ? [{ collection: op.collection, rows: [...storedRows(op.collection), ...op.rows], provided: true, path: `ops.${i}` }] : []);
        if (sameDesign && !sample.length) {
          if (!retriedNoChange && h.canRepair(c, task)) {
            retriedNoChange = true;
            // A failed retry still ends in the honest unchanged reply, never a failed job (credit limits still stop it).
            try { edit = await h.parsed(c, task, [NO_CHANGE_RETRY]); }
            catch (e) { if (e instanceof MeasuredAiError && ['credits_exhausted', 'spend_cap_exceeded'].includes(e.errorCode)) throw e; answerOnly(); return; }
            problems = []; pieceId = undefined; continue;
          }
          answerOnly(); return;
        }
        const draft = h.prepareDraftRows(c, candidate, sample);
        if (sameDesign && !Object.keys(draft.replacements).length) { answerOnly(); return; }
        // A worked example without its own rows reads the app's rows, so its expected value was worked out for the OLD
        // rows. When this edit replaces rows, it tests stale data, not the formula ("add erx 57" failed on it): drop it.
        if (Object.keys(draft.replacements).length) for (const l of candidate.logic) {
          const kept = l.examples.filter(e => Object.hasOwn(e.ctx ?? {}, 'rows'));
          if (kept.length === l.examples.length) continue;
          c.fixes.push({ where: `logic.${l.id}.examples`, before: 'worked out on the old rows', after: '', rule: 'rows replaced' });
          l.examples = kept;
        }
        const checked = await h.checked(c, candidate);
        problems = checked.problems;
        if (!problems.length) { c.note = edit.note; await h.hold(c, checked, draft, sameDesign); return; }
      } catch (e) { problems = problemsOf(e); }
      pieceId = undefined;
    }
  };
  c.repairPreview = validate;
  await validate();
}
