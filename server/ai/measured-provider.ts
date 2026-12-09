/**
 * Accountable wrapper around any `AiProvider`.
 *
 * Execution sequence per attempt:
 *   1. Validate request metadata, provider identity, and token bounds.
 *   2. Compute worst-case reservation cost (assuming zero cache hits).
 *   3. Check pre-dispatch abort and budget pre-flight (never reserve/dispatch if already dead).
 *   4. Reserve worst-case cost atomically in `SpendLedger`.
 *   5. Re-check abort and consume shared attempt in `RequestBudget` immediately before dispatch;
 *      if blocked before dispatch, release reservation at $0 via `releaseNotDispatched`.
 *   6. Dispatch provider with combined AbortController (caller cancel + remaining active deadline),
 *      racing against the deadline even if the provider ignores AbortSignal.
 *   7. Settle ledger atomically:
 *      - timeout / abort / unknown-usage error / invalid-usage error -> charge FULL reservation.
 *      - usage exceeding hard token or cost bounds -> record FULL measured cost, flag overrun, fail.
 *      - late provider completions/rejections after timeout/abort are ignored with no unhandled rejections.
 *      - raw provider error strings are NEVER written to the ledger.
 */

import {
  calculateUsageCostNano,
  calculateWorstCaseCostNano,
  validateTokenBounds,
  validateUsage,
  type PricingOptions,
} from './pricing.js';
import {
  SpendCapExceededError,
  type SpendLedger,
} from './ledger.js';
import type { RequestBudget } from './budget.js';
import {
  FIXTURE_MODEL,
  FIXTURE_PROVIDER,
  ProviderCallError,
  isAiErrorCode,
  isAiModelId,
  isAiPurpose,
  isThinkingLevel,
  isValidOpaqueId,
  type AiErrorCode,
  type AiModelId,
  type AiProvider,
  type AiProviderId,
  type AiProviderResult,
  type AiRequest,
  type AiUsage,
} from './types.js';

export interface MeasuredAiProviderOptions {
  provider: AiProvider;
  ledger: SpendLedger;
  /** When true, rejects any provider that does not explicitly declare `offline: true`. */
  requireOfflineProvider?: boolean;
  /** Default pricing options (e.g. deterministic `asOf` clock or test overrides). */
  pricing?: PricingOptions;
}

export interface MeasuredExecuteOptions {
  budget: RequestBudget;
  signal?: AbortSignal;
  pricing?: PricingOptions;
  /** A repeat dispatch of the same prompt, after its first attempt was charged. */
  retry?: boolean;
}

export interface MeasuredCallSuccess {
  callId: string;
  provider: AiProviderId;
  model: AiModelId;
  content: unknown;
  usage: AiUsage;
  reservedNano: number;
  costNano: number;
  durationMs: number;
}

export interface MeasuredAiErrorDetails {
  callId?: string;
  reservedNano?: number;
  costNano?: number;
  usage?: AiUsage | null;
  overrun?: boolean;
  overrunNano?: number;
  durationMs?: number;
  diagnostic?: string;
}

export class MeasuredAiError extends Error {
  readonly errorCode: AiErrorCode;
  readonly callId?: string;
  readonly reservedNano?: number;
  readonly costNano?: number;
  readonly usage?: AiUsage | null;
  readonly overrun: boolean;
  readonly overrunNano: number;
  readonly durationMs?: number;
  /** Provider's explanation of a rejected request; in memory only, never persisted. */
  readonly diagnostic?: string;

  constructor(errorCode: AiErrorCode, message: string, details: MeasuredAiErrorDetails = {}) {
    super(message);
    this.name = 'MeasuredAiError';
    this.errorCode = errorCode;
    this.callId = details.callId;
    this.reservedNano = details.reservedNano;
    this.costNano = details.costNano;
    this.usage = details.usage;
    this.overrun = details.overrun ?? false;
    this.overrunNano = details.overrunNano ?? 0;
    this.durationMs = details.durationMs;
    this.diagnostic = details.diagnostic;
  }
}

