import { describe, expect, it } from 'vitest';
import { PlanSchema, KeeperSchema } from '../server/harness/contract.js';
import { planFor, buildFor, examplesBlock } from '../server/harness/text/examples-block.js';
import { KIT_MANUAL } from '../server/harness/text/kit-manual.js';
import { RULES } from '../server/harness/text/rules.js';
import { KEEPER_EXAMPLES, KEEPER_RULES } from '../server/harness/text/keeper.js';
import { buildPrompt, editPrompt, stablePrefix, planPrompt } from '../server/harness/prompts.js';
import { HARNESS_EXAMPLES } from '../shared/examples.js';
import { PieceSchema, ICON_NAMES } from '../shared/app-spec.js';
import { QUERIES } from '../server/company/queries.js';

describe('prompt material', () => {
  it('has no placeholders left', () => {
    for (const t of [RULES, KIT_MANUAL, examplesBlock(), KEEPER_RULES, KEEPER_EXAMPLES]) expect(t).not.toMatch(/TODO\(claude\)/);
  });
  it('discloses made-up samples and preserves draft rows while replacements are missing', () => {
    const example = HARNESS_EXAMPLES[0];
    const plan = planFor(example);
    const app = example.answer;
    const request = 'Use the rows I pasted from my sheet';
    for (const prompt of [buildPrompt({ request, plan }), editPrompt({ request, app, exchanges: [] })]) {
      expect(prompt.system).toContain('use made-up samples for a new collection and say so in the reply');
      expect(prompt.system).toContain('keep its rows until the replacements arrive');
    }
    expect(editPrompt({ request, app, exchanges: [] }).request).toContain('Give an empty array only when the person asks to clear the draft rows.');
    expect(KEEPER_RULES).toContain('ask: one short question if a replacement depends on rows');
  });
  it('each example plan is valid and agrees with its app (same ids, kinds, order)', () => {
    for (const ex of HARNESS_EXAMPLES) {
      const plan = planFor(ex);
      expect(PlanSchema.safeParse(plan).success).toBe(true);
      expect(plan.outline.map((o) => `${o.id}:${o.kind}`)).toEqual(ex.answer.pieces.map((p) => `${p.id}:${p.kind}`));
      expect(buildFor(ex)).not.toHaveProperty('capabilities');
    }
  });
  it('the kit manual names every piece kind and every icon', () => {
    const kinds = PieceSchema.options.map((o) => o.shape.kind.value);
    for (const k of kinds) expect(KIT_MANUAL).toMatch(new RegExp(`^- ${k}:`, 'm'));
    for (const i of ICON_NAMES) expect(KIT_MANUAL).toMatch(new RegExp(`\\b${i}\\b`));
  });
  it('the stable prefix is byte-identical between calls and lists every company query', () => {
    expect(stablePrefix()).toBe(stablePrefix());
    expect(planPrompt({ request: 'a' }).stablePrefix).toBe(planPrompt({ request: 'b' }).stablePrefix);
    for (const q of QUERIES) {
      const line = stablePrefix().split('\n').find((l) => l.startsWith(`- ${q.name}(`))!;
      expect(line).toBeDefined();
      for (const c of q.columns) expect(line).toContain(`${c.name}: ${c.type}${c.type === 'select' ? ` [${c.values!.join(', ')}]` : ''}`);
      expect(line.includes('Contains patient details.')).toBe(q.patientDetails);
    }
  });
  it('every keeper example answer fits the keeper contract', () => {
    const answers = [...KEEPER_EXAMPLES.matchAll(/<answer>(.*)<\/answer>/g)].map((m) => JSON.parse(m[1]));
    expect(answers.length).toBeGreaterThanOrEqual(8);
    for (const a of answers) expect(KeeperSchema.safeParse(a).success, JSON.stringify(a)).toBe(true);
  });
});
