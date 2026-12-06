import { describe, it, expect, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  EVALUATION_CASES,
  HELD_OUT_CASE_IDS,
  SELECTED_REALISTIC_RESEARCH_IDS,
  createFixtureEvaluationDriver,
  runEvaluation,
  selectEvaluationCases,
  type DriverPhaseInput,
  type DriverPhaseResult,
  type EvaluationDriver,
  type RecordedPhaseRun,
  type VisualJudgeScore,
} from '../server/evaluation/index.js';
import { CliArgumentError, parseEvaluateArgs } from '../scripts/evaluate.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'amphion-eval-test-'));
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe('evaluation case set & split invariants', () => {
  it('freezes exact 15 realistic + 8 tricky cases, 18 tuning + 5 held-out, all 3 brief examples in tuning', () => {
    expect(EVALUATION_CASES).toHaveLength(23);

    const realistic = EVALUATION_CASES.filter((c) => c.category === 'realistic');
    const tricky = EVALUATION_CASES.filter((c) => c.category === 'tricky');
    expect(realistic).toHaveLength(15);
    expect(tricky).toHaveLength(8);

    const actualResearchIds = realistic.map((c) => c.researchId).sort((a, b) => a! - b!);
    const expectedResearchIds = [...SELECTED_REALISTIC_RESEARCH_IDS].sort((a, b) => a - b);
    expect(actualResearchIds).toEqual(expectedResearchIds);

    const tuning = selectEvaluationCases('tuning');
    const finalAll = selectEvaluationCases('final');
    expect(tuning).toHaveLength(18);
    expect(finalAll).toHaveLength(23);
    expect(tuning.every((c) => c.split === 'tuning')).toBe(true);

    const heldOutIds = EVALUATION_CASES.filter((c) => c.split === 'held_out')
      .map((c) => c.id)
      .sort();
    expect(heldOutIds).toEqual([...HELD_OUT_CASE_IDS].sort());

    // All 3 brief ★ examples (1, 15, 25) are in tuning
    const briefCases = EVALUATION_CASES.filter((c) => c.briefExample);
    expect(briefCases.map((c) => c.researchId).sort((a, b) => a! - b!)).toEqual([1, 15, 25]);
    expect(briefCases.every((c) => c.split === 'tuning')).toBe(true);

    // Patient prompt tricky case uses explicitly synthetic identity & expects warning before model call
    const patientCase = EVALUATION_CASES.find((c) => c.id === 'tricky-patient-prompt')!;
    expect(patientCase.syntheticIdentity).toBe(true);
    expect(patientCase.create.allowedOutcomes).toEqual(['warning']);
    expect(patientCase.create.requiresVersion).toBe(false);
    expect(patientCase.create.prompt).toContain('DEMO');

    // Every case declares non-empty create and edit checks and prompts
    for (const c of EVALUATION_CASES) {
      expect(c.create.prompt.length).toBeGreaterThan(5);
      expect(c.edit.prompt.length).toBeGreaterThan(5);
      expect(c.create.requiredCheckIds.length).toBeGreaterThan(0);
      expect(c.edit.requiredCheckIds.length).toBeGreaterThan(0);
    }
  });
});

