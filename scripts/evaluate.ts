/**
 * Amphion Step 4a evaluation CLI.
 *
 * Usage:
 *   node --import tsx scripts/evaluate.ts --mode=tuning --output=test-results/step4a
 *   node --import tsx scripts/evaluate.ts --mode=final --fixture --output=test-results/step4a-final
 *
 * Only the offline simulated fixture driver ships in Step 4a (cost $0; no live API path).
 * Exported runner API allows Step 4b/9 to inject a real generator + Playwright driver.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_BASE_SEED,
  DEFAULT_RUNS_PER_CASE,
  createFixtureEvaluationDriver,
  formatEvaluationSummaryText,
  runEvaluation,
  type EvaluationDriver,
  type EvaluationMode,
  type RunEvaluationOptions,
  type RunEvaluationResult,
} from '../server/evaluation/index.js';

export {
  createFixtureEvaluationDriver,
  formatEvaluationSummaryText,
  runEvaluation,
  type EvaluationDriver,
  type EvaluationMode,
  type RunEvaluationOptions,
  type RunEvaluationResult,
};

export interface EvaluateCliOptions {
  mode: EvaluationMode;
  outputDir: string;
  fixture: true;
  baseSeed: number;
  runsPerCase: number;
}

export class CliArgumentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CliArgumentError';
  }
}

export const DEFAULT_OUTPUT_DIR = path.join('test-results', 'step4a');

export function parseEvaluateArgs(argv: readonly string[]): EvaluateCliOptions {
  let mode: EvaluationMode = 'tuning';
  let outputDir = DEFAULT_OUTPUT_DIR;
  let baseSeed = DEFAULT_BASE_SEED;
  let runsPerCase = DEFAULT_RUNS_PER_CASE;

  for (const arg of argv) {
    if (arg === '--fixture') {
      continue;
    }
    if (arg.startsWith('--mode=')) {
      const value = arg.slice('--mode='.length);
      if (value !== 'tuning' && value !== 'final') {
        throw new CliArgumentError(
          `Invalid --mode value "${value}". Expected "tuning" or "final".`,
        );
      }
      mode = value;
      continue;
    }
    if (arg.startsWith('--output=')) {
      const value = arg.slice('--output='.length).trim();
      if (!value) {
        throw new CliArgumentError('--output requires a non-empty directory path.');
      }
      outputDir = value;
      continue;
    }
    if (arg.startsWith('--seed=')) {
      const raw = arg.slice('--seed='.length);
      const parsed = Number(raw);
      if (!/^-?\d+$/.test(raw) || !Number.isSafeInteger(parsed)) {
        throw new CliArgumentError(`Invalid --seed value "${raw}". Expected safe integer.`);
      }
      baseSeed = parsed;
      continue;
    }
    if (arg.startsWith('--runs=')) {
      const raw = arg.slice('--runs='.length);
      const parsed = Number(raw);
      if (!/^\d+$/.test(raw) || !Number.isSafeInteger(parsed) || parsed < 1) {
        throw new CliArgumentError(`Invalid --runs value "${raw}". Expected integer >= 1.`);
      }
      runsPerCase = parsed;
      continue;
    }
    throw new CliArgumentError(
      `Unknown or unsupported flag "${arg}". Allowed flags: --mode=tuning|final, --output=<dir>, --fixture, --seed=<int>, --runs=<int>.`,
    );
  }

  return {
    mode,
    outputDir,
    fixture: true,
    baseSeed,
    runsPerCase,
  };
}

/**
 * Programmatic entry point for Step 4b/9 to inject a real generator/Playwright driver
 * while reusing the same frozen manifest, JSONL, and report pipeline.
 */
export async function runEvaluationWithDriver(
  driver: EvaluationDriver,
  options: Omit<RunEvaluationOptions, 'driver'>,
): Promise<RunEvaluationResult> {
  return runEvaluation({ ...options, driver });
}

export async function runEvaluateCli(argv: readonly string[]): Promise<RunEvaluationResult> {
  const parsed = parseEvaluateArgs(argv);
  const driver = createFixtureEvaluationDriver({
    includeScriptedFailures: true,
    emitArtifacts: true,
  });
  return runEvaluationWithDriver(driver, {
    mode: parsed.mode,
    outputDir: parsed.outputDir,
    baseSeed: parsed.baseSeed,
    runsPerCase: parsed.runsPerCase,
  });
}

const isDirectEntry =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectEntry) {
  runEvaluateCli(process.argv.slice(2))
    .then((result) => {
      console.log(formatEvaluationSummaryText(result.summary));
      console.log(`\nFiles written:`);
      console.log(`  manifest: ${result.files.manifestPath}`);
      console.log(`  runs:     ${result.files.runsPath}`);
      console.log(`  summary:  ${result.files.summaryPath}`);
    })
    .catch((err) => {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`evaluate failed: ${msg}`);
      process.exitCode = 1;
    });
}
