/**
 * Evaluation report aggregation and formatting.
 *
 * Reporting invariants:
 * - Headline metrics: zero-repair success rate and time-to-working (median & worst activeMs).
 * - Repaired success is reported separately; timeouts and crashes never pass.
 * - Denominators always include failures, timeouts, crashes, and skipped edits.
 * - Both-runs-pass is paired by (caseId, profileId, phase).
 * - Tuning and held-out splits are always summarized separately; in tuning mode,
 *   held-out is explicitly excluded (`heldOut: null`).
 * - Visual scores are `null` unless produced by an actual calibrated external judge.
 * - Simulated fixture runs carry an unmistakable disclaimer that results are NOT
 *   real model performance.
 */

import { nanoUsdToUsd } from '../ai/pricing.js';
import type {
  EvaluationCaseCategory,
  EvaluationPhase,
  EvaluationSplit,
  FrozenEvaluationManifest,
  RecordedPhaseRun,
  ThinkingProfileId,
} from './types.js';

export const SIMULATED_BASELINE_DISCLAIMER =
  'SIMULATED FIXTURE BASELINE — NOT REAL MODEL PERFORMANCE. This report verifies evaluation plumbing and scoring only.';

export interface BucketSummary {
  readonly totalRuns: number;
  readonly zeroRepairSuccessCount: number;
  readonly zeroRepairSuccessRate: number;
  readonly repairedSuccessCount: number;
  readonly repairedSuccessRate: number;
  readonly totalSuccessCount: number;
  readonly totalSuccessRate: number;
  readonly failureCount: number;
  readonly timeoutCount: number;
  readonly crashCount: number;
  readonly editRegressionCount: number;
  readonly bothRunsPassCount: number;
  readonly bothRunsPassDenominator: number;
  readonly bothRunsPassRate: number;
  readonly bothRunsZeroRepairPassCount: number;
  readonly bothRunsZeroRepairPassRate: number;
  readonly medianWorkingActiveMs: number | null;
  readonly worstWorkingActiveMs: number | null;
  readonly medianAllActiveMs: number | null;
  readonly worstAllActiveMs: number | null;
  readonly medianWallMs: number | null;
  readonly worstWallMs: number | null;
  readonly medianQueueMs: number | null;
  readonly medianUserWaitMs: number | null;
  readonly totalAiCalls: number;
  readonly totalRepairs: number;
  readonly totalTokens: {
    readonly input: number;
    readonly cachedInput: number;
    readonly output: number;
  };
  readonly totalCostNano: number;
  readonly totalCostUsd: number;
  readonly visualScoreMean: number | null;
  readonly visualScoredCount: number;
  readonly visualUnscoredCount: number;
}

export interface PhaseSplitSummary {
  readonly overall: BucketSummary;
  readonly realistic: BucketSummary;
  readonly tricky: BucketSummary;
}

export interface ProfileSummary {
  readonly profileId: ThinkingProfileId;
  readonly create: PhaseSplitSummary;
  readonly edit: PhaseSplitSummary;
}

export interface ProfileComparison {
  readonly baselineProfile: ThinkingProfileId;
  readonly candidateProfile: ThinkingProfileId;
  readonly createZeroRepairSuccessRateDelta: number;
  readonly createMedianWorkingActiveMsDelta: number | null;
  readonly editZeroRepairSuccessRateDelta: number;
  readonly editMedianWorkingActiveMsDelta: number | null;
}

export interface SplitSummary {
  readonly split: EvaluationSplit;
  readonly caseCount: number;
  readonly realisticCaseCount: number;
  readonly trickyCaseCount: number;
  readonly byProfile: Partial<Record<ThinkingProfileId, ProfileSummary>>;
  readonly comparison: ProfileComparison | null;
}

export interface EvaluationSummaryReport {
  readonly reportVersion: string;
  readonly manifestDigestSha256: string;
  readonly mode: FrozenEvaluationManifest['mode'];
  readonly simulated: boolean;
  readonly disclaimer: string | null;
  readonly driverId: string;
  readonly versions: FrozenEvaluationManifest['versions'];
  readonly heldOutExcluded: boolean;
  readonly totalPhaseRecords: number;
  readonly tuning: SplitSummary;
  readonly heldOut: SplitSummary | null;
}

function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

function maxOrNull(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  let max = values[0];
  for (let i = 1; i < values.length; i += 1) {
    if (values[i] > max) max = values[i];
  }
  return max;
}

function rate(num: number, den: number): number {
  if (den === 0) return 0;
  return Number((num / den).toFixed(6));
}

