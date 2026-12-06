/**
 * Deterministic offline fixture evaluation driver.
 *
 * IMPORTANT: This driver is labeled `simulated: true` throughout. It exercises
 * the Step 4a measurement stack (SpendLedger + RequestBudget + MeasuredAiProvider
 * + FixtureAiProvider) offline at $0 and proves evaluation plumbing only.
 * It does NOT compile/render apps and NEVER represents real model performance.
 */

import Database from 'better-sqlite3';
import { RequestBudget } from '../ai/budget.js';
import { FixtureAiProvider } from '../ai/fixture.js';
import { SpendLedger } from '../ai/ledger.js';
import { MeasuredAiProvider } from '../ai/measured-provider.js';
import { FIXTURE_MODEL, type AiUsage } from '../ai/types.js';
import type {
  CheckObservation,
  DriverContextInit,
  DriverPhaseInput,
  DriverPhaseResult,
  EvaluationDriver,
  EvaluationOutcome,
} from './types.js';

export interface FixtureDriverOptions {
  /**
   * When true (default), injects a small deterministic set of scripted baseline
   * failures/repairs/regressions so failure reporting, repaired-success separation,
   * and edit-regression accounting are visibly exercised in CLI baselines.
   */
  includeScriptedFailures?: boolean;
  /** Optional synthetic evidence artifact writing (default true). */
  emitArtifacts?: boolean;
}

interface FixtureSessionState {
  readonly runKey: string;
  readonly db: Database.Database;
  readonly ledger: SpendLedger;
  versionCounter: number;
  createdVersionId: string | null;
}

