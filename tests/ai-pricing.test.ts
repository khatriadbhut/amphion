import { describe, it, expect } from 'vitest';
import {
  PRICING_ASSUMPTION_METADATA,
  PRICE_DOUBLING_UTC_ISO,
  PRICE_DOUBLING_UTC_MS,
  PricingError,
  calculateUsageCostNano,
  calculateWorstCaseCostNano,
  getModelRatesNano,
  nanoUsdToUsd,
  usdToNanoUsd,
} from '../server/ai/pricing.js';
import { FIXTURE_MODEL } from '../server/ai/types.js';

describe('AI pricing math', () => {
  it('marks recorded rates explicitly as unverified transcript assumptions', () => {
    expect(PRICING_ASSUMPTION_METADATA.vendorVerified).toBe(false);
    expect(PRICING_ASSUMPTION_METADATA.doublingCutoffUtc).toBe(PRICE_DOUBLING_UTC_ISO);
  });

  it('computes exact nano-USD with cached tokens as a subset of input tokens (no double counting)', () => {
    const preCutoff = '2026-12-06T12:00:00.000Z';
    // Flash 2026: 750 nano/in, 75 nano/cached, 3750 nano/out
    // 1,000,000 total input with 400,000 cached => 600,000 uncached + 400,000 cached
    // uncached: 600_000 * 750 = 450_000_000 ($0.45)
    // cached:   400_000 *  75 =  30_000_000 ($0.03)
    // output:   200_000 * 3750 = 750_000_000 ($0.75)
    // total:  1_230_000_000 nano-USD ($1.23)
    const flashCost = calculateUsageCostNano(
      'gemini-3.8-flash',
      { inputTokens: 1_000_000, cachedInputTokens: 400_000, outputTokens: 200_000 },
      { asOf: preCutoff },
    );
    expect(flashCost).toBe(1_230_000_000);
    expect(nanoUsdToUsd(flashCost)).toBe(1.23);

    // 100% cached input pays ONLY cached rate, never uncached + cached
    const allCached = calculateUsageCostNano(
      'gemini-3.8-flash',
      { inputTokens: 1_000_000, cachedInputTokens: 1_000_000, outputTokens: 0 },
      { asOf: preCutoff },
    );
    expect(allCached).toBe(75_000_000);

    // Lite 2026: 300 nano/in, 30 nano/cached, 2500 nano/out
    const liteCost = calculateUsageCostNano(
      'gemini-3.5-flash-lite',
      { inputTokens: 1_000_000, cachedInputTokens: 500_000, outputTokens: 1_000_000 },
      { asOf: preCutoff },
    );
    // 500k*300 (150M) + 500k*30 (15M) + 1M*2500 (2500M) = 2_665_000_000 ($2.665)
    expect(liteCost).toBe(2_665_000_000);
  });

  it('computes worst-case reservation assuming ZERO cache hits', () => {
    const preCutoff = '2026-12-31T23:59:59.999Z';
    const worstFlash = calculateWorstCaseCostNano(
      'gemini-3.8-flash',
      { maxInputTokens: 1_000_000, maxOutputTokens: 1_000_000 },
      { asOf: preCutoff },
    );
    // $0.75 + $3.75 = $4.50
    expect(worstFlash).toBe(4_500_000_000);

    const worstLite = calculateWorstCaseCostNano(
      'gemini-3.5-flash-lite',
      { maxInputTokens: 1_000_000, maxOutputTokens: 1_000_000 },
      { asOf: preCutoff },
    );
    // $0.30 + $2.50 = $2.80
    expect(worstLite).toBe(2_800_000_000);
  });

  it('doubles paid model rates at exact 2027-01-01T00:00:00.000Z UTC cutoff while fixture stays $0', () => {
    const justBefore = PRICE_DOUBLING_UTC_MS - 1;
    const exactCutoff = PRICE_DOUBLING_UTC_MS;

    const flashBefore = getModelRatesNano('gemini-3.8-flash', { asOf: justBefore });
    const flashAt = getModelRatesNano('gemini-3.8-flash', { asOf: exactCutoff });
    expect(flashBefore).toEqual({
      inputNanoPerToken: 750,
      cachedInputNanoPerToken: 75,
      outputNanoPerToken: 3750,
    });
    expect(flashAt).toEqual({
      inputNanoPerToken: 1500,
      cachedInputNanoPerToken: 150,
      outputNanoPerToken: 7500,
    });

    const liteAt = getModelRatesNano('gemini-3.5-flash-lite', { asOf: '2027-01-01T00:00:00.000Z' });
    expect(liteAt).toEqual({
      inputNanoPerToken: 600,
      cachedInputNanoPerToken: 60,
      outputNanoPerToken: 5000,
    });

    const fixtureAt = calculateWorstCaseCostNano(
      FIXTURE_MODEL,
      { maxInputTokens: 500_000, maxOutputTokens: 500_000 },
      { asOf: exactCutoff },
    );
    expect(fixtureAt).toBe(0);
  });

  it('rejects unknown models, invalid bounds, invalid usage, unsafe overflow, and zero paid overrides', () => {
    expect(() => getModelRatesNano('gpt-99-unknown')).toThrow(PricingError);

    // Negative / NaN / Infinity / fractional / unsafe bounds
    for (const bad of [-1, Number.NaN, Number.POSITIVE_INFINITY, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() =>
        calculateWorstCaseCostNano('gemini-3.8-flash', {
          maxInputTokens: bad,
          maxOutputTokens: 100,
        }),
      ).toThrow(PricingError);
      expect(() =>
        calculateWorstCaseCostNano('gemini-3.8-flash', {
          maxInputTokens: 100,
          maxOutputTokens: bad,
        }),
      ).toThrow(PricingError);
    }

    // cachedInputTokens > inputTokens
    expect(() =>
      calculateUsageCostNano('gemini-3.8-flash', {
        inputTokens: 100,
        cachedInputTokens: 101,
        outputTokens: 10,
      }),
    ).toThrow(PricingError);

    // Safe integer multiplication overflow
    expect(() =>
      calculateWorstCaseCostNano('gemini-3.8-flash', {
        maxInputTokens: 0,
        maxOutputTokens: Math.floor(Number.MAX_SAFE_INTEGER / 1000),
      }),
    ).toThrow(PricingError);

    // Zero pricing override is forbidden for non-fixture models
    expect(() =>
      getModelRatesNano('gemini-3.8-flash', {
        ratesOverride: {
          'gemini-3.8-flash': {
            inputNanoPerToken: 0,
            cachedInputNanoPerToken: 0,
            outputNanoPerToken: 0,
          },
        },
      }),
    ).toThrow(PricingError);

    // Invalid asOf date
    expect(() => getModelRatesNano('gemini-3.8-flash', { asOf: 'not-a-date' })).toThrow(
      PricingError,
    );

    // Negative USD conversion
    expect(() => usdToNanoUsd(-0.01)).toThrow(PricingError);
    expect(() => usdToNanoUsd(Number.NaN)).toThrow(PricingError);
  });
});
