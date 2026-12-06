/**
 * SQLite-backed spend ledger operating directly on the existing `ai_calls` table.
 *
 * Design invariants:
 * - No schema migrations, no global state, no prompt/content/raw-error storage.
 * - All reservations and settlements run in `BEGIN IMMEDIATE` transactions so
 *   concurrent DB handles / processes serialize cleanly without exceeding the cap.
 * - Persisted SQLite REAL USD columns are rounded to exact integer nano-USD on
 *   read; all comparisons and sums use safe-integer nano-USD arithmetic.
 * - Corrupted/invalid monetary rows fail closed (`LedgerIntegrityError`).
 * - Reservations surviving a crash/restart stay allocated (never auto-refunded).
 * - Measured costs above reservation are recorded in full (never clamped) and
 *   flagged as overruns; subsequent calls are denied once committed >= cap.
 * - Only provably not-dispatched reservations may be released at $0 via
 *   `releaseNotDispatched`.
 * - Configured cap is a process-wide fixed setting; all ledger instances sharing
 *   a database must use the same cap.
 */

import crypto from 'node:crypto';
import type Database from 'better-sqlite3';
import {
  assertNonNegativeSafeInt,
  nanoUsdToUsd,
  safeAddNano,
  usdToNanoUsd,
  validateUsage,
} from './pricing.js';
import {
  isAiErrorCode,
  isAiModelId,
  isAiProviderId,
  isAiPurpose,
  isNotDispatchedErrorCode,
  isValidOpaqueId,
  type AiCallStatus,
  type AiErrorCode,
  type AiModelId,
  type AiProviderId,
  type AiPurpose,
  type AiUsage,
  type NotDispatchedErrorCode,
} from './types.js';

export const DEFAULT_SPEND_CAP_USD = 8;

export interface SpendLedgerOptions {
  capUsd?: number;
  now?: () => string;
}

export interface ReserveCallInput {
  requestId: string;
  appId?: string | null;
  purpose: AiPurpose;
  provider: AiProviderId;
  model: AiModelId;
  reservedNano: number;
}

export interface SpendReservation {
  id: string;
  requestId: string;
  appId: string | null;
  purpose: AiPurpose;
  provider: AiProviderId;
  model: AiModelId;
  reservedNano: number;
  reservedUsd: number;
  createdAt: string;
}

export interface SettleCallInput {
  id: string;
  status: 'ok' | 'failed';
  usage?: AiUsage | null;
  /**
   * Actual measured cost in nano-USD.
   * For `status: 'failed'` with unknown usage (`usage == null`), may be omitted
   * (defaults to full reservation) or must equal the full reservation.
   */
  costNano?: number;
  durationMs: number;
  errorCode?: AiErrorCode | null;
}

export interface SettleCallResult {
  id: string;
  status: 'ok' | 'failed';
  reservedNano: number;
  costNano: number;
  costUsd: number;
  overrun: boolean;
  overrunNano: number;
  idempotent: boolean;
}

export interface ReleaseResult {
  id: string;
  status: 'failed';
  reservedNano: number;
  costNano: 0;
  errorCode: NotDispatchedErrorCode;
  idempotent: boolean;
}

export interface SpendSnapshot {
  capNano: number;
  capUsd: number;
  spentNano: number;
  spentUsd: number;
  reservedNano: number;
  reservedUsd: number;
  committedNano: number;
  committedUsd: number;
  remainingNano: number;
  remainingUsd: number;
  atCap: boolean;
  overCap: boolean;
  overCapNano: number;
  attempts: number;
  counts: {
    total: number;
    reserved: number;
    ok: number;
    failed: number;
    notDispatched: number;
    overruns: number;
  };
}

export interface PendingReservationRecord {
  id: string;
  requestId: string;
  appId: string | null;
  purpose: string;
  provider: string;
  model: string;
  reservedNano: number;
  reservedUsd: number;
  createdAt: string;
}

export interface AiCallRecord {
  id: string;
  requestId: string;
  appId: string | null;
  purpose: string;
  provider: string;
  model: string;
  status: AiCallStatus;
  reservedNano: number;
  costNano: number | null;
  inputTokens: number | null;
  cachedTokens: number | null;
  outputTokens: number | null;
  ms: number | null;
  error: string | null;
  createdAt: string;
}

export class LedgerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LedgerError';
  }
}

