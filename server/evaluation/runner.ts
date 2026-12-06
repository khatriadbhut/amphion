/**
 * Generator-neutral evaluation runner for Amphion Step 4a.
 *
 * Guarantees:
 * - Freezes manifest (cases, check IDs, expectations, seeds, versions, SHA-256 digest)
 *   to `manifest.json` BEFORE running any case.
 * - Excludes held-out cases completely in `tuning` mode; includes and separately
 *   summarizes them only in explicit `final` mode.
 * - Creates fresh context per (case, profile, runIndex); runs create then follow-up edit.
 * - Enforces active phase deadlines (30s create / 15s edit by default) even if a driver
 *   ignores AbortSignal, with zero unhandled rejections from late outcomes.
 * - Requires every declared check ID (plus preserved create checks on edits) to be
 *   explicitly observed and passing; missing checks, timeouts, crashes, or driver
 *   exceptions always fail (no vacuous all-pass).
 * - Writes each phase result incrementally to `runs.jsonl` so failures never discard
 *   prior results.
 * - Restricts driver artifacts strictly to `<outputDir>/artifacts/` and never executes
 *   generated code in Node.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { REQUEST_BUDGET_DEFAULTS } from '../ai/budget.js';
import { selectEvaluationCases } from './cases.js';
import {
  SIMULATED_BASELINE_DISCLAIMER,
  buildEvaluationReport,
  type EvaluationSummaryReport,
} from './report.js';
import {
  THINKING_PROFILES,
  THINKING_PROFILE_IDS,
  isEvaluationOutcome,
  type CheckObservation,
  type DriverArtifact,
  type DriverPhaseResult,
  type EvaluationCase,
  type EvaluationDriver,
  type EvaluationMode,
  type EvaluationPhase,
  type FrozenEvaluationManifest,
  type FrozenRunPlanEntry,
  type PhaseExpectation,
  type RecordedPhaseRun,
  type ThinkingProfileConfig,
  type ThinkingProfileId,
  type VisualJudgeScore,
} from './types.js';

export const MANIFEST_VERSION = '1.0.0';
export const RUBRIC_VERSION = 'step4a-v1';
export const DEFAULT_DATA_SEED = 20261206;
export const DEFAULT_BASE_SEED = 20261206;
export const DEFAULT_RUNS_PER_CASE = 2;

export interface RunEvaluationOptions {
  driver: EvaluationDriver;
  outputDir: string;
  mode?: EvaluationMode;
  profiles?: readonly ThinkingProfileId[];
  runsPerCase?: number;
  baseSeed?: number;
  dataSeed?: number;
  /** Optional explicit case list override (defaults to frozen tuning or final set). */
  cases?: readonly EvaluationCase[];
  deadlinesMs?: {
    create?: number;
    edit?: number;
  };
  signal?: AbortSignal;
}

export interface RunEvaluationResult {
  readonly manifest: FrozenEvaluationManifest;
  readonly runs: readonly RecordedPhaseRun[];
  readonly summary: EvaluationSummaryReport;
  readonly files: {
    readonly manifestPath: string;
    readonly runsPath: string;
    readonly summaryPath: string;
  };
}

