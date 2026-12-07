/**
 * Integer nano-USD pricing math for Amphion AI calls.
 *
 * IMPORTANT: Rates below are RECORDED TRANSCRIPT ASSUMPTIONS from 2026-12-06,
 * NOT freshly verified vendor prices. They double on 2027-01-01T00:00:00.000Z.
 *
 * Units: 1 USD = 1_000_000_000 nano-USD (1e9).
 * Because per-million-token USD prices are multiples of $0.001, every per-token
 * rate is an exact safe integer in nano-USD:
 *   $0.75  / 1M tokens = 750 nano-USD / token
 *   $0.075 / 1M tokens =  75 nano-USD / token
 *   $3.75  / 1M tokens = 3750 nano-USD / token
 *   $0.30  / 1M tokens = 300 nano-USD / token
 *   $0.03  / 1M tokens =  30 nano-USD / token
 *   $2.50  / 1M tokens = 2500 nano-USD / token
 */

import {
  FIXTURE_MODEL,
  isAiModelId,
  type AiModelId,
  type AiUsage,
  type TokenBounds,
} from './types.js';

export const NANO_USD_PER_USD = 1_000_000_000;
export const PRICE_DOUBLING_UTC_ISO = '2027-01-01T00:00:00.000Z';
export const PRICE_DOUBLING_UTC_MS = Date.UTC(2027, 0, 1, 0, 0, 0, 0);

export const PRICING_ASSUMPTION_METADATA = Object.freeze({
  source: 'recorded_transcript_assumptions_2026_12_06',
  vendorVerified: false,
  doublingCutoffUtc: PRICE_DOUBLING_UTC_ISO,
  note: 'Recorded transcript pricing assumptions only; not freshly verified vendor prices.',
});

export interface TokenRatesNano {
  readonly inputNanoPerToken: number;
  readonly cachedInputNanoPerToken: number;
  readonly outputNanoPerToken: number;
}

export interface PricingOptions {
  /** Explicit timestamp for reproducible offline runs and UTC cutoff tests. */
  asOf?: Date | string | number;
  /** Optional explicit rate overrides for deterministic offline tests. */
  ratesOverride?: Partial<Record<AiModelId, TokenRatesNano>>;
}

export class PricingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PricingError';
  }
}

const BASE_2026_RATES_NANO: Readonly<Record<AiModelId, TokenRatesNano>> = Object.freeze({
  'gemini-3.8-flash': Object.freeze({
    inputNanoPerToken: 750,
    cachedInputNanoPerToken: 75,
    outputNanoPerToken: 3750,
  }),
  'gemini-3.5-flash-lite': Object.freeze({
    inputNanoPerToken: 300,
    cachedInputNanoPerToken: 30,
    outputNanoPerToken: 2500,
  }),
  // Claude (claude-api skill, models.md / prompt-caching.md): Haiku 5.5 $0.10 / $0.50 per MTok for prompts of 100K
  // tokens or fewer (the provider refuses larger), cache reads 0.1x; Sonnet 5.5 $2 / $10, cache reads $0.10.
  'claude-haiku-5-5': Object.freeze({
    inputNanoPerToken: 100,
    cachedInputNanoPerToken: 10,
    outputNanoPerToken: 500,
  }),
  'claude-sonnet-5-5': Object.freeze({
    inputNanoPerToken: 2000,
    cachedInputNanoPerToken: 100,
    outputNanoPerToken: 10000,
  }),
  [FIXTURE_MODEL]: Object.freeze({
    inputNanoPerToken: 0,
    cachedInputNanoPerToken: 0,
    outputNanoPerToken: 0,
  }),
});

export function assertNonNegativeSafeInt(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new PricingError(`${label} must be a non-negative safe integer`);
  }
  return value;
}

export function safeAddNano(a: number, b: number, label = 'amount'): number {
  assertNonNegativeSafeInt(a, `${label} lhs`);
  assertNonNegativeSafeInt(b, `${label} rhs`);
  const sum = BigInt(a) + BigInt(b);
  if (sum > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new PricingError(`${label} overflows safe integer range`);
  }
  return Number(sum);
}

export function safeMulNano(a: number, b: number, label = 'product'): number {
  assertNonNegativeSafeInt(a, `${label} lhs`);
  assertNonNegativeSafeInt(b, `${label} rhs`);
  const product = BigInt(a) * BigInt(b);
  if (product > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new PricingError(`${label} overflows safe integer range`);
  }
  return Number(product);
}

export function usdToNanoUsd(usd: number, label = 'usd'): number {
  if (typeof usd !== 'number' || !Number.isFinite(usd) || usd < 0) {
    throw new PricingError(`${label} must be a finite non-negative number`);
  }
  const nano = Math.round(usd * NANO_USD_PER_USD);
  if (!Number.isSafeInteger(nano) || nano < 0) {
    throw new PricingError(`${label} overflows safe nano-USD integer range`);
  }
  return nano;
}

export function nanoUsdToUsd(nano: number, label = 'nanoUsd'): number {
  assertNonNegativeSafeInt(nano, label);
  return nano / NANO_USD_PER_USD;
}

export function parseAsOfTimestampMs(asOf?: Date | string | number): number {
  if (asOf === undefined) return Date.now();
  if (asOf instanceof Date) {
    const ms = asOf.getTime();
    if (!Number.isFinite(ms)) throw new PricingError('asOf Date is invalid');
    return ms;
  }
  if (typeof asOf === 'number') {
    if (!Number.isFinite(asOf)) throw new PricingError('asOf timestamp must be finite');
    return asOf;
  }
  if (typeof asOf === 'string') {
    const ms = Date.parse(asOf);
    if (!Number.isFinite(ms)) throw new PricingError('asOf ISO string is invalid');
    return ms;
  }
  throw new PricingError('asOf must be a Date, ISO string, or finite epoch ms');
}