export function summarizeBucket(runs: readonly RecordedPhaseRun[]): BucketSummary {
  const totalRuns = runs.length;
  let zeroRepairSuccessCount = 0;
  let repairedSuccessCount = 0;
  let totalSuccessCount = 0;
  let failureCount = 0;
  let timeoutCount = 0;
  let crashCount = 0;
  let editRegressionCount = 0;
  let totalAiCalls = 0;
  let totalRepairs = 0;
  let inputTokens = 0;
  let cachedInputTokens = 0;
  let outputTokens = 0;
  let totalCostNano = 0;

  const workingActiveMs: number[] = [];
  const allActiveMs: number[] = [];
  const wallMs: number[] = [];
  const queueMs: number[] = [];
  const userWaitMs: number[] = [];
  const visualScores: number[] = [];

  // Pair by (caseId, profileId, phase) for both-runs-pass metrics.
  const groups = new Map<string, RecordedPhaseRun[]>();

  for (const run of runs) {
    if (run.zeroRepairSuccess) zeroRepairSuccessCount += 1;
    if (run.repairedSuccess) repairedSuccessCount += 1;
    if (run.passed && !run.timedOut && !run.crashed) {
      totalSuccessCount += 1;
      workingActiveMs.push(run.timing.activeMs);
    } else {
      failureCount += 1;
    }
    if (run.timedOut) timeoutCount += 1;
    if (run.crashed) crashCount += 1;
    if (run.editRegression) editRegressionCount += 1;

    allActiveMs.push(run.timing.activeMs);
    wallMs.push(run.timing.wallMs);
    queueMs.push(run.timing.queueMs);
    userWaitMs.push(run.timing.userWaitMs);

    totalAiCalls += run.aiCalls;
    totalRepairs += run.repairs;
    inputTokens += run.tokens.input;
    cachedInputTokens += run.tokens.cachedInput;
    outputTokens += run.tokens.output;
    totalCostNano += run.costNano;

    if (run.visualScore && run.visualScore.calibrated === true && !run.simulated) {
      visualScores.push(run.visualScore.score);
    }

    const key = `${run.caseId}::${run.profileId}::${run.phase}`;
    const bucket = groups.get(key);
    if (bucket) bucket.push(run);
    else groups.set(key, [run]);
  }

  let bothRunsPassCount = 0;
  let bothRunsZeroRepairPassCount = 0;
  for (const groupRuns of groups.values()) {
    if (groupRuns.length > 0 && groupRuns.every((r) => r.passed && !r.timedOut && !r.crashed)) {
      bothRunsPassCount += 1;
    }
    if (groupRuns.length > 0 && groupRuns.every((r) => r.zeroRepairSuccess)) {
      bothRunsZeroRepairPassCount += 1;
    }
  }
  const bothRunsPassDenominator = groups.size;

  const visualScoredCount = visualScores.length;
  const visualUnscoredCount = totalRuns - visualScoredCount;
  const visualScoreMean =
    visualScoredCount > 0
      ? Number((visualScores.reduce((a, b) => a + b, 0) / visualScoredCount).toFixed(4))
      : null;

  return {
    totalRuns,
    zeroRepairSuccessCount,
    zeroRepairSuccessRate: rate(zeroRepairSuccessCount, totalRuns),
    repairedSuccessCount,
    repairedSuccessRate: rate(repairedSuccessCount, totalRuns),
    totalSuccessCount,
    totalSuccessRate: rate(totalSuccessCount, totalRuns),
    failureCount,
    timeoutCount,
    crashCount,
    editRegressionCount,
    bothRunsPassCount,
    bothRunsPassDenominator,
    bothRunsPassRate: rate(bothRunsPassCount, bothRunsPassDenominator),
    bothRunsZeroRepairPassCount,
    bothRunsZeroRepairPassRate: rate(bothRunsZeroRepairPassCount, bothRunsPassDenominator),
    medianWorkingActiveMs: median(workingActiveMs),
    worstWorkingActiveMs: maxOrNull(workingActiveMs),
    medianAllActiveMs: median(allActiveMs),
    worstAllActiveMs: maxOrNull(allActiveMs),
    medianWallMs: median(wallMs),
    worstWallMs: maxOrNull(wallMs),
    medianQueueMs: median(queueMs),
    medianUserWaitMs: median(userWaitMs),
    totalAiCalls,
    totalRepairs,
    totalTokens: {
      input: inputTokens,
      cachedInput: cachedInputTokens,
      output: outputTokens,
    },
    totalCostNano,
    totalCostUsd: nanoUsdToUsd(totalCostNano),
    visualScoreMean,
    visualScoredCount,
    visualUnscoredCount,
  };
}

function summarizePhase(
  runs: readonly RecordedPhaseRun[],
  phase: EvaluationPhase,
): PhaseSplitSummary {
  const phaseRuns = runs.filter((r) => r.phase === phase);
  const byCategory = (cat: EvaluationCaseCategory) =>
    phaseRuns.filter((r) => r.category === cat);
  return {
    overall: summarizeBucket(phaseRuns),
    realistic: summarizeBucket(byCategory('realistic')),
    tricky: summarizeBucket(byCategory('tricky')),
  };
}

