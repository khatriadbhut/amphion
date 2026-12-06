/**
 * Generator-neutral types for Amphion's Step 4a evaluation suite.
 *
 * The evaluation runner never compiles, renders, or executes generated app code
 * itself. Callers inject an `EvaluationDriver` (offline fixture for plumbing
 * verification in Step 4a; real generator + Playwright driver in Step 4b/9).
 */

import type { ThinkingLevel } from '../ai/types.js';

export type EvaluationMode = 'tuning' | 'final';
export type EvaluationSplit = 'tuning' | 'held_out';
export type EvaluationCaseCategory = 'realistic' | 'tricky';
export type EvaluationPhase = 'create' | 'edit';

export const EVALUATION_OUTCOMES = [
  'app',
  'question',
  'warning',
  'refused',
  'needs_capability',
  'safe_alternative',
] as const;
export type EvaluationOutcome = (typeof EVALUATION_OUTCOMES)[number];

export function isEvaluationOutcome(value: unknown): value is EvaluationOutcome {
  return (
    typeof value === 'string' && (EVALUATION_OUTCOMES as readonly string[]).includes(value)
  );
}

export const THINKING_PROFILE_IDS = ['low-everywhere', 'split'] as const;
export type ThinkingProfileId = (typeof THINKING_PROFILE_IDS)[number];

export interface ThinkingProfileConfig {
  readonly id: ThinkingProfileId;
  readonly description: string;
  readonly levels: {
    readonly plan: ThinkingLevel;
    readonly assembly: ThinkingLevel;
    readonly logic: ThinkingLevel;
    readonly customPiece: ThinkingLevel;
    readonly repair: ThinkingLevel;
    readonly keeper: ThinkingLevel;
  };
}

export const THINKING_PROFILES: Readonly<Record<ThinkingProfileId, ThinkingProfileConfig>> =
  Object.freeze({
    'low-everywhere': Object.freeze({
      id: 'low-everywhere',
      description: 'Low thinking across all generation and keeper stages.',
      levels: Object.freeze({
        plan: 'low',
        assembly: 'low',
        logic: 'low',
        customPiece: 'low',
        repair: 'low',
        keeper: 'low',
      }),
    }),
    split: Object.freeze({
      id: 'split',
      description:
        'Split thinking: plan/logic/custom/repair=medium, structured assembly=low, keeper=minimal.',
      levels: Object.freeze({
        plan: 'medium',
        assembly: 'low',
        logic: 'medium',
        customPiece: 'medium',
        repair: 'medium',
        keeper: 'minimal',
      }),
    }),
  });

export interface PhaseExpectation {
  readonly prompt: string;
  readonly allowedOutcomes: readonly EvaluationOutcome[];
  /**
   * When true and outcome is `'app'`, the driver must report a non-empty `versionId`.
   * False for phases where warning/question/refusal is expected and no version is created.
   */
  readonly requiresVersion: boolean;
  /** Required behavioral/structural check IDs declared BEFORE running. */
  readonly requiredCheckIds: readonly string[];
  /**
   * For `edit` phases: original `create` check IDs that MUST remain passing after the edit.
   * Any missing or failing preserved check fails the edit and counts as an edit regression.
   */
  readonly preserveCreateCheckIds?: readonly string[];
}

export interface EvaluationCase {
  readonly id: string;
  /** Research number from docs/research/test-set.md (1..26 for realistic, null for tricky). */
  readonly researchId: number | null;
  readonly briefExample: boolean;
  readonly title: string;
  readonly category: EvaluationCaseCategory;
  readonly split: EvaluationSplit;
  readonly stratum: 'form' | 'calculator' | 'lookup' | 'dashboard' | 'workflow' | 'safety';
  readonly dataSource: 'typed' | 'live_db' | 'mixed' | 'none';
  readonly containsPhiFields: boolean;
  /** True when prompt contains explicitly synthetic patient identity markers. */
  readonly syntheticIdentity: boolean;
  readonly create: PhaseExpectation;
  readonly edit: PhaseExpectation;
}

export interface CheckObservation {
  id: string;
  passed: boolean;
  detail?: string;
}

export interface VisualJudgeScore {
  readonly judgeModel: string;
  readonly rubricVersion: string;
  /** Only actual calibrated external judge scores are accepted. */
  readonly calibrated: true;
  readonly score: number;
  readonly notes?: string;
}

export interface DriverArtifact {
  /** Safe relative path under `<outputDir>/artifacts/` (no `..`, no absolute paths). */
  readonly relativePath: string;
  readonly contentType: string;
  readonly content: string | Uint8Array;
}

export interface DriverContextInit {
  readonly evalCase: EvaluationCase;
  readonly profile: ThinkingProfileConfig;
  readonly runIndex: number;
  readonly seed: number;
  readonly runKey: string;
}

