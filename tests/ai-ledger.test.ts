import { describe, it, expect, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { openBuilderDb } from '../server/db/index.js';
import {
  LedgerConflictError,
  LedgerError,
  LedgerIntegrityError,
  SpendCapExceededError,
  SpendLedger,
} from '../server/ai/ledger.js';
import { NANO_USD_PER_USD } from '../server/ai/pricing.js';

const execFileAsync = promisify(execFile);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'amphion-ledger-test-'));

afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe('SpendLedger (existing ai_calls table)', () => {
  it('enforces exact cap and refuses reservations 1 nano-USD beyond cap', () => {
    const db = openBuilderDb(path.join(tmp, 'exact-cap.db'));
    try {
      const ledger = new SpendLedger(db, 8);
      const r1 = ledger.reserve({
        requestId: 'req_1',
        appId: 'app_1',
        purpose: 'plan',
        provider: 'gemini',
        model: 'gemini-3.8-flash',
        reservedNano: 5 * NANO_USD_PER_USD,
      });
      const r2 = ledger.reserve({
        requestId: 'req_2',
        appId: 'app_1',
        purpose: 'build',
        provider: 'gemini',
        model: 'gemini-3.8-flash',
        reservedNano: 3 * NANO_USD_PER_USD,
      });

      const snap = ledger.snapshot();
      expect(snap.committedNano).toBe(8 * NANO_USD_PER_USD);
      expect(snap.remainingNano).toBe(0);
      expect(snap.atCap).toBe(true);
      expect(snap.overCap).toBe(false);
      expect(snap.attempts).toBe(2);

      // Even 1 nano-USD past $8.00 is refused
      expect(() =>
        ledger.reserve({
          requestId: 'req_3',
          purpose: 'repair',
          provider: 'gemini',
          model: 'gemini-3.8-flash',
          reservedNano: 1,
        }),
      ).toThrow(SpendCapExceededError);

      // Settling r1 below reservation frees the difference accurately
      ledger.settle({
        id: r1.id,
        status: 'ok',
        usage: { inputTokens: 1000, cachedInputTokens: 0, outputTokens: 1000 },
        costNano: 1 * NANO_USD_PER_USD,
        durationMs: 120,
      });
      expect(ledger.snapshot().remainingNano).toBe(4 * NANO_USD_PER_USD);
      expect(r2.id).toMatch(/^aic_/);
    } finally {
      db.close();
    }
  });

  it('retains pending reservations across independent DB handles and simulated process restarts', () => {
    const dbFile = path.join(tmp, 'restart.db');
    const db1 = openBuilderDb(dbFile);
    const ledger1 = new SpendLedger(db1, 8);
    const pending = ledger1.reserve({
      requestId: 'req_before_crash',
      purpose: 'build',
      provider: 'gemini',
      model: 'gemini-3.8-flash',
      reservedNano: 6 * NANO_USD_PER_USD,
    });
    // Simulate abrupt process crash: close DB without settling
    db1.close();

    // Independent DB handle after restart
    const db2 = openBuilderDb(dbFile);
    try {
      const ledger2 = new SpendLedger(db2, 8);
      const snap = ledger2.snapshot();
      expect(snap.reservedNano).toBe(6 * NANO_USD_PER_USD);
      expect(snap.remainingNano).toBe(2 * NANO_USD_PER_USD);
      expect(ledger2.listPendingReservations().map((r) => r.id)).toEqual([pending.id]);

      // Cannot exceed $8 cap across restart
      expect(() =>
        ledger2.reserve({
          requestId: 'req_after_restart',
          purpose: 'build',
          provider: 'gemini',
          model: 'gemini-3.8-flash',
          reservedNano: 2 * NANO_USD_PER_USD + 1,
        }),
      ).toThrow(SpendCapExceededError);

      // Exact remaining $2 succeeds
      const r2 = ledger2.reserve({
        requestId: 'req_after_restart_ok',
        purpose: 'build',
        provider: 'gemini',
        model: 'gemini-3.8-flash',
        reservedNano: 2 * NANO_USD_PER_USD,
      });
      expect(r2.reservedNano).toBe(2 * NANO_USD_PER_USD);
    } finally {
      db2.close();
    }
  });

  it('serializes simultaneous reservations across independent processes without exceeding cap on ties', async () => {
    const dbFile = path.join(tmp, 'concurrent-tie.db');
    const initDb = openBuilderDb(dbFile);
    initDb.close();

    // Launch 4 independent Node processes simultaneously trying to reserve $5 each against an $8 cap.
    // Exactly 1 must succeed and 3 must hit SpendCapExceededError.
    const workerScript = `
      import { openBuilderDb } from './server/db/index.js';
      import { SpendLedger, SpendCapExceededError } from './server/ai/ledger.js';
      const db = openBuilderDb(process.argv[1]);
      const ledger = new SpendLedger(db, 8);
      try {
        const res = ledger.reserve({
          requestId: 'req_proc_' + process.argv[2],
          purpose: 'build',
          provider: 'gemini',
          model: 'gemini-3.8-flash',
          reservedNano: 5_000_000_000,
        });
        console.log('RESERVED:' + res.id);
      } catch (err) {
        if (err instanceof SpendCapExceededError) {
          console.log('CAP_EXCEEDED');
        } else {
          console.error(err);
          process.exit(2);
        }
      } finally {
        db.close();
      }
    `;

    const outcomes = await Promise.all(
      [1, 2, 3, 4].map(async (i) => {
        const { stdout } = await execFileAsync(
          process.execPath,
          ['--import', 'tsx', '--input-type=module', '-e', workerScript, dbFile, String(i)],
          { cwd: path.resolve(import.meta.dirname, '..') },
        );
        return stdout.trim();
      }),
    );

    const reserved = outcomes.filter((o) => o.startsWith('RESERVED:'));
    const rejected = outcomes.filter((o) => o === 'CAP_EXCEEDED');
    expect(reserved).toHaveLength(1);
    expect(rejected).toHaveLength(3);

    const checkDb = openBuilderDb(dbFile);
    try {
      const snap = new SpendLedger(checkDb, 8).snapshot();
      expect(snap.committedNano).toBe(5 * NANO_USD_PER_USD);
      expect(snap.overCap).toBe(false);
    } finally {
      checkDb.close();
    }
  });

  it('enforces settlement idempotence, rejects conflicting settlements, and handles unknown-usage failures', () => {
    const db = openBuilderDb(path.join(tmp, 'settle.db'));
    try {
      const ledger = new SpendLedger(db, 8);
      const r1 = ledger.reserve({
        requestId: 'req_idem',
        purpose: 'plan',
        provider: 'gemini',
        model: 'gemini-3.8-flash',
        reservedNano: 1_000_000_000,
      });

      const first = ledger.settle({
        id: r1.id,
        status: 'ok',
        usage: { inputTokens: 100, cachedInputTokens: 20, outputTokens: 50 },
        costNano: 250_000_000,
        durationMs: 310,
      });
      expect(first.idempotent).toBe(false);

      // Exact duplicate settlement is idempotent
      const dup = ledger.settle({
        id: r1.id,
        status: 'ok',
        usage: { inputTokens: 100, cachedInputTokens: 20, outputTokens: 50 },
        costNano: 250_000_000,
        durationMs: 310,
      });
      expect(dup.idempotent).toBe(true);
      expect(dup.costNano).toBe(250_000_000);

      // Conflicting settlement fails without modifying DB
      expect(() =>
        ledger.settle({
          id: r1.id,
          status: 'ok',
          usage: { inputTokens: 100, cachedInputTokens: 20, outputTokens: 50 },
          costNano: 100_000_000,
          durationMs: 310,
        }),
      ).toThrow(LedgerConflictError);

      // Cannot release an already-settled row
      expect(() => ledger.releaseNotDispatched(r1.id, 'not_dispatched')).toThrow(
        LedgerConflictError,
      );

      // Unknown-usage dispatched failure MUST charge full reservation
      const r2 = ledger.reserve({
        requestId: 'req_unknown_fail',
        purpose: 'build',
        provider: 'gemini',
        model: 'gemini-3.8-flash',
        reservedNano: 750_000_000,
      });
      expect(() =>
        ledger.settle({
          id: r2.id,
          status: 'failed',
          usage: null,
          costNano: 0, // attempting to refund unknown-usage call must fail!
          durationMs: 500,
          errorCode: 'timeout',
        }),
      ).toThrow(LedgerError);

      const failSettled = ledger.settle({
        id: r2.id,
        status: 'failed',
        usage: null,
        durationMs: 500,
        errorCode: 'timeout',
      });
      expect(failSettled.costNano).toBe(750_000_000);
      expect(ledger.snapshot().spentNano).toBe(1_000_000_000);
    } finally {
      db.close();
    }
  });

  it('releases provably not-dispatched reservations at $0 and records full cost on overruns', () => {
    const db = openBuilderDb(path.join(tmp, 'release-overrun.db'));
    try {
      const ledger = new SpendLedger(db, 2);

      const notSent = ledger.reserve({
        requestId: 'req_pre_abort',
        purpose: 'plan',
        provider: 'gemini',
        model: 'gemini-3.8-flash',
        reservedNano: 1_500_000_000,
      });
      const released = ledger.releaseNotDispatched(notSent.id, 'pre_aborted');
      expect(released.costNano).toBe(0);
      expect(released.idempotent).toBe(false);
      // Duplicate release is idempotent
      expect(ledger.releaseNotDispatched(notSent.id, 'pre_aborted').idempotent).toBe(true);

      const afterRelease = ledger.snapshot();
      expect(afterRelease.spentNano).toBe(0);
      expect(afterRelease.reservedNano).toBe(0);
      expect(afterRelease.remainingNano).toBe(2_000_000_000);
      expect(afterRelease.attempts).toBe(0);
      expect(afterRelease.counts.notDispatched).toBe(1);

      // Overrun: reserved $1.00, actual measured cost $2.50 -> NEVER clamped; blocks subsequent calls
      const rOver = ledger.reserve({
        requestId: 'req_overrun',
        purpose: 'build',
        provider: 'gemini',
        model: 'gemini-3.8-flash',
        reservedNano: 1_000_000_000,
      });
      const settledOver = ledger.settle({
        id: rOver.id,
        status: 'failed',
        usage: { inputTokens: 1000, cachedInputTokens: 0, outputTokens: 999_999 },
        costNano: 2_500_000_000,
        durationMs: 900,
        errorCode: 'usage_overrun',
      });
      expect(settledOver.overrun).toBe(true);
      expect(settledOver.overrunNano).toBe(1_500_000_000);
      expect(settledOver.costNano).toBe(2_500_000_000);

      const snapOver = ledger.snapshot();
      expect(snapOver.spentNano).toBe(2_500_000_000);
      expect(snapOver.overCap).toBe(true);
      expect(snapOver.overCapNano).toBe(500_000_000);
      expect(snapOver.remainingNano).toBe(0);
      expect(snapOver.counts.overruns).toBe(1);

      expect(() =>
        ledger.reserve({
          requestId: 'req_after_overrun',
          purpose: 'plan',
          provider: 'gemini',
          model: 'gemini-3.8-flash',
          reservedNano: 1,
        }),
      ).toThrow(SpendCapExceededError);
    } finally {
      db.close();
    }
  });

  it('fails closed on corrupted monetary rows and rejects raw text metadata/errors', () => {
    const db = openBuilderDb(path.join(tmp, 'corrupt.db'));
    try {
      const ledger = new SpendLedger(db, 8);
      // Reject non-opaque requestId (e.g. prompt text)
      expect(() =>
        ledger.reserve({
          requestId: 'Track Maria Gonzalez wheelchair order',
          purpose: 'plan',
          provider: 'gemini',
          model: 'gemini-3.8-flash',
          reservedNano: 100,
        }),
      ).toThrow(LedgerError);

      // Reject raw exception string in errorCode
      const r = ledger.reserve({
        requestId: 'req_raw_err',
        purpose: 'plan',
        provider: 'gemini',
        model: 'gemini-3.8-flash',
        reservedNano: 100,
      });
      expect(() =>
        ledger.settle({
          id: r.id,
          status: 'failed',
          usage: null,
          durationMs: 10,
          // @ts-expect-error testing runtime rejection of raw error text
          errorCode: 'GoogleAPIError: API key AIzaSecret leaked',
        }),
      ).toThrow(LedgerError);

      // Inject corrupted negative reserved_usd directly into SQLite
      db.prepare(
        `INSERT INTO ai_calls (id, request_id, purpose, provider, model, status, reserved_usd, cost_usd, created_at)
         VALUES ('aic_bad', 'req_bad', 'plan', 'gemini', 'gemini-3.8-flash', 'reserved', -5.0, NULL, '2026-12-06T00:00:00Z')`,
      ).run();

      expect(() => ledger.snapshot()).toThrow(LedgerIntegrityError);
      expect(() =>
        ledger.reserve({
          requestId: 'req_blocked_by_corrupt',
          purpose: 'plan',
          provider: 'gemini',
          model: 'gemini-3.8-flash',
          reservedNano: 100,
        }),
      ).toThrow(LedgerIntegrityError);
    } finally {
      db.close();
    }
  });
});
