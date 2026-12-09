/**
 * Per-request execution budget shared across all provider attempts (plan, build,
 * custom pieces, repairs, retries, fallback providers, and context keeper).
 *
 * Locked defaults:
 * - New request (`create`): 45,000 ms active time, 10 provider attempts, <= 2 AI repairs.
 * - Edit request (`edit`):  30,000 ms active time (45,000 with custom writing), 8 provider attempts, <= 2 AI repairs.
 * The product target stays 30 s (the brief: nobody waits more than 30 s; the test sets report it); the extra 15 s is
 * slack so one slow model call finishes late instead of failing (the user, 10 Dec).
 *
 * Active clock pauses while waiting for user answers (`pauseForUser` / `resumeAfterUser`);
 * elapsed wall time, user-wait time, and queue time are all tracked separately.
 */

import type { AiProviderId, AiPurpose } from './types.js';

export type RequestKind = 'create' | 'edit';

export interface RequestBudgetLimits {
  readonly activeLimitMs: number;
  readonly maxAttempts: number;
  readonly maxRepairs: number;
}

/** Hard cut-off for work that writes custom pieces (and every creation). Target is still 30 s. */
export const CUSTOM_WORK_LIMIT_MS = 45_000;

export const REQUEST_BUDGET_DEFAULTS: Readonly<Record<RequestKind, RequestBudgetLimits>> =
  Object.freeze({
    create: Object.freeze({
      activeLimitMs: CUSTOM_WORK_LIMIT_MS,
      maxAttempts: 10,
      maxRepairs: 2,
    }),
    edit: Object.freeze({
      activeLimitMs: 30_000,
      maxAttempts: 8,
      maxRepairs: 2,
    }),
  });

export interface RequestBudgetOptions {
  kind: RequestKind;
  /** Optional overrides for deterministic unit tests. */
  activeLimitMs?: number;
  maxAttempts?: number;
  maxRepairs?: number;
  /** Injectable monotonic clock in milliseconds (defaults to `performance.now`). */
  clockMs?: () => number;
}

export type ConsumeAttemptResult =
  | {
      ok: true;
      attemptNumber: number;
      repairNumber: number | null;
      remainingActiveMs: number;
    }
  | {
      ok: false;
      reason: 'paused' | 'timeout' | 'attempts_exhausted' | 'repairs_exhausted';
      remainingActiveMs: number;
    };

export interface RequestBudgetSnapshot {
  kind: RequestKind;
  activeLimitMs: number;
  maxAttempts: number;
  maxRepairs: number;
  attemptsUsed: number;
  remainingAttempts: number;
  repairsUsed: number;
  remainingRepairs: number;
  pausedForUser: boolean;
  wallMs: number;
  userWaitMs: number;
  activeMs: number;
  remainingActiveMs: number;
  queueMs: number;
  executionMs: number;
  attemptsByPurpose: Record<AiPurpose, number>;
  attemptsByProvider: Record<AiProviderId, number>;
}

function assertPositiveOrZeroFinite(value: number, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new Error(`${label} must be a finite non-negative number`);
  }
  return value;
}

