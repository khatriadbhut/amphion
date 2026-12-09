import { describe, it, expect, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openBuilderDb } from '../server/db/index.js';
import { RequestBudget } from '../server/ai/budget.js';
import { FixtureAiProvider } from '../server/ai/fixture.js';
import { SpendLedger } from '../server/ai/ledger.js';
import { MeasuredAiError, MeasuredAiProvider } from '../server/ai/measured-provider.js';
import { FIXTURE_MODEL, type AiProvider, type AiRequest } from '../server/ai/types.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'amphion-measured-test-'));
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

function makeRequest(overrides: Partial<AiRequest> = {}): AiRequest {
  return {
    requestId: 'req_test_1',
    appId: 'app_test_1',
    purpose: 'plan',
    model: 'gemini-3.8-flash',
    maxInputTokens: 1000,
    maxOutputTokens: 500,
    thinking: 'low',
    payload: { secretPromptText: 'DEMO Patient Jordan Example DOB 03/04/1951' },
    ...overrides,
  };
}

describe('RequestBudget', () => {
  it('raises an edit limit without resetting elapsed time and never lowers it', () => {
    let now = 0;
    const budget = new RequestBudget({ kind: 'edit', clockMs: () => now });
    expect(budget.activeLimitMs).toBe(15_000);
    now = 12_000;
    expect(budget.extendTo(30_000)).toBe(true);
    expect(budget.extendTo(20_000)).toBe(false);
    expect(budget.snapshot()).toMatchObject({ activeLimitMs: 30_000, activeMs: 12_000, remainingActiveMs: 18_000 });
  });

  it('pauses active clock during user questions while tracking wall, userWait, and queue time separately', () => {
    let now = 1000;
    const budget = new RequestBudget({ kind: 'create', clockMs: () => now });
    expect(budget.activeLimitMs).toBe(30_000);
    expect(budget.maxAttempts).toBe(10);
    expect(budget.maxRepairs).toBe(2);

    // 4s active work (including 500ms queue wait)
    const endQueue = budget.beginQueueWait();
    now += 500;
    endQueue();
    now += 3500;
    expect(budget.activeMs()).toBe(4000);
    expect(budget.remainingActiveMs()).toBe(26_000);

    // Pause 60s while user answers start questions -> active clock MUST NOT advance!
    budget.pauseForUser();
    now += 60_000;
    expect(budget.activeMs()).toBe(4000);
    expect(budget.remainingActiveMs()).toBe(26_000);
    expect(budget.consumeAttempt('build', 'gemini').ok).toBe(false);

    const waited = budget.resumeAfterUser();
    expect(waited).toBe(60_000);

    // 10s more active execution
    now += 10_000;
    const snap = budget.snapshot();
    expect(snap.wallMs).toBe(74_000);
    expect(snap.userWaitMs).toBe(60_000);
    expect(snap.activeMs).toBe(14_000);
    expect(snap.queueMs).toBe(500);
    expect(snap.executionMs).toBe(13_500);
    expect(snap.remainingActiveMs).toBe(16_000);
  });

  it('enforces shared 10/8 attempts across purposes/fallback providers and strict 2-repair cap', () => {
    let now = 0;
    const createBudget = new RequestBudget({ kind: 'create', clockMs: () => now });
    // Mix purposes and providers (gemini + anthropic fallback + keeper)
    const seq: Array<['plan' | 'build' | 'custom_piece' | 'repair' | 'keeper', 'gemini' | 'anthropic']> = [
      ['plan', 'gemini'],
      ['build', 'gemini'],
      ['custom_piece', 'gemini'],
      ['repair', 'gemini'],
      ['repair', 'anthropic'], // 2nd repair on fallback provider
      ['keeper', 'gemini'],
      ['custom_piece', 'anthropic'],
      ['build', 'anthropic'],
      ['plan', 'anthropic'],
      ['keeper', 'gemini'],
    ];
    for (const [purpose, provider] of seq) {
      expect(createBudget.consumeAttempt(purpose, provider).ok).toBe(true);
    }
    expect(createBudget.snapshot().attemptsUsed).toBe(10);
    expect(createBudget.snapshot().repairsUsed).toBe(2);
    expect(createBudget.consumeAttempt('build', 'anthropic')).toMatchObject({
      ok: false,
      reason: 'attempts_exhausted',
    });

    // Separate check: 3rd repair blocked even when attempts remain
    const editBudget = new RequestBudget({ kind: 'edit', clockMs: () => now });
    expect(editBudget.activeLimitMs).toBe(15_000);
    expect(editBudget.maxAttempts).toBe(8);
    expect(editBudget.consumeAttempt('keeper', 'gemini').ok).toBe(true);
    expect(editBudget.consumeAttempt('build', 'gemini').ok).toBe(true);
    expect(editBudget.consumeAttempt('repair', 'gemini').ok).toBe(true);
    expect(editBudget.consumeAttempt('repair', 'anthropic').ok).toBe(true);
    expect(editBudget.consumeAttempt('repair', 'gemini')).toMatchObject({
      ok: false,
      reason: 'repairs_exhausted',
    });
    // Non-repair attempts still work up to 8 total
    for (let i = 0; i < 4; i += 1) {
      expect(editBudget.consumeAttempt('build', 'gemini').ok).toBe(true);
    }
    expect(editBudget.consumeAttempt('build', 'gemini')).toMatchObject({
      ok: false,
      reason: 'attempts_exhausted',
    });
  });
});