export class SpendCapExceededError extends LedgerError {
  readonly capNano: number;
  readonly committedNano: number;
  readonly requestedNano: number;

  constructor(capNano: number, committedNano: number, requestedNano: number) {
    super(
      `Spend cap exceeded: committed ${nanoUsdToUsd(committedNano)} USD + requested ${nanoUsdToUsd(requestedNano)} USD > cap ${nanoUsdToUsd(capNano)} USD`,
    );
    this.name = 'SpendCapExceededError';
    this.capNano = capNano;
    this.committedNano = committedNano;
    this.requestedNano = requestedNano;
  }
}

export class LedgerIntegrityError extends LedgerError {
  constructor(message: string) {
    super(message);
    this.name = 'LedgerIntegrityError';
  }
}

export class LedgerConflictError extends LedgerError {
  constructor(message: string) {
    super(message);
    this.name = 'LedgerConflictError';
  }
}

interface RawMonetaryRow {
  id: string;
  status: string;
  reserved_usd: unknown;
  cost_usd: unknown;
  error: unknown;
}

interface RawFullRow extends RawMonetaryRow {
  request_id: string;
  app_id: string | null;
  purpose: string;
  provider: string;
  model: string;
  input_tokens: number | null;
  cached_tokens: number | null;
  output_tokens: number | null;
  ms: number | null;
  created_at: string;
}

function parsePersistedUsdToNano(value: unknown, field: string, rowId: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new LedgerIntegrityError(`Invalid ${field} in ai_calls row ${rowId}`);
  }
  try {
    return usdToNanoUsd(value, `${field}(${rowId})`);
  } catch {
    throw new LedgerIntegrityError(`Unsafe ${field} in ai_calls row ${rowId}`);
  }
}

function newAiCallId(): string {
  return `aic_${crypto.randomBytes(12).toString('base64url')}`;
}

export class SpendLedger {
  private readonly db: Database.Database;
  readonly capNano: number;
  readonly capUsd: number;
  private readonly now: () => string;

  private readonly selectMonetaryStmt: Database.Statement;
  private readonly selectByIdStmt: Database.Statement;
  private readonly selectPendingStmt: Database.Statement;
  private readonly insertReserveStmt: Database.Statement;
  private readonly updateSettleStmt: Database.Statement;

  constructor(db: Database.Database, capUsdOrOptions: number | SpendLedgerOptions = DEFAULT_SPEND_CAP_USD) {
    const opts: SpendLedgerOptions =
      typeof capUsdOrOptions === 'number' ? { capUsd: capUsdOrOptions } : capUsdOrOptions;
    const capUsd = opts.capUsd ?? DEFAULT_SPEND_CAP_USD;
    this.capNano = usdToNanoUsd(capUsd, 'capUsd');
    this.capUsd = nanoUsdToUsd(this.capNano);
    this.db = db;
    this.now = opts.now ?? (() => new Date().toISOString());

    this.selectMonetaryStmt = db.prepare(
      'SELECT id, status, reserved_usd, cost_usd, error FROM ai_calls',
    );
    this.selectByIdStmt = db.prepare(
      `SELECT id, request_id, app_id, purpose, provider, model, status,
              reserved_usd, cost_usd, input_tokens, cached_tokens, output_tokens,
              ms, error, created_at
         FROM ai_calls WHERE id = ?`,
    );
    this.selectPendingStmt = db.prepare(
      `SELECT id, request_id, app_id, purpose, provider, model,
              reserved_usd, created_at
         FROM ai_calls WHERE status = 'reserved' ORDER BY created_at ASC, id ASC`,
    );
    this.insertReserveStmt = db.prepare(
      `INSERT INTO ai_calls (
         id, request_id, app_id, purpose, provider, model,
         status, reserved_usd, cost_usd, input_tokens, cached_tokens,
         output_tokens, ms, error, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, 'reserved', ?, NULL, NULL, NULL, NULL, NULL, NULL, ?)`,
    );
    this.updateSettleStmt = db.prepare(
      `UPDATE ai_calls
          SET status = ?,
              cost_usd = ?,
              input_tokens = ?,
              cached_tokens = ?,
              output_tokens = ?,
              ms = ?,
              error = ?
        WHERE id = ? AND status = 'reserved'`,
    );
  }

