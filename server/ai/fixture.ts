/**
 * Deterministic offline scripted provider for tests and fixture evaluation.
 *
 * Guarantees:
 * - Declares `offline: true`.
 * - Never calls `fetch`, never imports provider SDKs or server config/keys.
 * - Uses dedicated zero-cost model `fixture-offline` by default (unless tests
 *   explicitly opt into `allowSimulatedPricedModels: true` to test $8 spend cap math).
 * - Never interprets arbitrary prompt text as instructions; executes explicit scripted steps.
 */

import {
  FIXTURE_MODEL,
  FIXTURE_PROVIDER,
  ProviderCallError,
  type AiErrorCode,
  type AiProvider,
  type AiProviderId,
  type AiProviderResult,
  type AiRequest,
  type AiUsage,
} from './types.js';

export type FixtureStep =
  | {
      kind: 'ok';
      content: unknown;
      usage: AiUsage;
      delayMs?: number;
    }
  | {
      kind: 'error_known_usage';
      errorCode?: AiErrorCode;
      usage: AiUsage;
      message?: string;
      delayMs?: number;
    }
  | {
      kind: 'error_unknown_usage';
      errorCode?: AiErrorCode;
      message?: string;
      delayMs?: number;
    }
  | {
      kind: 'invalid_usage_return';
      content: unknown;
      usage: unknown;
      delayMs?: number;
    }
  | {
      kind: 'hung';
      /** When true, ignores AbortSignal (tests deadline race & late completion safety). */
      ignoreAbort?: boolean;
      /** Optional late settlement after caller timeout to verify no unhandled rejection/refund. */
      lateOutcome?:
        | { afterMs: number; kind: 'ok'; content: unknown; usage: AiUsage }
        | { afterMs: number; kind: 'error'; message?: string };
    };

export interface FixtureProviderOptions {
  /** Provider ID reported in metadata (defaults to `'fixture'`). */
  id?: AiProviderId;
  /** Scripted step sequence consumed in order; if exhausted, uses `defaultStep` or fails. */
  steps?: readonly FixtureStep[];
  /** Optional deterministic step factory keyed by call index and request metadata. */
  resolver?: (callIndex: number, request: AiRequest) => FixtureStep;
  /**
   * By default, FixtureAiProvider only accepts `fixture-offline` ($0).
   * Set to true ONLY in offline unit tests exercising Gemini spend-cap/pricing math.
   */
  allowSimulatedPricedModels?: boolean;
}

export interface RecordedFixtureCall {
  index: number;
  requestId: string;
  purpose: AiRequest['purpose'];
  model: AiRequest['model'];
  thinking: AiRequest['thinking'];
  aborted: boolean;
}

function waitWithOptionalAbort(
  delayMs: number,
  signal: AbortSignal,
  ignoreAbort: boolean,
): Promise<void> {
  if (delayMs <= 0) {
    if (!ignoreAbort && signal.aborted) {
      return Promise.reject(new ProviderCallError('aborted', 'aborted'));
    }
    return Promise.resolve();
  }
  return new Promise<void>((resolve, reject) => {
    if (!ignoreAbort && signal.aborted) {
      reject(new ProviderCallError('aborted', 'aborted'));
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(new ProviderCallError('aborted', 'aborted'));
    };
    const timer = setTimeout(() => {
      if (!ignoreAbort) signal.removeEventListener('abort', onAbort);
      resolve();
    }, delayMs);
    // Keep timers from holding the Node event loop open if a hung test exits.
    if (typeof timer.unref === 'function') timer.unref();
    if (!ignoreAbort) {
      signal.addEventListener('abort', onAbort, { once: true });
    }
  });
}

export class FixtureAiProvider implements AiProvider {
  readonly id: AiProviderId;
  readonly offline = true as const;

  private readonly steps: readonly FixtureStep[];
  private readonly resolver?: (callIndex: number, request: AiRequest) => FixtureStep;
  private readonly allowSimulatedPricedModels: boolean;
  private callCounter = 0;

  readonly calls: RecordedFixtureCall[] = [];

  constructor(options: FixtureProviderOptions = {}) {
    this.id = options.id ?? FIXTURE_PROVIDER;
    this.steps = options.steps ? [...options.steps] : [];
    this.resolver = options.resolver;
    this.allowSimulatedPricedModels = options.allowSimulatedPricedModels ?? false;
  }

  async generate(request: AiRequest, signal: AbortSignal): Promise<AiProviderResult> {
    if (!this.allowSimulatedPricedModels && request.model !== FIXTURE_MODEL) {
      throw new ProviderCallError(
        'invalid_request',
        `FixtureAiProvider only accepts ${FIXTURE_MODEL} unless allowSimulatedPricedModels is enabled`,
      );
    }

    const index = this.callCounter++;
    const record: RecordedFixtureCall = {
      index,
      requestId: request.requestId,
      purpose: request.purpose,
      model: request.model,
      thinking: request.thinking,
      aborted: signal.aborted,
    };
    this.calls.push(record);
    signal.addEventListener(
      'abort',
      () => {
        record.aborted = true;
      },
      { once: true },
    );

    const step = this.resolver ? this.resolver(index, request) : this.steps[index];
    if (!step) {
      throw new ProviderCallError('provider_error', `No fixture step configured for call #${index}`);
    }

    switch (step.kind) {
      case 'ok': {
        await waitWithOptionalAbort(step.delayMs ?? 0, signal, false);
        return {
          content: step.content,
          usage: step.usage,
        };
      }
      case 'error_known_usage': {
        await waitWithOptionalAbort(step.delayMs ?? 0, signal, false);
        throw new ProviderCallError(
          step.errorCode ?? 'provider_error',
          step.message ?? 'scripted known-usage error',
          { usage: step.usage },
        );
      }
      case 'error_unknown_usage': {
        await waitWithOptionalAbort(step.delayMs ?? 0, signal, false);
        throw new ProviderCallError(
          step.errorCode ?? 'provider_error',
          step.message ?? 'scripted unknown-usage error',
        );
      }
      case 'invalid_usage_return': {
        await waitWithOptionalAbort(step.delayMs ?? 0, signal, false);
        return {
          content: step.content,
          usage: step.usage as AiUsage,
        };
      }
      case 'hung': {
        const ignoreAbort = step.ignoreAbort ?? true;
        if (step.lateOutcome) {
          await waitWithOptionalAbort(step.lateOutcome.afterMs, signal, ignoreAbort);
          if (step.lateOutcome.kind === 'ok') {
            return {
              content: step.lateOutcome.content,
              usage: step.lateOutcome.usage,
            };
          }
          throw new Error(step.lateOutcome.message ?? 'late provider failure');
        }
        return await new Promise<AiProviderResult>((_resolve, reject) => {
          if (!ignoreAbort) {
            if (signal.aborted) {
              reject(new ProviderCallError('aborted', 'aborted'));
              return;
            }
            signal.addEventListener(
              'abort',
              () => reject(new ProviderCallError('aborted', 'aborted')),
              { once: true },
            );
          }
          // Otherwise intentionally never settles (tests hung provider handling).
        });
      }
    }
  }
}