describe('MeasuredAiProvider', () => {
  it('never dispatches on pre-aborted signal or exceeded spend cap, and keeps ai_calls content-free', async () => {
    const db = openBuilderDb(path.join(tmp, 'pre-abort-and-privacy.db'));
    try {
      const ledger = new SpendLedger(db, 8);
      const fixture = new FixtureAiProvider({
        id: 'gemini',
        allowSimulatedPricedModels: true,
        steps: [
          {
            kind: 'error_unknown_usage',
            errorCode: 'provider_unavailable',
            message: 'RAW SECRET: AIzaFakeKey123 Patient DEMO Jordan Example failed',
          },
          {
            kind: 'ok',
            content: { code: 'export default function SecretApp() {}' },
            usage: { inputTokens: 600, cachedInputTokens: 200, outputTokens: 300 },
          },
        ],
      });
      const measured = new MeasuredAiProvider({
        provider: fixture,
        ledger,
        requireOfflineProvider: true,
        pricing: { asOf: '2026-12-06T12:00:00.000Z' },
      });

      const budget = new RequestBudget({ kind: 'create' });

      // Pre-aborted signal never dispatches, never reserves, never consumes attempt
      const aborted = new AbortController();
      aborted.abort();
      await expect(
        measured.execute(makeRequest(), { budget, signal: aborted.signal }),
      ).rejects.toMatchObject({ errorCode: 'pre_aborted' });
      expect(fixture.calls).toHaveLength(0);
      expect(budget.snapshot().attemptsUsed).toBe(0);
      expect(ledger.snapshot().counts.total).toBe(0);

      // Unknown-usage provider error charges FULL reservation and NEVER writes raw error string or payload to DB
      await expect(measured.execute(makeRequest(), { budget })).rejects.toMatchObject({
        errorCode: 'provider_unavailable',
      });
      expect(fixture.calls).toHaveLength(1);

      // Successful call
      const ok = await measured.execute(makeRequest({ requestId: 'req_test_2' }), { budget });
      expect(ok.usage.outputTokens).toBe(300);

      // Inspect every column of ai_calls to prove ZERO prompts, keys, patient strings, or raw errors exist
      const rows = db.prepare('SELECT * FROM ai_calls').all();
      const serialized = JSON.stringify(rows);
      expect(serialized).not.toContain('Jordan Example');
      expect(serialized).not.toContain('AIzaFakeKey123');
      expect(serialized).not.toContain('SecretApp');
      expect(serialized).not.toContain('secretPromptText');
      expect(serialized).toContain('provider_unavailable');
    } finally {
      db.close();
    }
  });

  it('handles hung/abort-ignoring providers and late completions/rejections without refunds or unhandled rejections', async () => {
    const db = openBuilderDb(path.join(tmp, 'hung-late.db'));
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => unhandled.push(reason);
    process.on('unhandledRejection', onUnhandled);

    try {
      const ledger = new SpendLedger(db, 8);
      const fixture = new FixtureAiProvider({
        id: 'gemini',
        allowSimulatedPricedModels: true,
        steps: [
          {
            kind: 'hung',
            ignoreAbort: true,
            lateOutcome: {
              afterMs: 60,
              kind: 'ok',
              content: { late: true },
              usage: { inputTokens: 10, cachedInputTokens: 0, outputTokens: 10 },
            },
          },
          {
            kind: 'hung',
            ignoreAbort: true,
            lateOutcome: {
              afterMs: 60,
              kind: 'error',
              message: 'late crash after timeout',
            },
          },
        ],
      });
      const measured = new MeasuredAiProvider({
        provider: fixture,
        ledger,
        requireOfflineProvider: true,
        pricing: { asOf: '2026-12-06T12:00:00.000Z' },
      });

      // Call 1: times out at 25ms, late success arrives at 60ms
      const b1 = new RequestBudget({ kind: 'create', activeLimitMs: 25 });
      let err1: unknown;
      try {
        await measured.execute(makeRequest({ requestId: 'req_hung_1' }), { budget: b1 });
      } catch (e) {
        err1 = e;
      }
      expect(err1).toBeInstanceOf(MeasuredAiError);
      const m1 = err1 as MeasuredAiError;
      expect(m1.errorCode).toBe('timeout');
      expect(m1.costNano).toBe(m1.reservedNano);

      // Call 2: times out at 25ms, late rejection arrives at 60ms
      const b2 = new RequestBudget({ kind: 'edit', activeLimitMs: 25 });
      await expect(
        measured.execute(makeRequest({ requestId: 'req_hung_2' }), { budget: b2 }),
      ).rejects.toMatchObject({ errorCode: 'timeout' });

      // Wait for both late outcomes to settle
      await new Promise((r) => setTimeout(r, 120));

      // Verify neither late success nor late rejection mutated the settled timeout rows or raised unhandledRejection
      expect(unhandled).toHaveLength(0);
      const row1 = ledger.getCall(m1.callId!);
      expect(row1?.status).toBe('failed');
      expect(row1?.error).toBe('timeout');
      expect(row1?.costNano).toBe(row1?.reservedNano);
      expect(ledger.snapshot().counts.ok).toBe(0);
      expect(ledger.snapshot().counts.failed).toBe(2);
    } finally {
      process.off('unhandledRejection', onUnhandled);
      db.close();
    }
  });

  it('charges full reservation on invalid usage and records full cost & fails on usage overrun', async () => {
    const db = openBuilderDb(path.join(tmp, 'overrun-usage.db'));
    try {
      const ledger = new SpendLedger(db, 0.01); // $0.01 cap
      const fixture = new FixtureAiProvider({
        id: 'gemini',
        allowSimulatedPricedModels: true,
        steps: [
          {
            kind: 'invalid_usage_return',
            content: { ok: true },
            usage: { inputTokens: -10, cachedInputTokens: 0, outputTokens: 5 },
          },
          {
            kind: 'ok',
            content: { ok: true },
            // Exceeds maxOutputTokens=100 -> actual cost = 500*750 + 5000*3750 = 19,125,000 nano ($0.019125) > $0.01 cap!
            usage: { inputTokens: 500, cachedInputTokens: 0, outputTokens: 5000 },
          },
        ],
      });
      const measured = new MeasuredAiProvider({
        provider: fixture,
        ledger,
        requireOfflineProvider: true,
        pricing: { asOf: '2026-12-06T12:00:00.000Z' },
      });

      const budget = new RequestBudget({ kind: 'create' });

      // 1. Malformed usage -> fails with invalid_usage and charges full reservation
      await expect(
        measured.execute(
          makeRequest({ requestId: 'req_bad_usage', maxInputTokens: 1000, maxOutputTokens: 100 }),
          { budget },
        ),
      ).rejects.toMatchObject({
        errorCode: 'invalid_usage',
        costNano: 1000 * 750 + 100 * 3750,
      });

      // 2. Usage overrun -> records full measured cost, flags overrun, fails, pushes ledger over cap
      await expect(
        measured.execute(
          makeRequest({ requestId: 'req_overrun', maxInputTokens: 1000, maxOutputTokens: 100 }),
          { budget },
        ),
      ).rejects.toMatchObject({
        errorCode: 'usage_overrun',
        overrun: true,
        costNano: 500 * 750 + 5000 * 3750,
      });

      expect(ledger.snapshot().overCap).toBe(true);

      // 3. Subsequent call is denied because ledger is now over cap
      await expect(
        measured.execute(
          makeRequest({ requestId: 'req_denied', maxInputTokens: 10, maxOutputTokens: 10 }),
          { budget },
        ),
      ).rejects.toMatchObject({ errorCode: 'spend_cap_exceeded' });
      expect(fixture.calls).toHaveLength(2); // 3rd call never dispatched
    } finally {
      db.close();
    }
  });

  it('rejects non-offline providers in offline mode and restricts fixture-offline model to offline fixture provider', async () => {
    const db = openBuilderDb(path.join(tmp, 'offline-guard.db'));
    try {
      const ledger = new SpendLedger(db, 8);
      const fakeLiveProvider: AiProvider = {
        id: 'gemini',
        offline: false,
        async generate() {
          throw new Error('must never be called');
        },
      };

      expect(
        () =>
          new MeasuredAiProvider({
            provider: fakeLiveProvider,
            ledger,
            requireOfflineProvider: true,
          }),
      ).toThrow(/offline/i);

      const nonOfflineWrapper = new MeasuredAiProvider({
        provider: fakeLiveProvider,
        ledger,
      });
      const budget = new RequestBudget({ kind: 'create' });
      await expect(
        nonOfflineWrapper.execute(makeRequest({ model: FIXTURE_MODEL }), { budget }),
      ).rejects.toMatchObject({ errorCode: 'invalid_request' });
    } finally {
      db.close();
    }
  });
});