  private computeSnapshotInTx(): SpendSnapshot {
    const rows = this.selectMonetaryStmt.all() as RawMonetaryRow[];
    let spentNano = 0;
    let reservedNano = 0;
    let reservedCount = 0;
    let okCount = 0;
    let failedCount = 0;
    let notDispatchedCount = 0;
    let overrunsCount = 0;

    for (const row of rows) {
      const rowId = typeof row.id === 'string' ? row.id : '<unknown>';
      const rowReservedNano = parsePersistedUsdToNano(row.reserved_usd, 'reserved_usd', rowId);

      if (row.status === 'reserved') {
        if (row.cost_usd !== null && row.cost_usd !== undefined) {
          throw new LedgerIntegrityError(
            `Reserved ai_calls row ${rowId} unexpectedly has cost_usd`,
          );
        }
        reservedNano = safeAddNano(reservedNano, rowReservedNano, 'reserved total');
        reservedCount += 1;
      } else if (row.status === 'ok' || row.status === 'failed') {
        const rowCostNano = parsePersistedUsdToNano(row.cost_usd, 'cost_usd', rowId);
        spentNano = safeAddNano(spentNano, rowCostNano, 'spent total');
        if (rowCostNano > rowReservedNano) {
          overrunsCount += 1;
        }
        if (row.status === 'ok') {
          okCount += 1;
        } else {
          failedCount += 1;
          if (rowCostNano === 0 && isNotDispatchedErrorCode(row.error)) {
            notDispatchedCount += 1;
          }
        }
      } else {
        throw new LedgerIntegrityError(`Invalid status in ai_calls row ${rowId}`);
      }
    }

    const committedNano = safeAddNano(spentNano, reservedNano, 'committed total');
    const overCap = committedNano > this.capNano;
    const atCap = committedNano >= this.capNano;
    const overCapNano = overCap ? committedNano - this.capNano : 0;
    const remainingNano = overCap ? 0 : this.capNano - committedNano;
    const total = rows.length;
    const attempts = total - notDispatchedCount;

    return {
      capNano: this.capNano,
      capUsd: this.capUsd,
      spentNano,
      spentUsd: nanoUsdToUsd(spentNano),
      reservedNano,
      reservedUsd: nanoUsdToUsd(reservedNano),
      committedNano,
      committedUsd: nanoUsdToUsd(committedNano),
      remainingNano,
      remainingUsd: nanoUsdToUsd(remainingNano),
      atCap,
      overCap,
      overCapNano,
      attempts,
      counts: {
        total,
        reserved: reservedCount,
        ok: okCount,
        failed: failedCount,
        notDispatched: notDispatchedCount,
        overruns: overrunsCount,
      },
    };
  }

  /**
   * Atomically reserve worst-case spend for an upcoming AI provider attempt.
   * Uses `BEGIN IMMEDIATE` so concurrent handles/processes never exceed the cap.
   */
  reserve(input: ReserveCallInput): SpendReservation {
    if (!isValidOpaqueId(input.requestId)) {
      throw new LedgerError('requestId must be a non-empty opaque identifier');
    }
    const appId = input.appId ?? null;
    if (appId !== null && !isValidOpaqueId(appId)) {
      throw new LedgerError('appId must be a valid opaque identifier or null');
    }
    if (!isAiPurpose(input.purpose)) {
      throw new LedgerError(`Disallowed purpose: ${String(input.purpose)}`);
    }
    if (!isAiProviderId(input.provider)) {
      throw new LedgerError(`Disallowed provider: ${String(input.provider)}`);
    }
    if (!isAiModelId(input.model)) {
      throw new LedgerError(`Disallowed model: ${String(input.model)}`);
    }
    const reservedNano = assertNonNegativeSafeInt(input.reservedNano, 'reservedNano');

    const tx = this.db.transaction((): SpendReservation => {
      const snap = this.computeSnapshotInTx();
      const projectedNano = safeAddNano(snap.committedNano, reservedNano, 'projected spend');
      if (projectedNano > this.capNano) {
        throw new SpendCapExceededError(this.capNano, snap.committedNano, reservedNano);
      }

      const id = newAiCallId();
      const createdAt = this.now();
      const reservedUsd = nanoUsdToUsd(reservedNano);

      this.insertReserveStmt.run(
        id,
        input.requestId,
        appId,
        input.purpose,
        input.provider,
        input.model,
        reservedUsd,
        createdAt,
      );

      return {
        id,
        requestId: input.requestId,
        appId,
        purpose: input.purpose,
        provider: input.provider,
        model: input.model,
        reservedNano,
        reservedUsd,
        createdAt,
      };
    });

    return tx.immediate();
  }

