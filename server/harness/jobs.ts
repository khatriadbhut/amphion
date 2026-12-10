import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { version as compilerVersion } from 'esbuild';
import { fixedExampleProblem } from '../../runtime/logic-checks.js';
import type { DB } from '../db/index.js';
import { newId, now } from '../db/index.js';
import { RequestBudget, type RequestBudgetOptions } from '../ai/budget.js';
import { MeasuredAiProvider, MeasuredAiError } from '../ai/measured-provider.js';
import type { AiPurpose, ThinkingLevel } from '../ai/types.js';
import { type AppSpec } from '../../shared/app-spec.js';
import { getApp, getVersion, createApp, addVersion } from '../apps/store.js';
import { fillSampleFields, guardSeedRows, sampleRows, type SeedReport } from '../apps/sample-data.js';
import { GENERATOR_VERSION, SpecError } from '../apps/generator.js';
import { choiceOf, MODELS, type ModelChoice } from '../ai/model-choice.js';
import { modelNotes } from './text/model-notes.js';
import { normalizeAnswer, type AliasFix } from './aliases.js';
import { checkAll, type Checked } from './assemble.js';
import { ModelLimiter, delay } from './limiter.js';
import { hasPatientDetails, PATIENT_WARNING } from './patient.js';
import { geminiSchema, type Plan, type Keeper, type Build } from './contract.js';
import { repairPrompt, type PromptParts, type Answer } from './prompts.js';
import { runCreate } from './create.js';
import { dataShape, maySeeAppData, runChange } from './change.js';
import { exampleUsesSuppliedValues, expectFromPerson } from './fixed-examples.js';