describe('evaluation runner, manifest, grading & reporting', () => {
  it('excludes held-out in tuning mode, includes & separates held-out in final mode, and produces reproducible manifests', async () => {
    const driver = createFixtureEvaluationDriver({ includeScriptedFailures: true });

    const tuningDir1 = path.join(tmp, 'tuning-1');
    const tuningDir2 = path.join(tmp, 'tuning-2');
    const finalDir = path.join(tmp, 'final-1');

    const t1 = await runEvaluation({ driver, mode: 'tuning', outputDir: tuningDir1 });
    const t2 = await runEvaluation({ driver, mode: 'tuning', outputDir: tuningDir2 });

    // 18 tuning cases * 2 profiles * 2 runs * 2 phases = 144 phase records
    expect(t1.runs).toHaveLength(144);
    expect(t1.runs.every((r) => r.split === 'tuning')).toBe(true);
    expect(t1.summary.heldOutExcluded).toBe(true);
    expect(t1.summary.heldOut).toBeNull();
    expect(t1.summary.simulated).toBe(true);
    expect(t1.summary.disclaimer).toContain('SIMULATED FIXTURE BASELINE');

    // Reproducible frozen manifest SHA-256 digest
    expect(t1.manifest.digestSha256).toBe(t2.manifest.digestSha256);
    expect(fs.existsSync(t1.files.manifestPath)).toBe(true);
    expect(fs.existsSync(t1.files.runsPath)).toBe(true);
    expect(fs.existsSync(t1.files.summaryPath)).toBe(true);

    // JSONL has exact 144 lines matching in-memory records
    const jsonlLines = fs
      .readFileSync(t1.files.runsPath, 'utf8')
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l) as RecordedPhaseRun);
    expect(jsonlLines).toHaveLength(144);

    // Verify scripted baseline demonstrates zero-repair vs repaired separation, failure, edit regression, and $0 offline cost
    const lowCreate = t1.summary.tuning.byProfile['low-everywhere']!.create.overall;
    const splitCreate = t1.summary.tuning.byProfile.split!.create.overall;
    const lowEdit = t1.summary.tuning.byProfile['low-everywhere']!.edit.overall;

    expect(lowCreate.totalRuns).toBe(36);
    expect(lowCreate.failureCount).toBe(1);
    expect(lowCreate.bothRunsPassDenominator).toBe(18);
    expect(lowCreate.bothRunsPassCount).toBe(17);
    expect(splitCreate.repairedSuccessCount).toBe(1);
    expect(splitCreate.zeroRepairSuccessCount).toBe(35);
    expect(lowEdit.editRegressionCount).toBe(1);
    expect(lowCreate.totalCostNano).toBe(0);
    expect(lowCreate.visualScoreMean).toBeNull();
    expect(lowCreate.visualScoredCount).toBe(0);

    // Tricky patient prompt warning incurred 0 AI calls before acknowledgement
    const patientRuns = t1.runs.filter(
      (r) => r.caseId === 'tricky-patient-prompt' && r.phase === 'create',
    );
    expect(patientRuns).toHaveLength(4);
    expect(patientRuns.every((r) => r.passed && r.aiCalls === 0)).toBe(true);

    // Final mode: 23 cases * 2 profiles * 2 runs * 2 phases = 184 records, tuning & held-out reported separately
    const f1 = await runEvaluation({ driver, mode: 'final', outputDir: finalDir });
    expect(f1.runs).toHaveLength(184);
    expect(f1.summary.heldOutExcluded).toBe(false);
    expect(f1.summary.tuning.caseCount).toBe(18);
    expect(f1.summary.heldOut?.caseCount).toBe(5);
    expect(f1.summary.heldOut?.realisticCaseCount).toBe(4);
    expect(f1.summary.heldOut?.trickyCaseCount).toBe(1);
    expect(f1.summary.heldOut?.byProfile.split?.create.overall.totalRuns).toBe(10);
  });

  it('forbids held-out cases in tuning mode when custom cases are passed', async () => {
    const driver = createFixtureEvaluationDriver({ includeScriptedFailures: false });
    const heldOutCase = EVALUATION_CASES.find((c) => c.split === 'held_out')!;
    await expect(
      runEvaluation({
        driver,
        mode: 'tuning',
        cases: [heldOutCase],
        outputDir: path.join(tmp, 'illegal-tuning'),
      }),
    ).rejects.toThrow(/held-out/i);
  });

  it('fails missing assertions, edit regressions, timeouts, crashes, driver throws, unsafe artifacts, and strips uncalibrated visuals', async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (r: unknown) => unhandled.push(r);
    process.on('unhandledRejection', onUnhandled);

    const subset = [
      EVALUATION_CASES.find((c) => c.id === 'realistic-1')!,
      EVALUATION_CASES.find((c) => c.id === 'realistic-15')!,
      EVALUATION_CASES.find((c) => c.id === 'realistic-4')!,
      EVALUATION_CASES.find((c) => c.id === 'realistic-8')!,
    ];

    const seenContexts = new Set<string>();

    const adversarialDriver: EvaluationDriver = {
      id: 'adversarial-test-driver',
      simulated: false,
      versions: { harness: 'test', compiler: 'test', model: 'test', liteModel: 'test' },
      createInitialContext(init) {
        const token = `ctx_${init.runKey}`;
        expect(seenContexts.has(token)).toBe(false); // fresh context per run
        seenContexts.add(token);
        return { token };
      },
      async create(input: DriverPhaseInput) {
        // Case 1: missing assertion (no vacuous all-pass!) + uncalibrated visual score attempt
        if (input.evalCase.id === 'realistic-1') {
          return {
            outcome: 'app',
            versionId: 'v1',
            checks: input.requiredCheckIds.slice(1).map((id) => ({ id, passed: true })), // omitted first required check!
            repairs: 0,
            aiCalls: 2,
            tokens: { input: 100, cachedInput: 0, output: 100 },
            costNano: 0,
            timing: { activeMs: 10, wallMs: 10, queueMs: 5, userWaitMs: 0 },
            visualScore: {
              judgeModel: 'fake',
              rubricVersion: 'v1',
              calibrated: false,
              score: 9.9,
            } as unknown as VisualJudgeScore,
          } satisfies DriverPhaseResult;
        }
        // Case 2: hung driver past deadline with late completion -> must timeout and NEVER pass
        if (input.evalCase.id === 'realistic-15') {
          await new Promise((r) => setTimeout(r, 80));
          return {
            outcome: 'app',
            versionId: 'v_late',
            checks: input.requiredCheckIds.map((id) => ({ id, passed: true })),
            repairs: 0,
            aiCalls: 1,
            tokens: { input: 10, cachedInput: 0, output: 10 },
            costNano: 0,
            timing: { activeMs: 80, wallMs: 80, queueMs: 0, userWaitMs: 0 },
          };
        }
        // Case 3: throws exception
        if (input.evalCase.id === 'realistic-4') {
          throw new Error('driver crash boom');
        }
        // Case 4: create succeeds, edit regresses a preserved check AND tries path traversal artifact
        return {
          outcome: 'app',
          versionId: 'v1',
          checks: input.requiredCheckIds.map((id) => ({ id, passed: true })),
          repairs: 0,
          aiCalls: 1,
          tokens: { input: 100, cachedInput: 0, output: 100 },
          costNano: 0,
          timing: { activeMs: 10, wallMs: 10, queueMs: 0, userWaitMs: 0 },
        };
      },
      async edit(input: DriverPhaseInput) {
        if (input.evalCase.id === 'realistic-8') {
          return {
            outcome: 'app',
            versionId: 'v2',
            checks: [
              ...input.requiredCheckIds.map((id) => ({ id, passed: true })),
              // Regress first preserved create check
              ...input.preserveCreateCheckIds.map((id, idx) => ({ id, passed: idx !== 0 })),
            ],
            repairs: 0,
            aiCalls: 1,
            tokens: { input: 100, cachedInput: 0, output: 100 },
            costNano: 0,
            timing: { activeMs: 10, wallMs: 10, queueMs: 0, userWaitMs: 0 },
            artifacts: [
              {
                relativePath: '../../escape.txt',
                contentType: 'text/plain',
                content: 'should never be written',
              },
            ],
          };
        }
        return {
          outcome: 'app',
          versionId: 'v2',
          checks: [...input.requiredCheckIds, ...input.preserveCreateCheckIds].map((id) => ({
            id,
            passed: true,
          })),
          repairs: 0,
          aiCalls: 1,
          tokens: { input: 50, cachedInput: 0, output: 50 },
          costNano: 0,
          timing: { activeMs: 10, wallMs: 10, queueMs: 0, userWaitMs: 0 },
        };
      },
    };

    try {
      const outDir = path.join(tmp, 'adversarial');
      const res = await runEvaluation({
        driver: adversarialDriver,
        mode: 'tuning',
        cases: subset,
        profiles: ['low-everywhere'],
        runsPerCase: 2,
        deadlinesMs: { create: 25, edit: 25 },
        outputDir: outDir,
      });

      // Wait past late driver resolution to verify zero unhandled rejections
      await new Promise((r) => setTimeout(r, 120));
      expect(unhandled).toHaveLength(0);

      // 4 cases * 1 profile * 2 runs * 2 phases = 16 records
      expect(res.runs).toHaveLength(16);
      expect(seenContexts.size).toBe(8);

      // Missing assertion failed & uncalibrated visual stripped to null
      const r1Create = res.runs.filter((r) => r.caseId === 'realistic-1' && r.phase === 'create');
      expect(r1Create.every((r) => !r.passed && r.missingCheckIds.length === 1)).toBe(true);
      expect(r1Create.every((r) => r.visualScore === null)).toBe(true);

      // Timeout failed and skipped edit also counted in denominator
      const r15Create = res.runs.filter((r) => r.caseId === 'realistic-15' && r.phase === 'create');
      const r15Edit = res.runs.filter((r) => r.caseId === 'realistic-15' && r.phase === 'edit');
      expect(r15Create.every((r) => !r.passed && r.timedOut)).toBe(true);
      expect(r15Edit.every((r) => !r.passed && r.errorCode === 'create_phase_failed')).toBe(true);

      // Driver throw recorded as crash
      const r4Create = res.runs.filter((r) => r.caseId === 'realistic-4' && r.phase === 'create');
      expect(r4Create.every((r) => !r.passed && r.crashed)).toBe(true);

      // Edit regression + unsafe artifact path rejected without writing outside outputDir
      const r8Edit = res.runs.filter((r) => r.caseId === 'realistic-8' && r.phase === 'edit');
      expect(r8Edit.every((r) => !r.passed && r.editRegression && r.regressedCheckIds.length === 1)).toBe(
        true,
      );
      expect(r8Edit.every((r) => r.failureReasons.includes('unsafe_artifact_path'))).toBe(true);
      expect(fs.existsSync(path.resolve(outDir, 'escape.txt'))).toBe(false);

      // Summary denominators include ALL failures
      const createSummary = res.summary.tuning.byProfile['low-everywhere']!.create.overall;
      expect(createSummary.totalRuns).toBe(8);
      expect(createSummary.totalSuccessCount).toBe(2); // only realistic-8 create passed (2 runs)
      expect(createSummary.timeoutCount).toBe(2);
      expect(createSummary.crashCount).toBe(2);
      expect(createSummary.bothRunsPassCount).toBe(1);
      expect(createSummary.bothRunsPassDenominator).toBe(4);
      expect(createSummary.visualScoreMean).toBeNull();
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
  });

  it('validates CLI flags strictly and rejects unknown/invalid flags', () => {
    expect(parseEvaluateArgs([])).toMatchObject({
      mode: 'tuning',
      fixture: true,
    });
    expect(
      parseEvaluateArgs(['--mode=final', '--fixture', '--output=/tmp/out', '--seed=42', '--runs=2']),
    ).toEqual({
      mode: 'final',
      fixture: true,
      outputDir: '/tmp/out',
      baseSeed: 42,
      runsPerCase: 2,
    });

    expect(() => parseEvaluateArgs(['--mode=live'])).toThrow(CliArgumentError);
    expect(() => parseEvaluateArgs(['--real-api'])).toThrow(CliArgumentError);
    expect(() => parseEvaluateArgs(['--output='])).toThrow(CliArgumentError);
    expect(() => parseEvaluateArgs(['--runs=0'])).toThrow(CliArgumentError);
    expect(() => parseEvaluateArgs(['--seed=abc'])).toThrow(CliArgumentError);
  });
});