function validateRequest(request: AiRequest, provider: AiProvider, requireOffline: boolean): void {
  if (!request || typeof request !== 'object') {
    throw new MeasuredAiError('invalid_request', 'AI request must be an object');
  }
  if (requireOffline && provider.offline !== true) {
    throw new MeasuredAiError(
      'invalid_request',
      'Offline mode requires a provider declaring offline === true',
    );
  }
  if (!isValidOpaqueId(request.requestId)) {
    throw new MeasuredAiError('invalid_request', 'requestId must be a valid opaque identifier');
  }
  if (request.appId !== undefined && request.appId !== null && !isValidOpaqueId(request.appId)) {
    throw new MeasuredAiError('invalid_request', 'appId must be a valid opaque identifier');
  }
  if (!isAiPurpose(request.purpose)) {
    throw new MeasuredAiError('invalid_request', `Invalid purpose: ${String(request.purpose)}`);
  }
  if (!isAiModelId(request.model)) {
    throw new MeasuredAiError('invalid_request', `Unknown model: ${String(request.model)}`);
  }
  if (!isThinkingLevel(request.thinking)) {
    throw new MeasuredAiError(
      'invalid_request',
      `Invalid thinking level: ${String(request.thinking)}`,
    );
  }
  if (
    request.model === FIXTURE_MODEL &&
    (provider.offline !== true || provider.id !== FIXTURE_PROVIDER)
  ) {
    throw new MeasuredAiError(
      'invalid_request',
      `${FIXTURE_MODEL} may only be used with the offline fixture provider`,
    );
  }
  try {
    validateTokenBounds({
      maxInputTokens: request.maxInputTokens,
      maxOutputTokens: request.maxOutputTokens,
    });
  } catch (err) {
    throw new MeasuredAiError(
      'invalid_request',
      err instanceof Error ? err.message : 'Invalid token bounds',
    );
  }
}

export class MeasuredAiProvider {
  private readonly provider: AiProvider;
  private readonly ledger: SpendLedger;
  private readonly requireOfflineProvider: boolean;
  private readonly defaultPricing?: PricingOptions;

  constructor(options: MeasuredAiProviderOptions) {
    if (!options.provider || typeof options.provider.generate !== 'function') {
      throw new Error('MeasuredAiProvider requires a valid AiProvider');
    }
    if (options.requireOfflineProvider && options.provider.offline !== true) {
      throw new Error('requireOfflineProvider is enabled, but provider is not declared offline');
    }
    this.provider = options.provider;
    this.ledger = options.ledger;
    this.requireOfflineProvider = options.requireOfflineProvider ?? false;
    this.defaultPricing = options.pricing;
  }

  get providerId(): AiProviderId {
    return this.provider.id;
  }

  get offline(): boolean {
    return this.provider.offline;
  }