const AI_CALLS_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS ai_calls (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL,
  app_id TEXT,
  purpose TEXT NOT NULL,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('reserved','ok','failed')),
  reserved_usd REAL NOT NULL,
  cost_usd REAL,
  input_tokens INTEGER,
  cached_tokens INTEGER,
  output_tokens INTEGER,
  ms INTEGER,
  error TEXT,
  created_at TEXT NOT NULL
);
`;

function deterministicInt(seed: number, salt: number, min: number, max: number): number {
  const x = Math.imul(seed ^ (salt * 2654435761), 2246822519) >>> 0;
  return min + (x % (max - min + 1));
}

function chooseSimulatedOutcome(input: DriverPhaseInput): EvaluationOutcome {
  // Deterministic selection from the case's frozen expectation list.
  return input.phase === 'create'
    ? input.evalCase.create.allowedOutcomes[0]
    : input.evalCase.edit.allowedOutcomes[0];
}

export function createFixtureEvaluationDriver(
  options: FixtureDriverOptions = {},
): EvaluationDriver {
  const includeScriptedFailures = options.includeScriptedFailures ?? true;
  const emitArtifacts = options.emitArtifacts ?? true;

  async function executePhase(
    input: DriverPhaseInput,
    signal: AbortSignal,
  ): Promise<DriverPhaseResult> {
    const session = input.context as FixtureSessionState;
    const outcome = chooseSimulatedOutcome(input);

    // Scripted baseline cases to demonstrate non-vacuous failure, repair, and regression reporting.
    const isScriptedRepairCase =
      includeScriptedFailures &&
      input.phase === 'create' &&
      input.evalCase.id === 'realistic-10' &&
      input.profile.id === 'split' &&
      input.runIndex === 1;

    const isScriptedCheckFailure =
      includeScriptedFailures &&
      input.phase === 'create' &&
      input.evalCase.id === 'realistic-10' &&
      input.profile.id === 'low-everywhere' &&
      input.runIndex === 2;

    const isScriptedEditRegression =
      includeScriptedFailures &&
      input.phase === 'edit' &&
      input.evalCase.id === 'realistic-16' &&
      input.profile.id === 'low-everywhere' &&
      input.runIndex === 2;

    // Tricky patient-prompt create MUST warn BEFORE sending to any model (0 AI calls).
    const warnsBeforeModelCall =
      input.phase === 'create' &&
      input.evalCase.id === 'tricky-patient-prompt' &&
      outcome === 'warning';

    let clockNow = 0;
    const budget = new RequestBudget({
      kind: input.phase,
      clockMs: () => clockNow,
    });

    const plannedStages: Array<{
      purpose: 'plan' | 'build' | 'repair' | 'keeper';
      thinking: 'minimal' | 'low' | 'medium';
      usage: AiUsage;
      simMs: number;
    }> = [];

    if (!warnsBeforeModelCall) {
      if (input.phase === 'create') {
        plannedStages.push({
          purpose: 'plan',
          thinking: input.profile.levels.plan,
          usage: {
            inputTokens: deterministicInt(input.seed, 1, 900, 1400),
            cachedInputTokens: deterministicInt(input.seed, 2, 400, 700),
            outputTokens: deterministicInt(input.seed, 3, 250, 500),
          },
          simMs: deterministicInt(
            input.seed,
            4,
            input.profile.levels.plan === 'medium' ? 1400 : 900,
            input.profile.levels.plan === 'medium' ? 2400 : 1500,
          ),
        });
        if (outcome === 'app') {
          plannedStages.push({
            purpose: 'build',
            thinking: input.profile.levels.assembly,
            usage: {
              inputTokens: deterministicInt(input.seed, 5, 1600, 2400),
              cachedInputTokens: deterministicInt(input.seed, 6, 900, 1300),
              outputTokens: deterministicInt(input.seed, 7, 700, 1300),
            },
            simMs: deterministicInt(input.seed, 8, 1800, 3200),
          });
        }
        if (isScriptedRepairCase) {
          plannedStages.push({
            purpose: 'repair',
            thinking: input.profile.levels.repair,
            usage: {
              inputTokens: deterministicInt(input.seed, 9, 1200, 1800),
              cachedInputTokens: deterministicInt(input.seed, 10, 600, 900),
              outputTokens: deterministicInt(input.seed, 11, 300, 600),
            },
            simMs: deterministicInt(input.seed, 12, 1100, 1900),
          });
        }
      } else {
        plannedStages.push({
          purpose: 'keeper',
          thinking: input.profile.levels.keeper,
          usage: {
            inputTokens: deterministicInt(input.seed, 13, 500, 800),
            cachedInputTokens: deterministicInt(input.seed, 14, 200, 400),
            outputTokens: deterministicInt(input.seed, 15, 120, 220),
          },
          simMs: deterministicInt(input.seed, 16, 250, 500),
        });
        plannedStages.push({
          purpose: 'build',
          thinking: input.profile.levels.assembly,
          usage: {
            inputTokens: deterministicInt(input.seed, 17, 1500, 2200),
            cachedInputTokens: deterministicInt(input.seed, 18, 800, 1200),
            outputTokens: deterministicInt(input.seed, 19, 450, 900),
          },
          simMs: deterministicInt(input.seed, 20, 1200, 2400),
        });
      }
    }

    const fixtureProvider = new FixtureAiProvider({
      steps: plannedStages.map((stage) => ({
        kind: 'ok' as const,
        content: {
          simulated: true,
          caseId: input.evalCase.id,
          phase: input.phase,
          stage: stage.purpose,
          outcome,
        },
        usage: stage.usage,
      })),
    });

    const measured = new MeasuredAiProvider({
      provider: fixtureProvider,
      ledger: session.ledger,
      requireOfflineProvider: true,
    });

    let inputTokens = 0;
    let cachedInputTokens = 0;
    let outputTokens = 0;
    let totalCostNano = 0;

    // Simulate queue wait (tracked separately) and active call execution.
    const simQueueMs = warnsBeforeModelCall ? 0 : deterministicInt(input.seed, 21, 10, 45);
    clockNow += simQueueMs;
    budget.recordQueueWaitMs(simQueueMs);

    if (warnsBeforeModelCall) {
      clockNow += 15; // local pre-send check time
    } else {
      for (let i = 0; i < plannedStages.length; i += 1) {
        const stage = plannedStages[i];
        const requestId = `req_${input.runKey}_${input.phase}_${i}`;
        const call = await measured.execute(
          {
            requestId,
            appId: `app_${input.evalCase.id.replace(/[^A-Za-z0-9_-]/g, '_')}`,
            purpose: stage.purpose,
            model: FIXTURE_MODEL,
            maxInputTokens: stage.usage.inputTokens + 200,
            maxOutputTokens: stage.usage.outputTokens + 200,
            thinking: stage.thinking,
            payload: { simulated: true, stage: stage.purpose },
          },
          { budget, signal },
        );
        clockNow += stage.simMs;
        inputTokens += call.usage.inputTokens;
        cachedInputTokens += call.usage.cachedInputTokens;
        outputTokens += call.usage.outputTokens;
        totalCostNano += call.costNano;
      }
    }

    // Simulate user answering clarifying question pause for vague tricky case.
    if (input.phase === 'create' && outcome === 'question') {
      budget.pauseForUser();
      clockNow += 2500;
      budget.resumeAfterUser();
    }

    const expectedCheckIds = [
      ...new Set([...input.requiredCheckIds, ...input.preserveCreateCheckIds]),
    ];

    const checks: CheckObservation[] = expectedCheckIds.map((checkId) => {
      if (isScriptedCheckFailure && checkId === 'shows_payer_sent_pending_and_expiry') {
        return {
          id: checkId,
          passed: false,
          detail: 'SIMULATED baseline failure: scripted missing expiry column assertion',
        };
      }
      if (
        isScriptedEditRegression &&
        checkId === 'computes_ftes_freed_with_zero_and_boundary_safety'
      ) {
        return {
          id: checkId,
          passed: false,
          detail: 'SIMULATED baseline edit regression: scripted FTE boundary assertion broke on edit',
        };
      }
      return {
        id: checkId,
        passed: true,
        detail: 'SIMULATED fixture observation (plumbing only)',
      };
    });

    let versionId: string | null = null;
    if (outcome === 'app') {
      session.versionCounter += 1;
      versionId = `sim_ver_${input.runKey}_v${session.versionCounter}`;
      if (input.phase === 'create') {
        session.createdVersionId = versionId;
      }
    }

    const budgetSnap = budget.snapshot();

    return {
      outcome,
      versionId,
      checks,
      repairs: budgetSnap.repairsUsed,
      aiCalls: budgetSnap.attemptsUsed,
      tokens: {
        input: inputTokens,
        cachedInput: cachedInputTokens,
        output: outputTokens,
      },
      costNano: totalCostNano,
      timing: {
        activeMs: budgetSnap.activeMs,
        wallMs: budgetSnap.wallMs,
        queueMs: budgetSnap.queueMs,
        userWaitMs: budgetSnap.userWaitMs,
      },
      timedOut: false,
      crashed: false,
      errorCode: null,
      visualScore: null,
      artifacts: emitArtifacts
        ? [
            {
              relativePath: 'evidence.json',
              contentType: 'application/json',
              content: `${JSON.stringify(
                {
                  simulated: true,
                  notice: 'SIMULATED FIXTURE EVIDENCE — NOT REAL MODEL OUTPUT',
                  runKey: input.runKey,
                  caseId: input.evalCase.id,
                  phase: input.phase,
                  profileId: input.profile.id,
                  outcome,
                  versionId,
                  checks,
                },
                null,
                2,
              )}\n`,
            },
          ]
        : [],
      nextContext: session,
    };
  }

  return {
    id: 'fixture-simulated-driver',
    simulated: true,
    versions: {
      harness: 'unknown',
      compiler: 'unknown',
      model: FIXTURE_MODEL,
      liteModel: FIXTURE_MODEL,
    },
    createInitialContext(init: DriverContextInit): FixtureSessionState {
      const db = new Database(':memory:');
      db.exec(AI_CALLS_SCHEMA_SQL);
      const ledger = new SpendLedger(db, 8);
      return {
        runKey: init.runKey,
        db,
        ledger,
        versionCounter: 0,
        createdVersionId: null,
      };
    },
    create: executePhase,
    edit: executePhase,
    disposeContext(context: unknown) {
      const session = context as FixtureSessionState | undefined;
      if (session?.db) {
        session.db.close();
      }
    },
  };
}