function assertNonNegInt(value: number, label: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${label} must be a non-negative safe integer`);
  }
  return value;
}

export class RequestBudget {
  readonly kind: RequestKind;
  readonly maxAttempts: number;
  readonly maxRepairs: number;

  private limitMs: number;
  private readonly clockMs: () => number;
  private readonly startedAtMs: number;
  private pausedSinceMs: number | null = null;
  private accumulatedUserWaitMs = 0;
  private accumulatedQueueMs = 0;

  private attemptsUsed = 0;
  private repairsUsed = 0;

  private readonly byPurpose: Record<AiPurpose, number> = {
    plan: 0,
    build: 0,
    custom_piece: 0,
    repair: 0,
    keeper: 0,
  };

  private readonly byProvider: Record<AiProviderId, number> = {
    gemini: 0,
    anthropic: 0,
    fixture: 0,
  };

  constructor(options: RequestBudgetOptions) {
    const defaults = REQUEST_BUDGET_DEFAULTS[options.kind];
    this.kind = options.kind;
    this.limitMs = assertPositiveOrZeroFinite(
      options.activeLimitMs ?? defaults.activeLimitMs,
      'activeLimitMs',
    );
    this.maxAttempts = assertNonNegInt(
      options.maxAttempts ?? defaults.maxAttempts,
      'maxAttempts',
    );
    this.maxRepairs = assertNonNegInt(
      options.maxRepairs ?? defaults.maxRepairs,
      'maxRepairs',
    );
    this.clockMs = options.clockMs ?? (() => performance.now());
    this.startedAtMs = this.clockMs();
  }

  get activeLimitMs(): number {
    return this.limitMs;
  }

  extendTo(ms: number): boolean {
    if (assertPositiveOrZeroFinite(ms, 'activeLimitMs') <= this.limitMs) return false;
    this.limitMs = ms;
    return true;
  }

  nowMs(): number {
    return this.clockMs();
  }

  isPausedForUser(): boolean {
    return this.pausedSinceMs !== null;
  }

  pauseForUser(): void {
    if (this.pausedSinceMs !== null) {
      throw new Error('RequestBudget is already paused waiting for user');
    }
    this.pausedSinceMs = this.clockMs();
  }

  resumeAfterUser(): number {
    if (this.pausedSinceMs === null) {
      throw new Error('RequestBudget is not currently paused waiting for user');
    }
    const elapsed = Math.max(0, this.clockMs() - this.pausedSinceMs);
    this.accumulatedUserWaitMs += elapsed;
    this.pausedSinceMs = null;
    return elapsed;
  }

  /**
   * Records queue wait duration separately from execution/wall time.
   * Queue wait does not pause the active clock; it is reported separately for metrics.
   */
  recordQueueWaitMs(ms: number): void {
    assertPositiveOrZeroFinite(ms, 'queueWaitMs');
    this.accumulatedQueueMs += ms;
  }

  /**
   * Convenience helper to time a queue wait using the budget's monotonic clock.
   */
  beginQueueWait(): () => number {
    const start = this.clockMs();
    let ended = false;
    return () => {
      if (ended) return 0;
      ended = true;
      const elapsed = Math.max(0, this.clockMs() - start);
      this.accumulatedQueueMs += elapsed;
      return elapsed;
    };
  }

  wallMs(): number {
    return Math.max(0, this.clockMs() - this.startedAtMs);
  }

  userWaitMs(): number {
    const currentPause =
      this.pausedSinceMs === null ? 0 : Math.max(0, this.clockMs() - this.pausedSinceMs);
    return this.accumulatedUserWaitMs + currentPause;
  }

  activeMs(): number {
    return Math.max(0, this.wallMs() - this.userWaitMs());
  }

  remainingActiveMs(): number {
    return Math.max(0, this.activeLimitMs - this.activeMs());
  }

  hasRemainingActiveMs(minMs = 1): boolean {
    return this.remainingActiveMs() >= minMs;
  }

  hasAttemptCapacity(purpose: AiPurpose, retry = false): boolean {
    if (this.pausedSinceMs !== null) return false;
    if (this.attemptsUsed >= this.maxAttempts) return false;
    if (purpose === 'repair' && !retry && this.repairsUsed >= this.maxRepairs) return false;
    return true;
  }

  /**
   * Consumes one shared provider attempt. A new repair also consumes one repair slot.
   * Must be called immediately before provider dispatch, after ledger reservation succeeds.
   */
  consumeAttempt(purpose: AiPurpose, provider: AiProviderId, retry = false): ConsumeAttemptResult {
    const remainingActiveMs = this.remainingActiveMs();
    if (this.pausedSinceMs !== null) {
      return { ok: false, reason: 'paused', remainingActiveMs };
    }
    if (remainingActiveMs <= 0) {
      return { ok: false, reason: 'timeout', remainingActiveMs: 0 };
    }
    if (this.attemptsUsed >= this.maxAttempts) {
      return { ok: false, reason: 'attempts_exhausted', remainingActiveMs };
    }
    if (purpose === 'repair' && !retry && this.repairsUsed >= this.maxRepairs) {
      return { ok: false, reason: 'repairs_exhausted', remainingActiveMs };
    }

    this.attemptsUsed += 1;
    this.byPurpose[purpose] += 1;
    this.byProvider[provider] += 1;

    let repairNumber: number | null = null;
    if (purpose === 'repair' && !retry) {
      this.repairsUsed += 1;
      repairNumber = this.repairsUsed;
    }

    return {
      ok: true,
      attemptNumber: this.attemptsUsed,
      repairNumber,
      remainingActiveMs,
    };
  }

  snapshot(): RequestBudgetSnapshot {
    const wallMs = this.wallMs();
    const userWaitMs = this.userWaitMs();
    const activeMs = Math.max(0, wallMs - userWaitMs);
    const remainingActiveMs = Math.max(0, this.activeLimitMs - activeMs);
    const queueMs = this.accumulatedQueueMs;
    const executionMs = Math.max(0, activeMs - queueMs);

    return {
      kind: this.kind,
      activeLimitMs: this.activeLimitMs,
      maxAttempts: this.maxAttempts,
      maxRepairs: this.maxRepairs,
      attemptsUsed: this.attemptsUsed,
      remainingAttempts: Math.max(0, this.maxAttempts - this.attemptsUsed),
      repairsUsed: this.repairsUsed,
      remainingRepairs: Math.max(0, this.maxRepairs - this.repairsUsed),
      pausedForUser: this.pausedSinceMs !== null,
      wallMs,
      userWaitMs,
      activeMs,
      remainingActiveMs,
      queueMs,
      executionMs,
      attemptsByPurpose: { ...this.byPurpose },
      attemptsByProvider: { ...this.byProvider },
    };
  }
}