export const CREATE_FAILURE = "Couldn't build this. Your request is kept. [Try again] [Adjust]";
export const CHANGE_FAILURE = "We couldn't apply this change. Your previous version is unchanged. [Try again] [Adjust request]";
export const BUSY = 'The AI is busy. Try again in a minute';
/** Credits or the spend cap are used up: retrying can't help, so the message says who can fix it (edge tests, 10 Dec). */
export const OUT_OF_CREDITS = 'The AI budget is used up, so nothing can be built right now. Ask an admin to top it up. Your request is kept.';
/** At most this many builds run at once per person, so one person can't use up the shared budget (edge tests, 10 Dec). */
export const MAX_ACTIVE_PER_PERSON = 3;
export const TERMINAL = new Set(['done', 'failed', 'cancelled']);
export class JobError extends Error { constructor(public status: number, message: string) { super(message); } }
class RepeatedRepairError extends SpecError {}
const loggedProblem = (problem: string) => fixedExampleProblem(problem)?.label ?? problem.slice(0, 300);
type ExampleRepair = 'attempted' | 'protected' | 'dropped';
export interface JobRow {
  id: string; app_id: string | null; kind: 'create' | 'change'; state: string; request: string;
  answers: string | null; pending_revision: string | null; error: string | null; budget: string;
  created_at: string; updated_at: string; created_by: string; result: string | null;
  base_version_id: string | null; base_revision: number | null; meta: string;
}
const rowCount = (count: number, noun = 'row') => `${count} ${noun}${count === 1 ? '' : 's'}`;
interface DraftRows {
  rows: ReturnType<typeof sampleRows>;
  report: SeedReport[];
  replacements: Record<string, { id: string; rev: number }[]>;
  fills: Record<string, { id: string; rev: number; index: number }[]>;
  provided: string[];
}
export interface Pending {
  id: string; spec: AppSpec; source: string; bundle: string; rows: DraftRows['rows']; expiresAt: number;
  replacements?: DraftRows['replacements']; fills?: DraftRows['fills']; provided?: string[]; rowsOnly?: boolean;
}
export interface Task {
  stage: 'plan' | 'build' | 'custom' | 'edit'; purpose: AiPurpose; thinking: ThinkingLevel;
  prompt: PromptParts; schema: z.ZodType; previous?: { content: unknown; parsed: boolean }; duration: number; totalMs?: number;
  sawRealRows?: boolean;
}
export interface JobContext {
  row: JobRow; budget: RequestBudget; controller: AbortController; fixes: AliasFix[];
  tasks: Task[]; plan?: Plan; answers?: Answer[]; pending?: Pending;
  problemLog?: { stage: string; problems: string[] }[];
  choice?: ModelChoice; // the creator's model choice, fixed when the job starts // check problems per round (design messages only, never row content)
  deadline?: ReturnType<typeof setTimeout>; previewTimer?: ReturnType<typeof setTimeout>;
  resume?: () => Promise<void>; repairPreview?: (problems: string[], pieceId?: string | null) => Promise<void>;
  original?: AppSpec; keeper?: Keeper; messageId?: string; note?: string; disposed?: boolean; seedReport?: SeedReport[];
  exampleRepairs?: Map<string, ExampleRepair>;
}
export interface HarnessOptions {
  provider?: MeasuredAiProvider; limiter?: ModelLimiter;
  claude?: MeasuredAiProvider; // used when the job's creator chose a Claude model in Settings (same ledger, same cap)
  budget?: Partial<Omit<RequestBudgetOptions, 'kind'>>; previewTimeoutMs?: number; backoffMs?: number;
}
export class Harness {
  readonly live = new Map<string, JobContext>();
  readonly limiter: ModelLimiter;
  constructor(readonly db: DB, readonly options: HarnessOptions = {}) {
    this.limiter = options.limiter ?? new ModelLimiter();
    // A process restart cannot resume an in-flight request safely or accept an old ready signal.
    db.prepare("UPDATE jobs SET state = 'failed', error = ?, pending_revision = NULL, updated_at = ? WHERE state NOT IN ('done','failed','cancelled')")
      .run('The build was interrupted. Your request is kept. [Try again]', now());
    // A reservation whose process died never settles. No call outlives ~2 min (SDK timeout 90 s, job budget 30 s), so one
    // older than 10 min is settled as failed at its FULL reservation: the cap is unchanged (the real cost is unknown),
    // only the "in flight" label stops lying.
    db.prepare("UPDATE ai_calls SET status = 'failed', error = 'aborted', cost_usd = reserved_usd WHERE status = 'reserved' AND created_at < ?")
      .run(new Date(Date.now() - 10 * 60_000).toISOString());
    db.prepare('DELETE FROM job_frames').run();
  }
  get(id: string): JobRow {
    const row = this.db.prepare('SELECT * FROM jobs WHERE id = ?').get(id) as JobRow | undefined;
    if (!row) throw new JobError(404, 'No such job.');
    return row;
  }
  context(id: string): JobContext {
    const c = this.live.get(id); if (!c) throw new JobError(409, 'This job is no longer running.'); return c;
  }
  start(kind: 'create' | 'change', request: string, personId: string, appId?: string, confirmed = false): JobRow {
    // Either key is enough (README: GEMINI_API_KEY and/or ANTHROPIC_API_KEY).
    if (!this.options.provider && !this.options.claude) throw new JobError(503, "AI isn't set up");
    if (!request.trim() || request.length > 12000) throw new JobError(400, 'Enter a request of 1–12000 characters.');
    const app = appId ? getApp(this.db, appId) : undefined;
    if (kind === 'change' && (!app || !app.draft_version_id)) throw new JobError(404, 'No draft app.');
    if (appId && this.db.prepare("SELECT 1 FROM jobs WHERE app_id = ? AND state NOT IN ('done','failed','cancelled')").get(appId)) throw new JobError(409, 'This app is already building a change.');
    const open = this.db.prepare("SELECT id, kind, request, app_id, state FROM jobs WHERE created_by = ? AND state NOT IN ('done','failed','cancelled')")
      .all(personId) as { id: string; kind: string; request: string; app_id: string | null; state: string }[];
    // Builds waiting on the person (questions, patient warning) spend nothing and don't count toward the limit.
    const active = open.filter(j => j.state !== 'waiting_for_answers' && j.state !== 'needs_confirmation');
    // The same request sent twice at once (double submit, two tabs) joins the build already running.
    const same = open.find(j => j.kind === kind && j.request === request && (j.app_id ?? undefined) === appId);
    if (same) return this.get(same.id);
    if (active.length >= MAX_ACTIVE_PER_PERSON) throw new JobError(429, `You already have ${active.length} builds running. Wait for one to finish.`);
    const id = newId('job');
    const state = !confirmed && hasPatientDetails(request) ? 'needs_confirmation' : 'queued';
    this.db.prepare(`INSERT INTO jobs (id, app_id, kind, state, request, created_at, updated_at, created_by, base_version_id, base_revision)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, appId ?? null, kind, state, request, now(), now(), personId, app?.draft_version_id ?? null, app?.revision ?? null);
    const row = this.get(id);
    const c: JobContext = { row, budget: new RequestBudget({ kind: kind === 'create' ? 'create' : 'edit', ...this.options.budget }), controller: new AbortController(), fixes: [], tasks: [] };
    const wanted = choiceOf(this.db, row.created_by);
    // A chosen model whose key isn't set falls back to the provider that is.
    c.choice = MODELS[wanted].provider === 'anthropic' && !this.options.claude ? 'gemini'
      : MODELS[wanted].provider === 'gemini' && !this.options.provider ? 'claude-haiku' : wanted;
    this.live.set(id, c);
    if (kind === 'change') {
      c.messageId = newId('msg');
      this.db.prepare("INSERT INTO messages (id, app_id, role, text, created_by, created_at, job_id) VALUES (?, ?, 'person', ?, ?, ?, ?)")
        .run(c.messageId, appId, request, personId, now(), id);
    }
    if (state === 'needs_confirmation') { c.budget.pauseForUser(); this.event(c, state, PATIENT_WARNING); }
    else this.launch(c);
    return this.get(id);
  }
  launch(c: JobContext) {
    this.arm(c);
    void this.guard(c, () => c.row.kind === 'create' ? runCreate(this, c) : runChange(this, c));
  }
  arm(c: JobContext) {
    clearTimeout(c.deadline);
    c.deadline = setTimeout(() => { this.note(c, `the ${c.budget.activeLimitMs / 1000} s budget ran out during ${c.row.state}`); this.fail(c); }, c.budget.remainingActiveMs());
    c.deadline.unref();
  }
  extendBudget(c: JobContext, ms: number) {
    if (this.alive(c) && c.budget.extendTo(ms)) this.arm(c);
  }
  alive(c: JobContext) { return !c.disposed && !TERMINAL.has(c.row.state) && !c.controller.signal.aborted && c.budget.hasRemainingActiveMs(); }
  metadata(c: JobContext) {
    return { generator: GENERATOR_VERSION, compiler: compilerVersion, budget: c.budget.snapshot(),
      repairs: c.budget.snapshot().repairsUsed,
      calls: this.db.prepare('SELECT id, purpose, provider, model, status, input_tokens, cached_tokens, output_tokens, ms, cost_usd, error FROM ai_calls WHERE request_id = ? ORDER BY rowid').all(c.row.id),
      aliasFixes: c.fixes, timings: c.tasks.map(t => ({ stage: t.stage, ms: t.totalMs ?? 0 })), seedReport: c.seedReport ?? [], problems: c.problemLog ?? [], model: c.choice ?? 'gemini' };
  }
  event(c: JobContext, stage: string, text: string) {
    c.row.state = stage;
    this.db.transaction(() => {
      this.db.prepare('UPDATE jobs SET state = ?, budget = ?, meta = ?, updated_at = ? WHERE id = ?').run(stage, JSON.stringify(c.budget.snapshot()), JSON.stringify(this.metadata(c)), now(), c.row.id);
      this.db.prepare('INSERT INTO job_events (job_id, seq, stage, text, at) SELECT ?, COALESCE(MAX(seq), 0) + 1, ?, ?, ? FROM job_events WHERE job_id = ?')
        .run(c.row.id, stage, text, now(), c.row.id);
    })();
  }
  async guard(c: JobContext, work: () => Promise<void>) {
    try { await work(); } catch (e) {
      if (e instanceof SpecError) {
        const problems = e.problems.map(loggedProblem).slice(0, 12);
        if (!c.problemLog?.some(x => isDeepStrictEqual(x.problems, problems))) (c.problemLog ??= []).push({ stage: 'final', problems });
      } else {
        const name = e instanceof Error ? e.name : 'Error';
        const message = e instanceof Error ? e.message : String(e);
        this.note(c, `${name}: ${message.slice(0, 200)}`);
      }
      if (!TERMINAL.has(c.row.state)) {
        this.fail(c, e instanceof JobError ? e.message : e instanceof MeasuredAiError && ['rate_limited', 'provider_unavailable'].includes(e.errorCode) ? BUSY
          : e instanceof MeasuredAiError && ['credits_exhausted', 'spend_cap_exceeded'].includes(e.errorCode) ? OUT_OF_CREDITS : undefined);
      } else if (this.db.open) {
        this.db.prepare('UPDATE jobs SET meta = ? WHERE id = ?').run(JSON.stringify(this.metadata(c)), c.row.id);
      }
    }
  }
  finish(c: JobContext, result: unknown) {
    if (!this.alive(c)) return this.fail(c);
    this.db.prepare('UPDATE jobs SET result = ? WHERE id = ?').run(JSON.stringify(result), c.row.id);
    this.event(c, 'done', 'Done'); this.dispose(c);
  }
  dispose(c: JobContext) {
    clearTimeout(c.deadline); clearTimeout(c.previewTimer);
    c.disposed = true; c.controller.abort();
    this.db.prepare('DELETE FROM job_frames WHERE job_id = ?').run(c.row.id);
    this.live.delete(c.row.id);
  }
  fail(c: JobContext, message?: string) {
    if (TERMINAL.has(c.row.state)) return;
    const error = message ?? (c.row.kind === 'create' ? CREATE_FAILURE : CHANGE_FAILURE);
    this.db.prepare('UPDATE jobs SET error = ?, pending_revision = NULL WHERE id = ?').run(error, c.row.id);
    if (c.messageId) this.db.prepare('UPDATE messages SET failed = 1 WHERE id = ?').run(c.messageId);
    this.event(c, 'failed', 'Failed'); this.dispose(c);
  }
  cancel(id: string) {
    const c = this.context(id);
    this.db.prepare('UPDATE jobs SET pending_revision = NULL WHERE id = ?').run(id);
    if (c.messageId) this.db.prepare('UPDATE messages SET failed = 1 WHERE id = ?').run(c.messageId);
    this.event(c, 'cancelled', 'Cancelled'); this.dispose(c);
  }
  confirm(id: string) {
    const c = this.context(id); if (c.row.state !== 'needs_confirmation') throw new JobError(409, 'No confirmation is pending.');
    c.budget.resumeAfterUser(); this.launch(c);
  }
  answer(id: string, body: { justBuildIt?: boolean; answers?: Record<string, number | string>; assumptions?: Record<string, string>; dismiss?: boolean }) {
    const c = this.context(id);
    if (c.row.state !== 'waiting_for_answers' || !c.resume) throw new JobError(409, 'No answers are pending.');
    if (body.dismiss && c.row.kind === 'change') {
      this.db.prepare('UPDATE messages SET note = ? WHERE id = ?').run('Clarification dismissed; do not ask again on this topic.', c.messageId);
      c.budget.resumeAfterUser(); this.finish(c, { dismissed: true }); return;
    }
    if (c.row.kind === 'change') {
      const message = body.answers?.message;
      if (typeof message !== 'string' || !message.trim() || message.length > 12000) throw new JobError(400, 'Supply answers.message with your clarification, or dismiss the question.');
      this.db.prepare('UPDATE messages SET note = ? WHERE id = ?').run(`Clarification requested: ${c.keeper?.ask ?? ''}`, c.messageId);
      c.budget.resumeAfterUser(); this.finish(c, { answered: true });
      return this.start('change', message, c.row.created_by, c.row.app_id!);
    }
    // An answer is an option index, an option label, or the person's own words ("Something else"). Unanswered
    // questions take the best guess, like the preselected option in the panel.
    c.answers = c.plan!.questions.map(q => {
      const supplied = body.justBuildIt ? q.guess : body.answers?.[q.id] ?? q.guess;
      const option = typeof supplied === 'number' ? q.options[supplied] : q.options.find(o => o.label === supplied);
      if (option) return { question: q.question, answer: option.label };
      const own = typeof supplied === 'string' ? supplied.trim() : '';
      if (!own || own.length > 300) throw new JobError(400, `Choose an answer for ${q.id}, or write one under 300 characters.`);
      return { question: q.question, answer: `In their own words: ${own}` };
    });
    // Corrected assumptions ("I'll also assume…"), keyed by the guess's index.
    for (const [key, text] of Object.entries(body.assumptions ?? {})) {
      const before = c.plan!.guesses[Number(key)], after = text.trim();
      if (before === undefined || !after || after.length > 300) throw new JobError(400, 'Correct an assumption with up to 300 characters.');
      if (after !== before) c.answers.push({ question: `You assumed: ${before}`, answer: `Correction: ${after}` });
    }
    this.db.prepare('UPDATE jobs SET answers = ? WHERE id = ?').run(JSON.stringify(c.answers), id);
    c.budget.resumeAfterUser(); this.arm(c);
    const resume = c.resume; c.resume = undefined;
    void this.guard(c, resume);
  }
  /** Why a job ended without an app, for the job meta (design/timing words only, never row content). */
  note(c: JobContext, why: string) { (c.problemLog ??= []).push({ stage: 'final', problems: [why] }); }
  canRepair(c: JobContext, task: Task) {
    return this.alive(c) && c.budget.hasAttemptCapacity('repair') && c.budget.remainingActiveMs() > Math.max(1, task.duration);
  }
  async call(c: JobContext, task: Task, repair?: string[], retryBusy = true): Promise<any> {
    if (repair) (c.problemLog ??= []).push({ stage: task.stage, problems: repair.map(loggedProblem).slice(0, 12) });
    if (repair && !this.canRepair(c, task)) throw new SpecError(['No repair budget or time remains']);
    const purpose = repair ? 'repair' : task.purpose;
    let retriedMalformed = false;
    let retry = false;
    for (let attempt = 0; ; attempt++) {
      if (!this.alive(c)) throw new Error('expired');
      const chosen = MODELS[c.choice ?? 'gemini'];
      const model = (this.options.provider ?? this.options.claude)!.offline ? 'fixture-offline' : task.purpose === 'keeper' ? chosen.keeper : chosen.main;
      const provider = model.startsWith('claude-') || !this.options.provider ? this.options.claude! : this.options.provider;
      await this.limiter.acquire(model, c.budget, c.controller.signal);
      if (repair && !retry && !this.canRepair(c, task)) throw new SpecError(['Not enough time remains after queuing the repair']);
      let original = task.prompt;
      if (task.stage === 'edit' && task.purpose === 'build' && c.original) {
        const maySeeReal = maySeeAppData(this, c);
        if (task.sawRealRows && !maySeeReal) throw new JobError(409, 'AI access to app data changed while this was building. Retry your change.');
        const shape = dataShape(this, c, c.original, maySeeReal);
        task.sawRealRows ||= shape.some(col => col.realExamples?.length);
        original = { ...original, untrusted: { ...original.untrusted, data_shape: shape } };
      }
      const prompt = repair ? repairPrompt({ stage: task.stage, original, previous: task.previous?.content, problems: repair }) : original;
      try {
        const result = await provider.execute({ requestId: c.row.id, appId: c.row.app_id, purpose,
          model, thinking: task.thinking, maxInputTokens: 100_000, maxOutputTokens: 12_000,
          payload: { ...prompt, system: prompt.system + modelNotes(model), responseSchema: geminiSchema(task.schema) } },
          { budget: c.budget, signal: c.controller.signal, retry });
        task.duration = result.durationMs;
        task.totalMs = (task.totalMs ?? 0) + result.durationMs;
        if (!this.alive(c)) throw new Error('expired');
        let decoded: unknown;
        try { decoded = typeof result.content === 'string' ? JSON.parse(result.content) : result.content; }
        catch {
          task.previous = { content: result.content, parsed: false };
          throw new SpecError(['Answer must be valid JSON']);
        }
        if (repair && !repair.every(fixedExampleProblem) && task.previous?.parsed && isDeepStrictEqual(decoded, task.previous.content)) {
          this.note(c, 'The repair returned the same answer as the previous call');
          throw new RepeatedRepairError(repair);
        }
        task.previous = { content: decoded, parsed: true };
        const { value, fixes } = normalizeAnswer(decoded, task.schema, c.original?.pieces.map(p => p.id) ?? []);
        c.fixes.push(...fixes);
        return task.schema.parse(value);
      } catch (e) {
        if (e instanceof MeasuredAiError) {
          task.duration = e.durationMs ?? task.duration;
          task.totalMs = (task.totalMs ?? 0) + (e.durationMs ?? 0);
          if (e.errorCode === 'malformed_response' && !retriedMalformed && this.alive(c) && c.budget.hasAttemptCapacity(purpose, true)) {
            retriedMalformed = true;
            retry = true;
            continue;
          }
          if (retryBusy && (['rate_limited', 'provider_unavailable'].includes(e.errorCode) || (e.errorCode === 'provider_error' && attempt < 1)) && attempt < 2) { // decision E: busy or down → retry within the budget (an unexplained error once)
            const ms = (this.options.backoffMs ?? 500) * (attempt + 1);
            if (c.budget.remainingActiveMs() > ms + Math.max(1, task.duration) && c.budget.hasAttemptCapacity(purpose)) {
              retry = false;
              await delay(ms, c.controller.signal);
              continue;
            }
          }
        }
        if (e instanceof z.ZodError) throw new SpecError(problemsOf(e));
        throw e;
      } finally { this.db.prepare('UPDATE jobs SET budget = ?, meta = ? WHERE id = ?').run(JSON.stringify(c.budget.snapshot()), JSON.stringify(this.metadata(c)), c.row.id); }
    }
  }
  async parsed(c: JobContext, task: Task, repair?: string[]): Promise<any> {
    try { return await this.call(c, task, repair, task.purpose !== 'keeper'); }
    catch (e) {
      if (task.purpose === 'keeper' || !this.canRepair(c, task)) throw e;
      return this.parsed(c, task, problemsOf(e));
    }
  }
  private storedDraftRows(appId: string, collection: string) {
    return this.db.prepare('SELECT id, rev, row, provided FROM app_data WHERE app_id = ? AND collection = ? AND is_sample = 1 ORDER BY created_at, id')
      .all(appId, collection) as { id: string; rev: number; row: string; provided: number }[];
  }
  prepareDraftRows(c: JobContext, spec: AppSpec, sample: (Build['sample'][number] & { path?: string })[] = []): DraftRows {
    const provided = new Set<string>();
    const seen = new Set<string>();
    const seeds = sample.map((s, i) => {
      const path = s.path ?? `sample.${i}`;
      const collection = spec.collections.find(col => col.id === s.collection);
      if (!collection) throw new SpecError([`${path}.collection: no collection "${s.collection}"`]);
      if (seen.has(s.collection)) throw new SpecError([`${path}.collection: give one batch for collection "${s.collection}"`]);
      seen.add(s.collection);
      if (s.provided) provided.add(s.collection);
      const fields = new Set(collection.fields.map(f => f.id));
      // An edit sees the person's rows with a _ref and sensitive values shown as "[kept]" (change.ts dataShape).
      // Put the real values back by _ref, so re-sending the list to change one row never wipes the others.
      const kept = c.row.app_id && s.provided ? this.storedDraftRows(c.row.app_id, s.collection).filter(r => r.provided) : [];
      const rows = s.rows.flatMap((row, j) => {
        let value: unknown;
        try { value = JSON.parse(row); } catch { /* Invalid invented examples can fall back to the generator. */ }
        const where = `${path}.rows.${j}`;
        if (!value || typeof value !== 'object' || Array.isArray(value)) {
          if (s.provided) throw new SpecError([`${where}: encode a row as a JSON object`]);
          return [];
        }
        if (s.provided && (Object.hasOwn(value, '_ref') || Object.values(value).includes('[kept]'))) {
          const { _ref: ref, ...rest } = value as Record<string, unknown>;
          let original: Record<string, unknown> | undefined;
          try { original = typeof ref === 'number' && kept[ref] ? JSON.parse(kept[ref].row) : undefined; } catch { /* stored rows are JSON */ }
          for (const [key, v] of Object.entries(rest)) if (v === '[kept]') { if (original?.[key] != null) rest[key] = original[key]; else delete rest[key]; }
          value = rest;
        }
        const unknown = Object.keys(value as object).filter(key => !fields.has(key));
        if (unknown.length) throw new SpecError(unknown.map(key => `${where}: unknown field ${JSON.stringify(key)} in collection "${s.collection}"`));
        return [value];
      });
      return { ...s, rows };
    });
    const { rows, report } = guardSeedRows(spec, c.row.app_id ?? c.row.id, seeds);
    const replacements: DraftRows['replacements'] = {};
    const fills: DraftRows['fills'] = {};
    if (c.row.app_id) for (const col of spec.collections) {
      const stored = this.storedDraftRows(c.row.app_id, col.id);
      const existing = stored.map(r => JSON.parse(r.row) as Record<string, unknown>);
      if (provided.has(col.id)) {
        if (stored.some(r => !r.provided) || !isDeepStrictEqual(existing, rows[col.id])) {
          replacements[col.id] = stored.map(({ id, rev }) => ({ id, rev }));
        }
        continue;
      }
      const prior = c.original?.collections.find(collection => collection.id === col.id);
      if (!stored.length && !prior) continue;
      const added = prior ? col.fields.filter(f => !prior.fields.some(old => old.id === f.id)) : [];
      const changed: DraftRows['fills'][string] = [];
      rows[col.id] = existing.map((row, index) => {
        const { id, rev, provided } = stored[index];
        if (provided || !added.length) return row;
        const next = fillSampleFields(c.row.app_id!, col.id, added, row, index);
        if (next !== row) changed.push({ id, rev, index });
        return next;
      });
      if (changed.length) fills[col.id] = changed;
    }
    return { rows, replacements, fills, provided: [...provided], report: c.row.kind === 'create' ? report : report.filter(r => provided.has(r.collection)) };
  }
  async hold(c: JobContext, checked: Checked, draft?: DraftRows, rowsOnly = false) {
    if (!this.alive(c)) throw new Error('expired');
    if (checked.problems.length || !checked.spec || !checked.source || !checked.bundle) throw new SpecError(checked.problems);
    const { rows, report, replacements, fills, provided } = draft ?? this.prepareDraftRows(c, checked.spec);
    c.seedReport = report;
    const pending: Pending = { id: newId('rev'), spec: checked.spec, source: checked.source, bundle: checked.bundle, rows, replacements, fills, provided,
      rowsOnly, expiresAt: Date.now() + (this.options.previewTimeoutMs ?? 10_000) };
    c.pending = pending;
    this.db.prepare('UPDATE jobs SET pending_revision = ? WHERE id = ?').run(JSON.stringify(pending), c.row.id);
    this.db.prepare('DELETE FROM job_frames WHERE job_id = ?').run(c.row.id);
    this.event(c, 'checking', 'Checking it opens…');
    clearTimeout(c.previewTimer);
    c.previewTimer = setTimeout(() => { this.note(c, `the sealed preview didn't report within ${(this.options.previewTimeoutMs ?? 10_000) / 1000} s`); this.fail(c); }, this.options.previewTimeoutMs ?? 10_000);
    c.previewTimer.unref();
  }
  preview(id: string, revisionId: string, ok: boolean, error?: string, pieceId?: string) {
    const c = this.context(id);
    const pending = c.pending;
    if (!pending || pending.id !== revisionId || c.row.state !== 'checking') throw new JobError(409, 'This preview is no longer current.');
    if (!this.alive(c) || Date.now() >= pending.expiresAt) { this.note(c, `time ran out before the preview reported (${ok ? 'it opened' : 'it crashed'})`); this.fail(c); return; }
    clearTimeout(c.previewTimer);
    if (ok) {
      try { this.save(c); } catch (e) { this.note(c, `saving failed: ${String((e as Error).message).slice(0, 200)}`); this.fail(c, e instanceof JobError ? e.message : undefined); throw e; }
      return;
    }
    c.pending = undefined;
    this.db.prepare('UPDATE jobs SET pending_revision = NULL WHERE id = ?').run(id);
    this.db.prepare('DELETE FROM job_frames WHERE job_id = ?').run(id);
    this.event(c, 'checking', 'Checking it opens…');
    const message = (error ?? 'crashed').slice(0, 2000);
    const problems = message.split('\n');
    if (!pieceId && problems.every(fixedExampleProblem)) {
      void this.guard(c, () => this.repairExamples(c, pending, problems));
    } else {
      pieceId ??= message.match(/piece "([a-z][a-z0-9_]{0,47})"/)?.[1];
      void this.guard(c, () => c.repairPreview!([`preview${pieceId ? ` piece "${pieceId}"` : ''}: ${message}`], pieceId));
    }
  }
  private async repairExamples(c: JobContext, pending: Pending, problems: string[]) {
    const repairs = c.exampleRepairs ??= new Map<string, ExampleRepair>();
    const { spec, rows, provided = [], replacements = {}, fills = {} } = pending;
    const requests = [c.row.request, ...(c.answers ?? []).flatMap(({ answer }) => {
      const own = /^(?:In their own words|Correction): (.+)$/s.exec(answer);
      return own ? [own[1]] : [];
    })];
    if (c.row.app_id) {
      const first = this.db.prepare('SELECT prompt FROM versions WHERE app_id = ? ORDER BY n LIMIT 1').pluck().get(c.row.app_id);
      if (typeof first === 'string') requests.push(first);
    }
    const supplied = spec.collections.map(collection => ({ collection,
      rows: provided.includes(collection.id) ? rows[collection.id] : c.row.app_id
        ? this.storedDraftRows(c.row.app_id, collection.id).filter(row => row.provided).map(row => JSON.parse(row.row)) : [],
    })).filter(batch => batch.rows.length);
    const drops = new Map<string, Set<number>>();
    const droppedKeys = new Set<string>();
    const newRepairs = new Map<string, ExampleRepair>();
    for (const problem of problems) {
      const { id, index, label } = fixedExampleProblem(problem)!;
      const example = spec.logic.find(logic => logic.id === id)?.examples[index];
      if (!example) throw new SpecError([label]);
      let originalIndex = index;
      for (let i = 0; i <= originalIndex; i++) if (repairs.get(`${id}.${i}`) === 'dropped') originalIndex++;
      const key = `${id}.${originalIndex}`;
      const previous = repairs.get(key);
      const protectedExample = expectFromPerson(example, requests);
      // Only a second mismatch after repair can drop a plan example. The preview has already run all type and
      // boundary checks. Examples tied to the person's values stay fixed, even if a repair changes the sample rows.
      if (!previous) newRepairs.set(key, protectedExample ? 'protected' : 'attempted');
      else {
        if (previous === 'protected' || protectedExample) throw new SpecError([label]);
        const indices = drops.get(id) ?? new Set();
        indices.add(index);
        drops.set(id, indices);
        droppedKeys.add(key);
      }
    }
    if (!drops.size) {
      for (const [key, state] of newRepairs) repairs.set(key, state);
      // An example built from the person's own numbers that reads the app's rows can only pass when those rows are
      // theirs. If the rows are made up, the fix is the rows, not the formula: say so, or the repair only edits code.
      const invented = spec.collections.filter(col => !supplied.some(batch => batch.collection.id === col.id)).map(col => `"${col.id}"`);
      const readsRows = problems.some(problem => {
        const { id, index } = fixedExampleProblem(problem)!;
        const example = spec.logic.find(logic => logic.id === id)?.examples[index];
        return !!example && !Object.hasOwn(example.ctx, 'rows') && exampleUsesSuppliedValues(example, requests, supplied);
      });
      const hints = readsRows && invented.length ? [`These examples use values the person gave, but they read the app's rows, and the rows in ${invented.join(', ')} are made up. `
        + (c.row.kind === 'create'
          ? 'Put the rows or values the person gave in sample for that collection with provided: true (every row they gave, in their order, no made-up rows), then check the formula against them.'
          : 'Use set_rows to load the rows or values the person gave into that collection (every row they gave, in their order, no made-up rows), then check the formula against them.')] : [];
      await c.repairPreview!([...problems, ...hints], null); // Route to the formula writer even if a diagnostic mentions custom code.
      return;
    }
    for (const key of droppedKeys) {
      repairs.set(key, 'dropped');
      const [id, index] = key.split('.');
      c.fixes.push({ where: `logic.${id}.examples.${index}`, before: 'fixed expected value', after: '', rule: 'plan example disagreed' });
    }
    const candidate = { ...spec, logic: spec.logic.map(logic => ({ ...logic,
      examples: logic.examples.filter((_, index) => !drops.get(logic.id)?.has(index)),
    })) };
    const checked = await this.checkCandidate(c, candidate);
    await this.hold(c, checked, { rows, provided, replacements, fills, report: c.seedReport ?? [] }, pending.rowsOnly);
  }
  save(c: JobContext) {
    if (!this.alive(c)) { this.fail(c); return; }
    const p = c.pending!;
    this.db.transaction(() => {
      const first = { kind: c.row.kind === 'create' ? 'generate' as const : 'edit' as const, prompt: c.row.request,
        summary: c.note ?? (c.row.kind === 'create' ? `Built ${p.spec.title}.` : 'Updated preferences'), spec: p.spec, source: p.source, bundle: p.bundle,
        createdBy: c.row.created_by, health: 'ok' as const, meta: this.metadata(c) };
      let version;
      if (c.row.kind === 'create') {
        const created = createApp(this.db, { title: p.spec.title, ownerId: c.row.created_by, first });
        c.row.app_id = created.app.id; version = created.version;
        this.db.prepare('UPDATE jobs SET app_id = ? WHERE id = ?').run(c.row.app_id, c.row.id);
        c.messageId = newId('msg');
        this.db.prepare("INSERT INTO messages (id, app_id, role, text, created_by, created_at, job_id) VALUES (?, ?, 'person', ?, ?, ?, ?)")
          .run(c.messageId, c.row.app_id, c.row.request, c.row.created_by, now(), c.row.id);
      } else {
        const app = getApp(this.db, c.row.app_id!)!;
        if (app.draft_version_id !== c.row.base_version_id || app.revision !== c.row.base_revision) throw new JobError(409, 'The draft changed while this was building. Retry your change.');
      }
      const rowNotes: string[] = [];
      for (const [collection, rows] of Object.entries(p.rows)) {
        const fills = Object.hasOwn(p.fills ?? {}, collection) ? p.fills![collection] : undefined;
        if (fills) {
          const update = this.db.prepare(`UPDATE app_data SET row = ?, rev = rev + 1, updated_by = ?, updated_at = ?
            WHERE id = ? AND app_id = ? AND collection = ? AND rev = ? AND is_sample = 1 AND provided = 0`);
          const timestamp = now();
          for (const { id, rev, index } of fills) {
            const result = update.run(JSON.stringify(rows[index]), c.row.created_by, timestamp, id, c.row.app_id, collection, rev);
            if (!result.changes) throw new JobError(409, 'The draft rows changed while this was building. Retry your change.');
          }
          continue;
        }
        const previous = Object.hasOwn(p.replacements ?? {}, collection) ? p.replacements![collection] : undefined;
        let removed = 0;
        let sampleOnly = false;
        if (previous) {
          const existing = this.storedDraftRows(c.row.app_id!, collection);
          if (!isDeepStrictEqual(previous, existing.map(({ id, rev }) => ({ id, rev })))) throw new JobError(409, 'The draft rows changed while this was building. Retry your change.');
          removed = this.db.prepare('DELETE FROM app_data WHERE app_id = ? AND collection = ? AND is_sample = 1').run(c.row.app_id, collection).changes;
          sampleOnly = existing.every(row => !row.provided);
        } else {
          if (c.original?.collections.some(prior => prior.id === collection)) continue;
          if (this.db.prepare('SELECT 1 FROM app_data WHERE app_id = ? AND collection = ? AND is_sample = 1').get(c.row.app_id, collection)) continue;
        }
        // All rows in a batch share a timestamp. Sort their ids in input order, including ties.
        const batch = newId('row'), timestamp = now(), digits = String(rows.length).length;
        const provided = Number(p.provided?.includes(collection) ?? false);
        const insert = this.db.prepare('INSERT INTO app_data (id, app_id, collection, row, is_sample, created_by, created_at, updated_at, provided) VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?)');
        rows.forEach((row, i) => insert.run(`${batch}_${String(i).padStart(digits, '0')}`, c.row.app_id, collection, JSON.stringify(row), c.row.created_by, timestamp, timestamp, provided));
        if (p.rowsOnly && previous && (removed || rows.length)) {
          const label = p.spec.collections.find(col => col.id === collection)!.label;
          const oldRows = rowCount(removed, sampleOnly ? 'sample row' : 'draft row');
          if (!removed) rowNotes.push(`Added ${rowCount(rows.length)} to ${label}.`);
          else if (!rows.length) rowNotes.push(`Cleared ${oldRows} from ${label}.`);
          else rowNotes.push(`Replaced ${oldRows} in ${label} with ${rowCount(rows.length)}.`);
        }
      }
      if (!version) {
        // A visible row replacement gets its own draft version so version-based viewers can refresh.
        if (p.rowsOnly) {
          if (!rowNotes.length) throw new JobError(409, 'No draft rows changed.');
          first.summary = rowNotes.join(' ');
        }
        const latest = this.db.prepare('SELECT id FROM versions WHERE app_id = ? ORDER BY n DESC LIMIT 1').pluck().get(c.row.app_id);
        version = addVersion(this.db, c.row.app_id!, { ...first, basedOnId: c.row.base_version_id !== latest ? c.row.base_version_id : null });
      }
      this.db.prepare('UPDATE messages SET version_id = ?, note = ? WHERE id = ?').run(version.id, first.summary, c.messageId);
      this.db.prepare("INSERT INTO messages (id, app_id, role, text, version_id, created_at, job_id) VALUES (?, ?, 'amphion', ?, ?, ?, ?)")
        .run(newId('msg'), c.row.app_id, first.summary, version.id, now(), c.row.id);
      this.db.prepare('UPDATE apps SET title = ? WHERE id = ?').run(p.spec.title, c.row.app_id);
      this.db.prepare('DELETE FROM app_memory WHERE app_id = ?').run(c.row.app_id);
      this.db.prepare('UPDATE jobs SET pending_revision = NULL WHERE id = ?').run(c.row.id);
      this.finish(c, { appId: c.row.app_id, versionId: version.id, ...(p.rowsOnly ? { answer: first.summary } : {}),
        pieceIds: p.spec.pieces.filter(piece => !c.original || JSON.stringify(c.original.pieces.find(old => old.id === piece.id)) !== JSON.stringify(piece)).map(piece => piece.id) });
    })();
  }
  async checked(c: JobContext, spec: AppSpec) {
    if (c.exampleRepairs?.size) spec = { ...spec, logic: spec.logic.map(logic => ({ ...logic,
      examples: logic.examples.filter((_, index) => c.exampleRepairs!.get(`${logic.id}.${index}`) !== 'dropped'),
    })) };
    return this.checkCandidate(c, spec);
  }
  private async checkCandidate(c: JobContext, spec: AppSpec) {
    this.event(c, 'checking', 'Checking it opens…');
    return checkAll(spec, { connections: new Set(this.db.prepare('SELECT id FROM send_connections WHERE approved = 1').pluck().all() as string[]) });
  }
}
export function problemsOf(e: unknown): string[] {
  if (e instanceof RepeatedRepairError) throw e;
  if (e instanceof SpecError) return e.problems;
  if (e instanceof z.ZodError) return e.issues.map(i => `${i.path.join('.')}: ${i.message}`);
  throw e;
}