function validateRates(model: AiModelId, rates: TokenRatesNano): TokenRatesNano {
  if (!rates || typeof rates !== 'object') {
    throw new PricingError('rates must be an object');
  }
  const inputNanoPerToken = assertNonNegativeSafeInt(
    rates.inputNanoPerToken,
    'rates.inputNanoPerToken',
  );
  const cachedInputNanoPerToken = assertNonNegativeSafeInt(
    rates.cachedInputNanoPerToken,
    'rates.cachedInputNanoPerToken',
  );
  const outputNanoPerToken = assertNonNegativeSafeInt(
    rates.outputNanoPerToken,
    'rates.outputNanoPerToken',
  );
  if (cachedInputNanoPerToken > inputNanoPerToken) {
    throw new PricingError('cachedInputNanoPerToken cannot exceed inputNanoPerToken');
  }
  // Zero pricing is restricted exclusively to the dedicated offline fixture model.
  if (
    model !== FIXTURE_MODEL &&
    inputNanoPerToken === 0 &&
    cachedInputNanoPerToken === 0 &&
    outputNanoPerToken === 0
  ) {
    throw new PricingError(`Zero pricing is only permitted for ${FIXTURE_MODEL}`);
  }
  return { inputNanoPerToken, cachedInputNanoPerToken, outputNanoPerToken };
}

export function getModelRatesNano(
  model: string,
  options?: PricingOptions,
): TokenRatesNano {
  if (!isAiModelId(model)) {
    throw new PricingError(`Unknown model: ${String(model)}`);
  }

  const override = options?.ratesOverride?.[model];
  if (override !== undefined) {
    return validateRates(model, override);
  }

  const base = BASE_2026_RATES_NANO[model];
  if (model === FIXTURE_MODEL) {
    return base;
  }

  const tsMs = parseAsOfTimestampMs(options?.asOf);
  // the recorded 2027 doubling is a Gemini pricing assumption; Claude prices are fixed
  const multiplier = tsMs >= PRICE_DOUBLING_UTC_MS && model.startsWith('gemini-') ? 2 : 1;
  return {
    inputNanoPerToken: safeMulNano(base.inputNanoPerToken, multiplier, 'input rate'),
    cachedInputNanoPerToken: safeMulNano(
      base.cachedInputNanoPerToken,
      multiplier,
      'cached input rate',
    ),
    outputNanoPerToken: safeMulNano(base.outputNanoPerToken, multiplier, 'output rate'),
  };
}

export function validateTokenBounds(bounds: TokenBounds): TokenBounds {
  if (!bounds || typeof bounds !== 'object') {
    throw new PricingError('bounds must be an object');
  }
  const maxInputTokens = assertNonNegativeSafeInt(bounds.maxInputTokens, 'maxInputTokens');
  const maxOutputTokens = assertNonNegativeSafeInt(bounds.maxOutputTokens, 'maxOutputTokens');
  return { maxInputTokens, maxOutputTokens };
}

export function validateUsage(usage: AiUsage): AiUsage {
  if (!usage || typeof usage !== 'object') {
    throw new PricingError('usage must be an object');
  }
  const inputTokens = assertNonNegativeSafeInt(usage.inputTokens, 'usage.inputTokens');
  const cachedInputTokens = assertNonNegativeSafeInt(
    usage.cachedInputTokens,
    'usage.cachedInputTokens',
  );
  const outputTokens = assertNonNegativeSafeInt(usage.outputTokens, 'usage.outputTokens');

  if (cachedInputTokens > inputTokens) {
    throw new PricingError('usage.cachedInputTokens cannot exceed usage.inputTokens');
  }

  return { inputTokens, cachedInputTokens, outputTokens };
}

/**
 * Worst-case reservation cost assuming ZERO cache hits and full token bounds.
 */
export function calculateWorstCaseCostNano(
  model: string,
  bounds: TokenBounds,
  options?: PricingOptions,
): number {
  const validBounds = validateTokenBounds(bounds);
  const rates = getModelRatesNano(model, options);
  const inputCost = safeMulNano(
    validBounds.maxInputTokens,
    rates.inputNanoPerToken,
    'worst-case input cost',
  );
  const outputCost = safeMulNano(
    validBounds.maxOutputTokens,
    rates.outputNanoPerToken,
    'worst-case output cost',
  );
  return safeAddNano(inputCost, outputCost, 'worst-case total cost');
}

/**
 * Actual cost from measured usage.
 * Cached tokens are a SUBSET of inputTokens and are billed once at the cached rate;
 * uncachedInputTokens = inputTokens - cachedInputTokens is billed at the uncached rate.
 * outputTokens includes thinking tokens once only.
 */
export function calculateUsageCostNano(
  model: string,
  usage: AiUsage,
  options?: PricingOptions,
): number {
  const validUsage = validateUsage(usage);
  const rates = getModelRatesNano(model, options);
  const uncachedInputTokens = validUsage.inputTokens - validUsage.cachedInputTokens;
  const uncachedCost = safeMulNano(
    uncachedInputTokens,
    rates.inputNanoPerToken,
    'uncached input cost',
  );
  const cachedCost = safeMulNano(
    validUsage.cachedInputTokens,
    rates.cachedInputNanoPerToken,
    'cached input cost',
  );
  const outputCost = safeMulNano(
    validUsage.outputTokens,
    rates.outputNanoPerToken,
    'output cost',
  );
  return safeAddNano(
    safeAddNano(uncachedCost, cachedCost, 'total input cost'),
    outputCost,
    'total usage cost',
  );
}