export interface DriverPhaseInput {
  readonly evalCase: EvaluationCase;
  readonly phase: EvaluationPhase;
  readonly prompt: string;
  readonly profile: ThinkingProfileConfig;
  readonly runIndex: number;
  readonly seed: number;
  readonly runKey: string;
  readonly context: unknown;
  readonly requiredCheckIds: readonly string[];
  readonly preserveCreateCheckIds: readonly string[];
}

export interface DriverPhaseResult {
  readonly outcome: EvaluationOutcome;
  readonly versionId?: string | null;
  readonly checks: readonly CheckObservation[];
  readonly repairs: number;
  readonly aiCalls: number;
  readonly tokens: {
    readonly input: number;
    readonly cachedInput: number;
    readonly output: number;
  };
  readonly costNano: number;
  readonly timing: {
    readonly activeMs: number;
    readonly wallMs: number;
    readonly queueMs: number;
    readonly userWaitMs: number;
  };
  readonly timedOut?: boolean;
  readonly crashed?: boolean;
  readonly errorCode?: string | null;
  /** Must be null unless produced by an actual calibrated external visual judge. */
  readonly visualScore?: VisualJudgeScore | null;
  readonly artifacts?: readonly DriverArtifact[];
  /** Updated opaque context returned by `create` and passed into `edit`. */
  readonly nextContext?: unknown;
}

export interface DriverVersions {
  readonly harness: string;
  readonly compiler: string;
  readonly model: string;
  readonly liteModel: string;
}

/**
 * Generator-neutral driver contract.
 * Implementations perform actual app creation/editing/checks (or simulated fixture
 * plumbing when `simulated: true`).
 */
export interface EvaluationDriver {
  readonly id: string;
  readonly simulated: boolean;
  readonly versions: DriverVersions;
  createInitialContext?(init: DriverContextInit): Promise<unknown> | unknown;
  create(input: DriverPhaseInput, signal: AbortSignal): Promise<DriverPhaseResult>;
  edit(input: DriverPhaseInput, signal: AbortSignal): Promise<DriverPhaseResult>;
  disposeContext?(context: unknown): Promise<void> | void;
}

export interface FrozenRunPlanEntry {
  readonly runKey: string;
  readonly caseId: string;
  readonly split: EvaluationSplit;
  readonly category: EvaluationCaseCategory;
  readonly profileId: ThinkingProfileId;
  readonly runIndex: number;
  readonly seed: number;
}

export interface FrozenEvaluationManifest {
  readonly manifestVersion: string;
  readonly rubricVersion: string;
  readonly dataSeed: number;
  readonly baseSeed: number;
  readonly mode: EvaluationMode;
  readonly simulated: boolean;
  readonly simulationNotice: string | null;
  readonly driverId: string;
  readonly versions: DriverVersions;
  readonly runsPerCase: number;
  readonly deadlinesMs: {
    readonly create: number;
    readonly edit: number;
  };
  readonly profiles: readonly ThinkingProfileConfig[];
  readonly cases: readonly EvaluationCase[];
  readonly runPlan: readonly FrozenRunPlanEntry[];
  readonly digestSha256: string;
}

export interface RecordedPhaseRun {
  readonly runKey: string;
  readonly caseId: string;
  readonly researchId: number | null;
  readonly category: EvaluationCaseCategory;
  readonly split: EvaluationSplit;
  readonly profileId: ThinkingProfileId;
  readonly runIndex: number;
  readonly seed: number;
  readonly phase: EvaluationPhase;
  readonly simulated: boolean;
  readonly outcome: EvaluationOutcome | null;
  readonly allowedOutcomes: readonly EvaluationOutcome[];
  readonly versionId: string | null;
  readonly passed: boolean;
  readonly zeroRepairSuccess: boolean;
  readonly repairedSuccess: boolean;
  readonly editRegression: boolean;
  readonly timedOut: boolean;
  readonly crashed: boolean;
  readonly errorCode: string | null;
  readonly failureReasons: readonly string[];
  readonly requiredCheckIds: readonly string[];
  readonly preserveCreateCheckIds: readonly string[];
  readonly observedChecks: readonly CheckObservation[];
  readonly missingCheckIds: readonly string[];
  readonly failedCheckIds: readonly string[];
  readonly regressedCheckIds: readonly string[];
  readonly repairs: number;
  readonly aiCalls: number;
  readonly tokens: {
    readonly input: number;
    readonly cachedInput: number;
    readonly output: number;
  };
  readonly costNano: number;
  readonly timing: {
    readonly activeMs: number;
    readonly wallMs: number;
    readonly queueMs: number;
    readonly userWaitMs: number;
  };
  readonly visualScore: VisualJudgeScore | null;
  readonly artifactPaths: readonly string[];
}