  /**
   * Atomically settle a dispatched reservation to `'ok'` or `'failed'`.
   * - Exact duplicate settlements are idempotent.
   * - Conflicting settlements throw `LedgerConflictError`.
   * - Dispatched failures with unknown usage MUST charge the full reservation.
   * - Measured cost above reservation is persisted in full (never clamped).
   */
  settle(input: SettleCallInput): SettleCallResult {
    if (!isValidOpaqueId(input.id)) {
      throw new LedgerError('Invalid call id');
    }
    if (input.status !== 'ok' && input.status !== 'failed') {
      throw new LedgerError(`Invalid settlement status: ${String(input.status)}`);
    }
    const durationMs = assertNonNegativeSafeInt(input.durationMs, 'durationMs');

    let errorCode: AiErrorCode | null = null;
    if (input.status === 'ok') {
      if (input.errorCode !== undefined && input.errorCode !== null) {
        throw new LedgerError('Successful settlement must not include an errorCode');
      }
      if (input.usage == null) {
        throw new LedgerError('Successful settlement requires measured usage');
      }
    } else {
      if (!isAiErrorCode(input.errorCode)) {
        throw new LedgerError(
          `Failed settlement requires an allowlisted errorCode, got: ${String(input.errorCode)}`,
        );
      }
      errorCode = input.errorCode;
    }

    const validUsage = input.usage != null ? validateUsage(input.usage) : null;

    const tx = this.db.transaction((): SettleCallResult => {
      const existing = this.selectByIdStmt.get(input.id) as RawFullRow | undefined;
      if (!existing) {
        throw new LedgerError(`Unknown ai_calls reservation: ${input.id}`);
      }

      const existingReservedNano = parsePersistedUsdToNano(
        existing.reserved_usd,
        'reserved_usd',
        existing.id,
      );

      let finalCostNano: number;
      if (validUsage === null) {
        // Failed dispatched call with unknown usage: charge FULL reservation.
        if (input.costNano !== undefined && input.costNano !== existingReservedNano) {
          throw new LedgerError(
            'Dispatched failure with unknown usage must charge the full reservation',
          );
        }
        finalCostNano = existingReservedNano;
      } else {
        if (input.costNano === undefined) {
          throw new LedgerError('Settlement with known usage requires costNano');
        }
        finalCostNano = assertNonNegativeSafeInt(input.costNano, 'costNano');
      }

      const targetInputTokens = validUsage ? validUsage.inputTokens : null;
      const targetCachedTokens = validUsage ? validUsage.cachedInputTokens : null;
      const targetOutputTokens = validUsage ? validUsage.outputTokens : null;

      const overrun = finalCostNano > existingReservedNano;
      const overrunNano = overrun ? finalCostNano - existingReservedNano : 0;

      if (existing.status === 'reserved') {
        const res = this.updateSettleStmt.run(
          input.status,
          nanoUsdToUsd(finalCostNano),
          targetInputTokens,
          targetCachedTokens,
          targetOutputTokens,
          durationMs,
          errorCode,
          input.id,
        );
        if (res.changes !== 1) {
          throw new LedgerConflictError(`Concurrent state change while settling ${input.id}`);
        }
        return {
          id: input.id,
          status: input.status,
          reservedNano: existingReservedNano,
          costNano: finalCostNano,
          costUsd: nanoUsdToUsd(finalCostNano),
          overrun,
          overrunNano,
          idempotent: false,
        };
      }

      // Already settled: verify exact match for idempotence, otherwise fail conflict.
      const existingCostNano = parsePersistedUsdToNano(
        existing.cost_usd,
        'cost_usd',
        existing.id,
      );
      const matches =
        existing.status === input.status &&
        existingCostNano === finalCostNano &&
        existing.input_tokens === targetInputTokens &&
        existing.cached_tokens === targetCachedTokens &&
        existing.output_tokens === targetOutputTokens &&
        existing.ms === durationMs &&
        (existing.error ?? null) === errorCode;

      if (!matches) {
        throw new LedgerConflictError(
          `Conflicting settlement for ai_calls row ${input.id} (already ${existing.status})`,
        );
      }

      return {
        id: input.id,
        status: input.status,
        reservedNano: existingReservedNano,
        costNano: finalCostNano,
        costUsd: nanoUsdToUsd(finalCostNano),
        overrun,
        overrunNano,
        idempotent: true,
      };
    });

    return tx.immediate();
  }