  async execute(
    request: AiRequest,
    options: MeasuredExecuteOptions,
  ): Promise<MeasuredCallSuccess> {
    const { budget, signal, retry } = options;

    // 1. Validate request, provider identity, and token bounds before touching ledger/budget.
    validateRequest(request, this.provider, this.requireOfflineProvider);

    // Freeze pricing timestamp for this call so reserve and settle use the exact same rate snapshot.
    const pricingOpts: PricingOptions = {
      ratesOverride: options.pricing?.ratesOverride ?? this.defaultPricing?.ratesOverride,
      asOf: options.pricing?.asOf ?? this.defaultPricing?.asOf ?? Date.now(),
    };

    let reservedNano: number;
    try {
      reservedNano = calculateWorstCaseCostNano(
        request.model,
        {
          maxInputTokens: request.maxInputTokens,
          maxOutputTokens: request.maxOutputTokens,
        },
        pricingOpts,
      );
    } catch (err) {
      throw new MeasuredAiError(
        'invalid_request',
        err instanceof Error ? err.message : 'Failed to compute worst-case cost',
      );
    }

    // 2. Pre-dispatch checks before reserving so already-aborted/exhausted calls never churn ledger.
    if (signal?.aborted) {
      throw new MeasuredAiError('pre_aborted', 'Call aborted before dispatch');
    }
    if (budget.isPausedForUser()) {
      throw new MeasuredAiError('budget_exhausted', 'Request budget is paused waiting for user');
    }
    if (budget.remainingActiveMs() <= 0) {
      throw new MeasuredAiError('timeout', 'Active request time budget exhausted before dispatch');
    }
    if (!budget.hasAttemptCapacity(request.purpose, retry)) {
      throw new MeasuredAiError('budget_exhausted', 'Attempt or repair budget exhausted');
    }

    // 3. Reserve worst-case cost atomically in SQLite.
    let reservation;
    try {
      reservation = this.ledger.reserve({
        requestId: request.requestId,
        appId: request.appId ?? null,
        purpose: request.purpose,
        provider: this.provider.id,
        model: request.model,
        reservedNano,
      });
    } catch (err) {
      if (err instanceof SpendCapExceededError) {
        throw new MeasuredAiError('spend_cap_exceeded', err.message, {
          reservedNano,
        });
      }
      throw err;
    }

    // 4. Re-check pre-abort and consume shared budget attempt immediately before dispatch.
    if (signal?.aborted) {
      this.ledger.releaseNotDispatched(reservation.id, 'pre_aborted');
      throw new MeasuredAiError('pre_aborted', 'Call aborted before dispatch', {
        callId: reservation.id,
        reservedNano,
        costNano: 0,
        durationMs: 0,
      });
    }

    const consumed = budget.consumeAttempt(request.purpose, this.provider.id, retry);
    if (!consumed.ok) {
      this.ledger.releaseNotDispatched(reservation.id, 'budget_exhausted');
      const callerCode: AiErrorCode =
        consumed.reason === 'timeout' ? 'timeout' : 'budget_exhausted';
      throw new MeasuredAiError(callerCode, `Budget blocked before dispatch: ${consumed.reason}`, {
        callId: reservation.id,
        reservedNano,
        costNano: 0,
        durationMs: 0,
      });
    }

    // 5. Dispatch with combined AbortController + deadline race.
    const ac = new AbortController();
    const dispatchStartMs = budget.nowMs();
    const timeoutMs = Math.max(0, consumed.remainingActiveMs);

    return await new Promise<MeasuredCallSuccess>((resolve, reject) => {
      let finished = false;
      let timer: ReturnType<typeof setTimeout> | null = null;

      const onCallerAbort = () => {
        if (finished) return;
        finished = true;
        cleanup();
        ac.abort(signal?.reason ?? new Error('aborted'));
        const durationMs = Math.max(0, Math.round(budget.nowMs() - dispatchStartMs));
        try {
          this.ledger.settle({
            id: reservation.id,
            status: 'failed',
            usage: null,
            costNano: reservation.reservedNano,
            durationMs,
            errorCode: 'aborted',
          });
        } catch (ledgerErr) {
          reject(ledgerErr);
          return;
        }
        reject(
          new MeasuredAiError('aborted', 'Call aborted while in flight', {
            callId: reservation.id,
            reservedNano: reservation.reservedNano,
            costNano: reservation.reservedNano,
            usage: null,
            durationMs,
          }),
        );
      };

      const onTimeout = () => {
        if (finished) return;
        finished = true;
        cleanup();
        ac.abort(new Error('timeout'));
        const durationMs = Math.max(0, Math.round(budget.nowMs() - dispatchStartMs));
        try {
          this.ledger.settle({
            id: reservation.id,
            status: 'failed',
            usage: null,
            costNano: reservation.reservedNano,
            durationMs,
            errorCode: 'timeout',
          });
        } catch (ledgerErr) {
          reject(ledgerErr);
          return;
        }
        reject(
          new MeasuredAiError('timeout', 'Active request deadline exceeded', {
            callId: reservation.id,
            reservedNano: reservation.reservedNano,
            costNano: reservation.reservedNano,
            usage: null,
            durationMs,
          }),
        );
      };

      const cleanup = () => {
        if (timer !== null) {
          clearTimeout(timer);
          timer = null;
        }
        if (signal) {
          signal.removeEventListener('abort', onCallerAbort);
        }
      };

      if (signal) {
        signal.addEventListener('abort', onCallerAbort, { once: true });
      }
      timer = setTimeout(onTimeout, timeoutMs);

      let providerPromise: Promise<AiProviderResult>;
      try {
        providerPromise = Promise.resolve(this.provider.generate(request, ac.signal));
      } catch (syncErr) {
        providerPromise = Promise.reject(syncErr);
      }

      providerPromise.then(
        (result) => {
          // Late completion after timeout/abort is strictly ignored (never refunds or turns into success).
          if (finished) return;
          finished = true;
          cleanup();

          const durationMs = Math.max(0, Math.round(budget.nowMs() - dispatchStartMs));

          let validUsage: AiUsage;
          let actualCostNano: number;
          try {
            if (!result || typeof result !== 'object') {
              throw new Error('Provider returned non-object result');
            }
            validUsage = validateUsage(result.usage);
            actualCostNano = calculateUsageCostNano(request.model, validUsage, pricingOpts);
          } catch {
            // Usage missing/malformed/unsafe -> charge FULL reservation and fail.
            try {
              this.ledger.settle({
                id: reservation.id,
                status: 'failed',
                usage: null,
                costNano: reservation.reservedNano,
                durationMs,
                errorCode: 'invalid_usage',
              });
            } catch (ledgerErr) {
              reject(ledgerErr);
              return;
            }
            reject(
              new MeasuredAiError(
                'invalid_usage',
                'Provider returned invalid usage; charged full reservation',
                {
                  callId: reservation.id,
                  reservedNano: reservation.reservedNano,
                  costNano: reservation.reservedNano,
                  usage: null,
                  durationMs,
                },
              ),
            );
            return;
          }

          const exceededTokenBound =
            validUsage.inputTokens > request.maxInputTokens ||
            validUsage.outputTokens > request.maxOutputTokens;
          const exceededCostBound = actualCostNano > reservation.reservedNano;

          if (exceededTokenBound || exceededCostBound) {
            // Record FULL measured cost (never clamped) and fail as usage_overrun.
            try {
              const settled = this.ledger.settle({
                id: reservation.id,
                status: 'failed',
                usage: validUsage,
                costNano: actualCostNano,
                durationMs,
                errorCode: 'usage_overrun',
              });
              reject(
                new MeasuredAiError(
                  'usage_overrun',
                  'Provider response usage exceeded reserved hard bounds',
                  {
                    callId: reservation.id,
                    reservedNano: reservation.reservedNano,
                    costNano: actualCostNano,
                    usage: validUsage,
                    overrun: settled.overrun,
                    overrunNano: settled.overrunNano,
                    durationMs,
                  },
                ),
              );
            } catch (ledgerErr) {
              reject(ledgerErr);
            }
            return;
          }

          try {
            this.ledger.settle({
              id: reservation.id,
              status: 'ok',
              usage: validUsage,
              costNano: actualCostNano,
              durationMs,
              errorCode: null,
            });
          } catch (ledgerErr) {
            reject(ledgerErr);
            return;
          }

          resolve({
            callId: reservation.id,
            provider: this.provider.id,
            model: request.model,
            content: result.content,
            usage: validUsage,
            reservedNano: reservation.reservedNano,
            costNano: actualCostNano,
            durationMs,
          });
        },
        (err) => {
          // Late rejection after timeout/abort is safely swallowed (no unhandledRejection).
          if (finished) return;
          finished = true;
          cleanup();

          const durationMs = Math.max(0, Math.round(budget.nowMs() - dispatchStartMs));
          let errorCode: AiErrorCode = 'provider_error';
          let usage: AiUsage | null = null;
          let costNano = reservation.reservedNano;
          const diagnostic = err instanceof ProviderCallError ? err.diagnostic : undefined;

          if (err instanceof ProviderCallError && isAiErrorCode(err.errorCode)) {
            errorCode = err.errorCode;
            if (err.usage !== undefined) {
              try {
                const validated = validateUsage(err.usage);
                const measuredCost = calculateUsageCostNano(request.model, validated, pricingOpts);
                usage = validated;
                costNano = measuredCost;
              } catch {
                // Malformed usage on error -> fall back to charging full reservation.
                errorCode = 'invalid_usage';
                usage = null;
                costNano = reservation.reservedNano;
              }
            }
          }

          try {
            const settled = this.ledger.settle({
              id: reservation.id,
              status: 'failed',
              usage,
              costNano,
              durationMs,
              errorCode,
            });
            reject(
              new MeasuredAiError(errorCode, `Provider call failed (${errorCode})`, {
                callId: reservation.id,
                reservedNano: reservation.reservedNano,
                costNano: settled.costNano,
                usage,
                overrun: settled.overrun,
                overrunNano: settled.overrunNano,
                durationMs,
                diagnostic,
              }),
            );
          } catch (ledgerErr) {
            reject(ledgerErr);
          }
        },
      );
    });
  }
}
