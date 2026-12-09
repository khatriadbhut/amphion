import { availableForAi } from '../connections/service.js';
import { intentOnly } from './memory.js';
import { BuildSchema, CustomPieceSchema, PlanSchema, type Build, type Plan } from './contract.js';
import { planPrompt, buildPrompt, customPiecePrompt } from './prompts.js';
import { fromBuild } from './assemble.js';
import { SpecError } from '../apps/generator.js';
import { type Harness, type JobContext, type Task, problemsOf } from './jobs.js';
import { THINKING } from './settings.js';

function checkPlan(plan: Plan) {
  const problems: string[] = [];
  for (const f of plan.formulas) for (const [i, e] of f.examples.entries()) {
    try {
      const ctx = JSON.parse(e.ctx); JSON.parse(e.expect);
      if (!ctx || typeof ctx !== 'object' || Array.isArray(ctx)) throw new Error();
    } catch { problems.push(`plan.formulas.${f.id}.examples.${i}: ctx must encode an object and expect must encode valid JSON`); }
  }
  for (const q of plan.questions) if (!q.options[q.guess]) problems.push(`plan.questions.${q.id}.guess: select an existing option index`);
  for (const key of ['outline', 'formulas', 'custom'] as const) if (new Set(plan[key].map(x => x.id)).size !== plan[key].length) problems.push(`plan.${key}: use unique ids`);
  const custom = plan.outline.filter(p => p.kind === 'custom').map(p => p.id).sort();
  if (JSON.stringify(custom) !== JSON.stringify(plan.custom.map(p => p.id).sort())) problems.push('plan.custom: list exactly the custom pieces in the outline');
  if (problems.length) throw new SpecError(problems);
}
async function planCreate(h: Harness, c: JobContext) {
  h.event(c, 'planning', 'Planning the screen…');
  const task: Task = { stage: 'plan', purpose: 'plan', thinking: THINKING.plan, prompt: planPrompt({ available: availableForAi(h.db), request: c.row.request, answers: c.answers }), schema: PlanSchema, duration: 0 };
  c.tasks.push(task);
  let plan: Plan = await h.parsed(c, task);
  for (;;) {
    try {
      if (!plan.decline) {
        checkPlan(plan);
        if (c.answers && !plan.outline.length) throw new SpecError(['outline: provide the pieces using the answers already given']);
      }
      return plan;
    }
    catch (e) { plan = await h.parsed(c, task, problemsOf(e)); }
  }
}
export async function runCreate(h: Harness, c: JobContext) {
  const plan = c.plan = await planCreate(h, c);
  if (plan.decline) { h.finish(c, { decline: plan.decline }); return; }
  const build = () => buildCreate(h, c);
  if (plan.questions.length) {
    clearTimeout(c.deadline); c.budget.pauseForUser();
    c.resume = async () => {
      if (!plan.outline.length) c.plan = await planCreate(h, c);
      if (c.plan?.decline) h.finish(c, { decline: c.plan.decline });
      else await build();
    };
    h.db.prepare('UPDATE jobs SET result = ? WHERE id = ?').run(JSON.stringify({ understood: plan.understood, guesses: plan.guesses, questions: plan.questions, justBuildIt: true }), c.row.id);
    h.event(c, 'waiting_for_answers', 'Waiting for your answers…');
    return;
  }
  await build();
}
async function buildCreate(h: Harness, c: JobContext) {
  const plan = c.plan!;
  h.event(c, 'building', `Building ${plan.outline[0].does}…`);
  const request = { available: availableForAi(h.db), request: c.row.request, answers: c.answers };
  const buildTask: Task = { stage: 'build', purpose: 'build', thinking: THINKING.build, prompt: buildPrompt({ ...request, plan }), schema: BuildSchema, duration: 0 };
  c.tasks.push(buildTask);
  const custom: Record<string, string> = {};
  const customTasks = new Map<string, Task>();
  const buildAndCheck = async () => {
    let build: Build = await h.parsed(c, buildTask);
    // Check the build against the plan before accepting it, independently of custom code.
    for (;;) {
      try { fromBuild(build, plan, {}, c.fixes); return build; }
      catch (e) { build = await h.parsed(c, buildTask, problemsOf(e)); }
    }
  };
  const writeCustom = async (piece: Plan['custom'][number]) => {
    const task: Task = { stage: 'custom', purpose: 'custom_piece', thinking: THINKING.custom, prompt: customPiecePrompt({ ...request, piece, plan }), schema: CustomPieceSchema, duration: 0 };
    customTasks.set(piece.id, task); c.tasks.push(task);
    h.event(c, 'writing_custom', `Writing ${piece.purpose}…`);
    custom[piece.id] = (await h.parsed(c, task)).code;
  };
  let [build] = await Promise.all([buildAndCheck(), Promise.all(plan.custom.map(writeCustom))]);
  const assemble = () => {
    const spec = fromBuild(build, plan, custom, c.fixes);
    spec.brief = intentOnly(h.db, spec.brief, c.row.request);
    return spec;
  };
  const validate = async (initial: string[] = [], pieceId?: string | null) => {
    let problems = initial;
    for (;;) {
      if (problems.length) {
        const matchingCustom = pieceId === null ? undefined : pieceId && customTasks.has(pieceId) ? pieceId : [...customTasks.keys()].find(id => problems.every(p => p.includes(`custom.${id}`) || p.includes(`custom "${id}"`) || p.includes(`custom piece "${id}"`)));
        const task = matchingCustom ? customTasks.get(matchingCustom)! : buildTask;
        if (matchingCustom) {
          const piece = plan.custom.find(p => p.id === matchingCustom)!;
          task.prompt = customPiecePrompt({ ...request, piece, app: assemble() });
          custom[matchingCustom] = (await h.parsed(c, task, problems)).code;
        } else build = await h.parsed(c, task, problems);
      }
      try {
        const spec = assemble();
        const draft = h.prepareDraftRows(c, spec, build.sample);
        const checked = await h.checked(c, spec);
        problems = checked.problems;
        if (!problems.length) { c.note = build.note; await h.hold(c, checked, draft); return; }
      } catch (e) { problems = problemsOf(e); }
      pieceId = undefined;
    }
  };
  c.repairPreview = validate;
  await validate();
}