  /**
   * Releases a reservation at $0 ONLY when the provider call was provably NEVER dispatched.
   * Never call this after `provider.generate(...)` has been invoked.
   */
  releaseNotDispatched(
    id: string,
    errorCode: NotDispatchedErrorCode = 'not_dispatched',
  ): ReleaseResult {
    if (!isValidOpaqueId(id)) {
      throw new LedgerError('Invalid call id');
    }
    if (!isNotDispatchedErrorCode(errorCode)) {
      throw new LedgerError(`Disallowed not-dispatched errorCode: ${String(errorCode)}`);
    }

    const tx = this.db.transaction((): ReleaseResult => {
      const existing = this.selectByIdStmt.get(id) as RawFullRow | undefined;
      if (!existing) {
        throw new LedgerError(`Unknown ai_calls reservation: ${id}`);
      }
      const existingReservedNano = parsePersistedUsdToNano(
        existing.reserved_usd,
        'reserved_usd',
        existing.id,
      );

      if (existing.status === 'reserved') {
        const res = this.updateSettleStmt.run('failed', 0, 0, 0, 0, 0, errorCode, id);
        if (res.changes !== 1) {
          throw new LedgerConflictError(`Concurrent state change while releasing ${id}`);
        }
        return {
          id,
          status: 'failed',
          reservedNano: existingReservedNano,
          costNano: 0,
          errorCode,
          idempotent: false,
        };
      }

      const existingCostNano = parsePersistedUsdToNano(
        existing.cost_usd,
        'cost_usd',
        existing.id,
      );
      const matches =
        existing.status === 'failed' &&
        existingCostNano === 0 &&
        existing.input_tokens === 0 &&
        existing.cached_tokens === 0 &&
        existing.output_tokens === 0 &&
        existing.ms === 0 &&
        existing.error === errorCode;

      if (!matches) {
        throw new LedgerConflictError(
          `Cannot release already-settled ai_calls row ${id} (${existing.status})`,
        );
      }

      return {
        id,
        status: 'failed',
        reservedNano: existingReservedNano,
        costNano: 0,
        errorCode,
        idempotent: true,
      };
    });

    return tx.immediate();
  }

  snapshot(): SpendSnapshot {
    const tx = this.db.transaction(() => this.computeSnapshotInTx());
    return tx();
  }

  /**
   * Lists outstanding reservations (e.g., surviving a crash/restart).
   * Reservations stay allocated and are never auto-refunded.
   */
  listPendingReservations(): PendingReservationRecord[] {
    const rows = this.selectPendingStmt.all() as RawFullRow[];
    return rows.map((row) => {
      const reservedNano = parsePersistedUsdToNano(row.reserved_usd, 'reserved_usd', row.id);
      return {
        id: row.id,
        requestId: row.request_id,
        appId: row.app_id,
        purpose: row.purpose,
        provider: row.provider,
        model: row.model,
        reservedNano,
        reservedUsd: nanoUsdToUsd(reservedNano),
        createdAt: row.created_at,
      };
    });
  }

  getCall(id: string): AiCallRecord | null {
    const row = this.selectByIdStmt.get(id) as RawFullRow | undefined;
    if (!row) return null;
    const reservedNano = parsePersistedUsdToNano(row.reserved_usd, 'reserved_usd', row.id);
    const costNano =
      row.cost_usd === null || row.cost_usd === undefined
        ? null
        : parsePersistedUsdToNano(row.cost_usd, 'cost_usd', row.id);
    return {
      id: row.id,
      requestId: row.request_id,
      appId: row.app_id,
      purpose: row.purpose,
      provider: row.provider,
      model: row.model,
      status: row.status as AiCallStatus,
      reservedNano,
      costNano,
      inputTokens: row.input_tokens,
      cachedTokens: row.cached_tokens,
      outputTokens: row.output_tokens,
      ms: row.ms,
      error: typeof row.error === 'string' ? row.error : null,
      createdAt: row.created_at,
    };
  }
}