/** Deterministic canonical JSON serialization for stable SHA-256 manifest digests. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  const entries = keys
    .filter((k) => record[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${canonicalJson(record[k])}`);
  return `{${entries.join(',')}}`;
}

export function deriveRunSeed(
  baseSeed: number,
  caseId: string,
  profileId: ThinkingProfileId,
  runIndex: number,
): number {
  const hash = crypto
    .createHash('sha256')
    .update(`${baseSeed}:${caseId}:${profileId}:${runIndex}`)
    .digest();
  return hash.readUInt32BE(0);
}

export function buildFrozenManifest(options: {
  driver: EvaluationDriver;
  mode: EvaluationMode;
  profiles: readonly ThinkingProfileConfig[];
  cases: readonly EvaluationCase[];
  runsPerCase: number;
  baseSeed: number;
  dataSeed: number;
  deadlinesMs: { create: number; edit: number };
}): FrozenEvaluationManifest {
  const runPlan: FrozenRunPlanEntry[] = [];
  for (const evalCase of options.cases) {
    for (const profile of options.profiles) {
      for (let runIndex = 1; runIndex <= options.runsPerCase; runIndex += 1) {
        const seed = deriveRunSeed(options.baseSeed, evalCase.id, profile.id, runIndex);
        runPlan.push({
          runKey: `${evalCase.id}__${profile.id}__r${runIndex}`,
          caseId: evalCase.id,
          split: evalCase.split,
          category: evalCase.category,
          profileId: profile.id,
          runIndex,
          seed,
        });
      }
    }
  }

  const body = {
    manifestVersion: MANIFEST_VERSION,
    rubricVersion: RUBRIC_VERSION,
    dataSeed: options.dataSeed,
    baseSeed: options.baseSeed,
    mode: options.mode,
    simulated: options.driver.simulated,
    simulationNotice: options.driver.simulated ? SIMULATED_BASELINE_DISCLAIMER : null,
    driverId: options.driver.id,
    versions: {
      harness: options.driver.versions.harness || 'unknown',
      compiler: options.driver.versions.compiler || 'unknown',
      model: options.driver.versions.model || 'unknown',
      liteModel: options.driver.versions.liteModel || 'unknown',
    },
    runsPerCase: options.runsPerCase,
    deadlinesMs: options.deadlinesMs,
    profiles: options.profiles,
    cases: options.cases,
    runPlan,
  };

  const digestSha256 = crypto.createHash('sha256').update(canonicalJson(body)).digest('hex');

  return {
    ...body,
    digestSha256,
  };
}

function writeArtifactsSafely(
  outputDir: string,
  runKey: string,
  phase: EvaluationPhase,
  artifacts: readonly DriverArtifact[] | undefined,
): string[] {
  if (!artifacts || artifacts.length === 0) return [];
  const artifactsRoot = path.resolve(outputDir, 'artifacts');
  const saved: string[] = [];

  for (const artifact of artifacts) {
    if (
      !artifact ||
      typeof artifact.relativePath !== 'string' ||
      artifact.relativePath.length === 0 ||
      artifact.relativePath.includes('\0') ||
      artifact.relativePath.includes('\\') ||
      path.isAbsolute(artifact.relativePath)
    ) {
      throw new Error(`Unsafe artifact relativePath: ${String(artifact?.relativePath)}`);
    }
    const normalized = path.posix.normalize(artifact.relativePath);
    if (normalized === '..' || normalized.startsWith('../') || normalized.includes('/../')) {
      throw new Error(`Artifact path escapes output directory: ${artifact.relativePath}`);
    }
    const targetPath = path.resolve(artifactsRoot, runKey, phase, normalized);
    if (!targetPath.startsWith(artifactsRoot + path.sep)) {
      throw new Error(`Resolved artifact path escapes artifact root: ${artifact.relativePath}`);
    }
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, artifact.content);
    saved.push(path.relative(outputDir, targetPath).split(path.sep).join('/'));
  }

  return saved;
}

function sanitizeVisualScore(
  score: VisualJudgeScore | null | undefined,
  simulated: boolean,
): VisualJudgeScore | null {
  // Simulated fixture runs NEVER report visual scores; uncalibrated scores are always null.
  if (simulated || !score || typeof score !== 'object') return null;
  if (
    score.calibrated !== true ||
    typeof score.judgeModel !== 'string' ||
    score.judgeModel.length === 0 ||
    typeof score.rubricVersion !== 'string' ||
    score.rubricVersion.length === 0 ||
    typeof score.score !== 'number' ||
    !Number.isFinite(score.score)
  ) {
    return null;
  }
  return score;
}

function safeNonNegNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback;
}

function safeNonNegInt(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

interface PhaseExecOutcome {
  ok: true;
  result: DriverPhaseResult;
  elapsedMs: number;
}

interface PhaseExecFailure {
  ok: false;
  timedOut: boolean;
  crashed: boolean;
  errorCode: string;
  elapsedMs: number;
}

async function runDriverPhaseWithDeadline(
  fn: (signal: AbortSignal) => Promise<DriverPhaseResult>,
  deadlineMs: number,
  outerSignal?: AbortSignal,
): Promise<PhaseExecOutcome | PhaseExecFailure> {
  if (outerSignal?.aborted) {
    return {
      ok: false,
      timedOut: false,
      crashed: false,
      errorCode: 'aborted',
      elapsedMs: 0,
    };
  }

  const startMs = performance.now();
  const ac = new AbortController();

  return await new Promise<PhaseExecOutcome | PhaseExecFailure>((resolve) => {
    let finished = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      if (outerSignal) {
        outerSignal.removeEventListener('abort', onOuterAbort);
      }
    };

    const onOuterAbort = () => {
      if (finished) return;
      finished = true;
      cleanup();
      ac.abort(outerSignal?.reason ?? new Error('aborted'));
      resolve({
        ok: false,
        timedOut: false,
        crashed: false,
        errorCode: 'aborted',
        elapsedMs: Math.max(0, Math.round(performance.now() - startMs)),
      });
    };

    const onTimeout = () => {
      if (finished) return;
      finished = true;
      cleanup();
      ac.abort(new Error('phase_timeout'));
      resolve({
        ok: false,
        timedOut: true,
        crashed: false,
        errorCode: 'timeout',
        elapsedMs: Math.max(0, Math.round(performance.now() - startMs)),
      });
    };

    if (outerSignal) {
      outerSignal.addEventListener('abort', onOuterAbort, { once: true });
    }
    timer = setTimeout(onTimeout, Math.max(0, deadlineMs));
    if (typeof timer.unref === 'function') timer.unref();

    let promise: Promise<DriverPhaseResult>;
    try {
      promise = Promise.resolve(fn(ac.signal));
    } catch (syncErr) {
      promise = Promise.reject(syncErr);
    }

    promise.then(
      (result) => {
        if (finished) return; // Late completion after timeout/abort cannot turn into success.
        finished = true;
        cleanup();
        resolve({
          ok: true,
          result,
          elapsedMs: Math.max(0, Math.round(performance.now() - startMs)),
        });
      },
      () => {
        if (finished) return; // Late rejection safely swallowed (no unhandledRejection).
        finished = true;
        cleanup();
        resolve({
          ok: false,
          timedOut: false,
          crashed: true,
          errorCode: 'driver_exception',
          elapsedMs: Math.max(0, Math.round(performance.now() - startMs)),
        });
      },
    );
  });
}

function gradePhaseResult(params: {
  entry: FrozenRunPlanEntry;
  evalCase: EvaluationCase;
  phase: EvaluationPhase;
  expectation: PhaseExpectation;
  simulated: boolean;
  outputDir: string;
  exec: PhaseExecOutcome | PhaseExecFailure;
  deadlineMs: number;
}): { record: RecordedPhaseRun; nextContext: unknown; canContinueToEdit: boolean } {
  const { entry, evalCase, phase, expectation, simulated, outputDir, exec, deadlineMs } = params;
  const requiredCheckIds = [...expectation.requiredCheckIds];
  const preserveCreateCheckIds = [...(expectation.preserveCreateCheckIds ?? [])];

  if (!exec.ok) {
    const failureReasons = [exec.timedOut ? 'phase_timeout' : exec.errorCode];
    return {
      record: {
        runKey: entry.runKey,
        caseId: evalCase.id,
        researchId: evalCase.researchId,
        category: evalCase.category,
        split: evalCase.split,
        profileId: entry.profileId,
        runIndex: entry.runIndex,
        seed: entry.seed,
        phase,
        simulated,
        outcome: null,
        allowedOutcomes: expectation.allowedOutcomes,
        versionId: null,
        passed: false,
        zeroRepairSuccess: false,
        repairedSuccess: false,
        editRegression: false,
        timedOut: exec.timedOut,
        crashed: exec.crashed,
        errorCode: exec.errorCode,
        failureReasons,
        requiredCheckIds,
        preserveCreateCheckIds,
        observedChecks: [],
        missingCheckIds: [...new Set([...requiredCheckIds, ...preserveCreateCheckIds])],
        failedCheckIds: [],
        regressedCheckIds: [],
        repairs: 0,
        aiCalls: 0,
        tokens: { input: 0, cachedInput: 0, output: 0 },
        costNano: 0,
        timing: {
          activeMs: exec.elapsedMs,
          wallMs: exec.elapsedMs,
          queueMs: 0,
          userWaitMs: 0,
        },
        visualScore: null,
        artifactPaths: [],
      },
      nextContext: null,
      canContinueToEdit: false,
    };
  }

  const res = exec.result;
  const failureReasons: string[] = [];

  if (!res || typeof res !== 'object') {
    failureReasons.push('invalid_driver_result');
  }

  const outcome = res && isEvaluationOutcome(res.outcome) ? res.outcome : null;
  if (outcome === null) {
    failureReasons.push('invalid_outcome');
  } else if (!expectation.allowedOutcomes.includes(outcome)) {
    failureReasons.push(`unexpected_outcome:${outcome}`);
  }

  const timedOut = Boolean(res?.timedOut) || safeNonNegNumber(res?.timing?.activeMs, exec.elapsedMs) > deadlineMs;
  if (timedOut) {
    failureReasons.push('timeout');
  }

  const crashed = Boolean(res?.crashed);
  if (crashed) {
    failureReasons.push('crashed');
  }

  const repairs = safeNonNegInt(res?.repairs);
  if (repairs === null || repairs > REQUEST_BUDGET_DEFAULTS[phase].maxRepairs) {
    failureReasons.push('invalid_or_excess_repairs');
  }

  const versionId = typeof res?.versionId === 'string' && res.versionId.length > 0 ? res.versionId : null;
  if (expectation.requiresVersion && outcome === 'app' && versionId === null) {
    failureReasons.push('missing_version_id');
  }

  if (requiredCheckIds.length === 0) {
    failureReasons.push('no_required_checks_declared');
  }

  const observedChecks: CheckObservation[] = Array.isArray(res?.checks)
    ? res.checks.filter(
        (c): c is CheckObservation =>
          Boolean(c) &&
          typeof c === 'object' &&
          typeof c.id === 'string' &&
          typeof c.passed === 'boolean',
      )
    : [];

  // Map check ID -> AND of all observations for that ID (conflicting duplicate observations fail).
  const checkMap = new Map<string, boolean>();
  for (const obs of observedChecks) {
    const prev = checkMap.get(obs.id);
    checkMap.set(obs.id, prev === undefined ? obs.passed : prev && obs.passed);
  }

  const allExpectedIds = [...new Set([...requiredCheckIds, ...preserveCreateCheckIds])];
  const missingCheckIds: string[] = [];
  const failedCheckIds: string[] = [];

  for (const id of allExpectedIds) {
    const state = checkMap.get(id);
    if (state === undefined) {
      missingCheckIds.push(id);
    } else if (state === false) {
      failedCheckIds.push(id);
    }
  }

  if (missingCheckIds.length > 0) {
    failureReasons.push(`missing_checks:${missingCheckIds.join(',')}`);
  }
  if (failedCheckIds.length > 0) {
    failureReasons.push(`failed_checks:${failedCheckIds.join(',')}`);
  }

  const regressedCheckIds: string[] = [];
  if (phase === 'edit') {
    for (const id of preserveCreateCheckIds) {
      if (checkMap.get(id) !== true) {
        regressedCheckIds.push(id);
      }
    }
  }
  const editRegression = regressedCheckIds.length > 0;
  if (editRegression) {
    failureReasons.push(`edit_regression:${regressedCheckIds.join(',')}`);
  }

  let artifactPaths: string[] = [];
  try {
    artifactPaths = writeArtifactsSafely(outputDir, entry.runKey, phase, res?.artifacts);
  } catch {
    failureReasons.push('unsafe_artifact_path');
  }

  const passed = failureReasons.length === 0;
  const safeRepairs = repairs ?? 0;
  const zeroRepairSuccess = passed && safeRepairs === 0;
  const repairedSuccess = passed && safeRepairs > 0;

  const timing = {
    activeMs: safeNonNegNumber(res?.timing?.activeMs, exec.elapsedMs),
    wallMs: safeNonNegNumber(res?.timing?.wallMs, exec.elapsedMs),
    queueMs: safeNonNegNumber(res?.timing?.queueMs, 0),
    userWaitMs: safeNonNegNumber(res?.timing?.userWaitMs, 0),
  };

  const tokens = {
    input: safeNonNegInt(res?.tokens?.input) ?? 0,
    cachedInput: safeNonNegInt(res?.tokens?.cachedInput) ?? 0,
    output: safeNonNegInt(res?.tokens?.output) ?? 0,
  };

  const costNano = safeNonNegInt(res?.costNano) ?? 0;
  const aiCalls = safeNonNegInt(res?.aiCalls) ?? 0;

  const record: RecordedPhaseRun = {
    runKey: entry.runKey,
    caseId: evalCase.id,
    researchId: evalCase.researchId,
    category: evalCase.category,
    split: evalCase.split,
    profileId: entry.profileId,
    runIndex: entry.runIndex,
    seed: entry.seed,
    phase,
    simulated,
    outcome,
    allowedOutcomes: expectation.allowedOutcomes,
    versionId,
    passed,
    zeroRepairSuccess,
    repairedSuccess,
    editRegression,
    timedOut,
    crashed,
    errorCode: typeof res?.errorCode === 'string' ? res.errorCode : null,
    failureReasons,
    requiredCheckIds,
    preserveCreateCheckIds,
    observedChecks,
    missingCheckIds,
    failedCheckIds,
    regressedCheckIds,
    repairs: safeRepairs,
    aiCalls,
    tokens,
    costNano,
    timing,
    visualScore: sanitizeVisualScore(res?.visualScore, simulated),
    artifactPaths,
  };

  return {
    record,
    nextContext: res?.nextContext,
    canContinueToEdit: !timedOut && !crashed && Boolean(res && typeof res === 'object'),
  };
}

export async function runEvaluation(
  options: RunEvaluationOptions,
): Promise<RunEvaluationResult> {
  const mode: EvaluationMode = options.mode ?? 'tuning';
  if (mode !== 'tuning' && mode !== 'final') {
    throw new Error(`Invalid evaluation mode: ${String(mode)}`);
  }

  const runsPerCase = options.runsPerCase ?? DEFAULT_RUNS_PER_CASE;
  if (!Number.isSafeInteger(runsPerCase) || runsPerCase < 1) {
    throw new Error(`runsPerCase must be a positive integer, got: ${String(runsPerCase)}`);
  }

  const baseSeed = options.baseSeed ?? DEFAULT_BASE_SEED;
  const dataSeed = options.dataSeed ?? DEFAULT_DATA_SEED;
  if (!Number.isSafeInteger(baseSeed) || !Number.isSafeInteger(dataSeed)) {
    throw new Error('baseSeed and dataSeed must be safe integers');
  }

  const profileIds = options.profiles ?? THINKING_PROFILE_IDS;
  if (profileIds.length === 0) {
    throw new Error('At least one thinking profile must be selected');
  }
  const profiles = profileIds.map((id) => {
    const cfg = THINKING_PROFILES[id];
    if (!cfg) throw new Error(`Unknown thinking profile: ${String(id)}`);
    return cfg;
  });

  const selectedCases = options.cases ? [...options.cases] : [...selectEvaluationCases(mode)];
  if (mode === 'tuning' && selectedCases.some((c) => c.split === 'held_out')) {
    throw new Error('Held-out cases are forbidden in tuning mode');
  }

  const deadlinesMs = {
    create: options.deadlinesMs?.create ?? REQUEST_BUDGET_DEFAULTS.create.activeLimitMs,
    edit: options.deadlinesMs?.edit ?? REQUEST_BUDGET_DEFAULTS.edit.activeLimitMs,
  };

  const outputDir = path.resolve(options.outputDir);
  fs.mkdirSync(outputDir, { recursive: true });

  const manifest = buildFrozenManifest({
    driver: options.driver,
    mode,
    profiles,
    cases: selectedCases,
    runsPerCase,
    baseSeed,
    dataSeed,
    deadlinesMs,
  });

  const manifestPath = path.join(outputDir, 'manifest.json');
  const runsPath = path.join(outputDir, 'runs.jsonl');
  const summaryPath = path.join(outputDir, 'summary.json');

  // Freeze manifest BEFORE executing the first run.
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  // Initialize JSONL output file for incremental append.
  fs.writeFileSync(runsPath, '', 'utf8');

  const caseById = new Map(selectedCases.map((c) => [c.id, c]));
  const profileById = new Map(profiles.map((p) => [p.id, p]));
  const allRuns: RecordedPhaseRun[] = [];

  const appendRecord = (record: RecordedPhaseRun) => {
    allRuns.push(record);
    fs.appendFileSync(runsPath, `${JSON.stringify(record)}\n`, 'utf8');
  };

  for (const entry of manifest.runPlan) {
    const evalCase = caseById.get(entry.caseId)!;
    const profile = profileById.get(entry.profileId)!;

    let context: unknown = {
      runKey: entry.runKey,
      caseId: entry.caseId,
      profileId: entry.profileId,
      runIndex: entry.runIndex,
      seed: entry.seed,
    };

    try {
      if (options.driver.createInitialContext) {
        context = await options.driver.createInitialContext({
          evalCase,
          profile,
          runIndex: entry.runIndex,
          seed: entry.seed,
          runKey: entry.runKey,
        });
      }

      // Phase 1: create
      const createExec = await runDriverPhaseWithDeadline(
        (signal) =>
          options.driver.create(
            {
              evalCase,
              phase: 'create',
              prompt: evalCase.create.prompt,
              profile,
              runIndex: entry.runIndex,
              seed: entry.seed,
              runKey: entry.runKey,
              context,
              requiredCheckIds: evalCase.create.requiredCheckIds,
              preserveCreateCheckIds: [],
            },
            signal,
          ),
        deadlinesMs.create,
        options.signal,
      );

      const gradedCreate = gradePhaseResult({
        entry,
        evalCase,
        phase: 'create',
        expectation: evalCase.create,
        simulated: options.driver.simulated,
        outputDir,
        exec: createExec,
        deadlineMs: deadlinesMs.create,
      });
      appendRecord(gradedCreate.record);

      const editContext =
        gradedCreate.nextContext !== undefined ? gradedCreate.nextContext : context;

      // Phase 2: follow-up edit
      if (!gradedCreate.canContinueToEdit) {
        const skippedEdit = gradePhaseResult({
          entry,
          evalCase,
          phase: 'edit',
          expectation: evalCase.edit,
          simulated: options.driver.simulated,
          outputDir,
          exec: {
            ok: false,
            timedOut: false,
            crashed: false,
            errorCode: 'create_phase_failed',
            elapsedMs: 0,
          },
          deadlineMs: deadlinesMs.edit,
        });
        appendRecord(skippedEdit.record);
      } else {
        const editExec = await runDriverPhaseWithDeadline(
          (signal) =>
            options.driver.edit(
              {
                evalCase,
                phase: 'edit',
                prompt: evalCase.edit.prompt,
                profile,
                runIndex: entry.runIndex,
                seed: entry.seed,
                runKey: entry.runKey,
                context: editContext,
                requiredCheckIds: evalCase.edit.requiredCheckIds,
                preserveCreateCheckIds: evalCase.edit.preserveCreateCheckIds ?? [],
              },
              signal,
            ),
          deadlinesMs.edit,
          options.signal,
        );

        const gradedEdit = gradePhaseResult({
          entry,
          evalCase,
          phase: 'edit',
          expectation: evalCase.edit,
          simulated: options.driver.simulated,
          outputDir,
          exec: editExec,
          deadlineMs: deadlinesMs.edit,
        });
        appendRecord(gradedEdit.record);
      }
    } finally {
      if (options.driver.disposeContext) {
        try {
          await options.driver.disposeContext(context);
        } catch {
          // Best-effort cleanup; never lose already-recorded run results.
        }
      }
    }
  }

  const summary = buildEvaluationReport(manifest, allRuns);
  fs.writeFileSync(summaryPath, `${JSON.stringify(summary, null, 2)}\n`, 'utf8');

  return {
    manifest,
    runs: allRuns,
    summary,
    files: {
      manifestPath,
      runsPath,
      summaryPath,
    },
  };
}