function summarizeSplit(
  manifest: FrozenEvaluationManifest,
  runs: readonly RecordedPhaseRun[],
  split: EvaluationSplit,
): SplitSummary {
  const splitCases = manifest.cases.filter((c) => c.split === split);
  const splitRuns = runs.filter((r) => r.split === split);
  const byProfile: Partial<Record<ThinkingProfileId, ProfileSummary>> = {};

  for (const profile of manifest.profiles) {
    const profileRuns = splitRuns.filter((r) => r.profileId === profile.id);
    byProfile[profile.id] = {
      profileId: profile.id,
      create: summarizePhase(profileRuns, 'create'),
      edit: summarizePhase(profileRuns, 'edit'),
    };
  }

  let comparison: ProfileComparison | null = null;
  const low = byProfile['low-everywhere'];
  const splitProf = byProfile['split'];
  if (low && splitProf) {
    const deltaMs = (a: number | null, b: number | null) =>
      a !== null && b !== null ? Number((b - a).toFixed(2)) : null;
    comparison = {
      baselineProfile: 'low-everywhere',
      candidateProfile: 'split',
      createZeroRepairSuccessRateDelta: Number(
        (
          splitProf.create.overall.zeroRepairSuccessRate -
          low.create.overall.zeroRepairSuccessRate
        ).toFixed(6),
      ),
      createMedianWorkingActiveMsDelta: deltaMs(
        low.create.overall.medianWorkingActiveMs,
        splitProf.create.overall.medianWorkingActiveMs,
      ),
      editZeroRepairSuccessRateDelta: Number(
        (
          splitProf.edit.overall.zeroRepairSuccessRate -
          low.edit.overall.zeroRepairSuccessRate
        ).toFixed(6),
      ),
      editMedianWorkingActiveMsDelta: deltaMs(
        low.edit.overall.medianWorkingActiveMs,
        splitProf.edit.overall.medianWorkingActiveMs,
      ),
    };
  }

  return {
    split,
    caseCount: splitCases.length,
    realisticCaseCount: splitCases.filter((c) => c.category === 'realistic').length,
    trickyCaseCount: splitCases.filter((c) => c.category === 'tricky').length,
    byProfile,
    comparison,
  };
}

export function buildEvaluationReport(
  manifest: FrozenEvaluationManifest,
  runs: readonly RecordedPhaseRun[],
): EvaluationSummaryReport {
  const heldOutExcluded = manifest.mode === 'tuning';
  const tuning = summarizeSplit(manifest, runs, 'tuning');
  const heldOut = heldOutExcluded ? null : summarizeSplit(manifest, runs, 'held_out');

  return {
    reportVersion: '1.0.0',
    manifestDigestSha256: manifest.digestSha256,
    mode: manifest.mode,
    simulated: manifest.simulated,
    disclaimer: manifest.simulated ? SIMULATED_BASELINE_DISCLAIMER : null,
    driverId: manifest.driverId,
    versions: manifest.versions,
    heldOutExcluded,
    totalPhaseRecords: runs.length,
    tuning,
    heldOut,
  };
}

export function formatEvaluationSummaryText(report: EvaluationSummaryReport): string {
  const lines: string[] = [];
  if (report.simulated) {
    lines.push('================================================================');
    lines.push(report.disclaimer ?? SIMULATED_BASELINE_DISCLAIMER);
    lines.push('================================================================');
  }
  lines.push(
    `Mode: ${report.mode} | Driver: ${report.driverId} | Manifest SHA-256: ${report.manifestDigestSha256.slice(0, 16)}...`,
  );
  lines.push(
    `Versions: harness=${report.versions.harness}, compiler=${report.versions.compiler}, model=${report.versions.model}, lite=${report.versions.liteModel}`,
  );

  const renderSplit = (label: string, summary: SplitSummary) => {
    lines.push(
      `\n[${label}] ${summary.caseCount} cases (${summary.realisticCaseCount} realistic, ${summary.trickyCaseCount} tricky)`,
    );
    for (const [profileId, prof] of Object.entries(summary.byProfile)) {
      if (!prof) continue;
      for (const phase of ['create', 'edit'] as const) {
        const b = prof[phase].overall;
        const pct = (r: number) => `${(r * 100).toFixed(1)}%`;
        const ms = (v: number | null) => (v === null ? 'n/a' : `${v.toFixed(0)}ms`);
        lines.push(
          `  ${profileId} / ${phase}: zero-repair=${b.zeroRepairSuccessCount}/${b.totalRuns} (${pct(b.zeroRepairSuccessRate)}), ` +
            `repaired=${b.repairedSuccessCount}/${b.totalRuns} (${pct(b.repairedSuccessRate)}), ` +
            `both-runs=${b.bothRunsPassCount}/${b.bothRunsPassDenominator}, ` +
            `regressions=${b.editRegressionCount}, timeouts=${b.timeoutCount}, crashes=${b.crashCount}, ` +
            `working-active median=${ms(b.medianWorkingActiveMs)} worst=${ms(b.worstWorkingActiveMs)}, ` +
            `visual=${b.visualScoreMean === null ? 'null (unscored)' : b.visualScoreMean}, ` +
            `cost=$${b.totalCostUsd.toFixed(6)}`,
        );
      }
    }
  };

  renderSplit('TUNING', report.tuning);
  if (report.heldOut) {
    renderSplit('HELD-OUT (FINAL)', report.heldOut);
  } else {
    lines.push('\n[HELD-OUT] Excluded in tuning mode.');
  }

  return lines.join('\n');
}
