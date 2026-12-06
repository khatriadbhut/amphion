# Step 4a: Measurement, Spend Ledger & Evaluation Harness

Step 4a establishes Amphion's offline measurement foundation **before** any live paid model calls are wired in Step 4b:

- **Integer nano-USD pricing** (`server/ai/pricing.ts`)
- **SQLite spend ledger on the existing `ai_calls` table** (`server/ai/ledger.ts`)
- **Per-request execution budget & accountable provider wrapper** (`server/ai/budget.ts`, `server/ai/measured-provider.ts`)
- **Deterministic offline scripted provider** (`server/ai/fixture.ts`)
- **Generator-neutral evaluation runner, frozen 23-case suite, and reporting** (`server/evaluation/*`, `scripts/evaluate.ts`)

No live Gemini or Anthropic API adapter is included in Step 4a. All automated tests and CLI baselines run offline at **$0**.

---

## 1. Typed Integration Example

```ts
import { openBuilderDb } from '../server/db/index.js';
import {
  FixtureAiProvider,
  FIXTURE_MODEL,
  MeasuredAiProvider,
  RequestBudget,
  SpendLedger,
} from '../server/ai/index.js';

const db = openBuilderDb(); // Existing SQLite DB with 001_foundations.sql
const ledger = new SpendLedger(db, 8); // Process-wide hard cap: $8 USD

const provider = new FixtureAiProvider({
  steps: [
    {
      kind: 'ok',
      content: { plan: 'example' },
      usage: { inputTokens: 800, cachedInputTokens: 300, outputTokens: 250 },
    },
  ],
});

const measured = new MeasuredAiProvider({
  provider,
  ledger,
  requireOfflineProvider: true, // Remove only when wiring a live adapter in Step 4b
});

const budget = new RequestBudget({ kind: 'create' }); // 30s active, 10 attempts, <= 2 repairs

const result = await measured.execute(
  {
    requestId: 'req_01',
    appId: 'app_01',
    purpose: 'plan',
    model: FIXTURE_MODEL,
    maxInputTokens: 2000,
    maxOutputTokens: 1000, // Hard combined output + thinking bound
    thinking: 'medium',
    payload: { /* held strictly in memory; never written to ai_calls */ },
  },
  { budget },
);

// Settings / diagnostics view:
const spend = ledger.snapshot();
// spend.spentUsd, spend.reservedUsd, spend.remainingUsd, spend.attempts, spend.overCap
```

---

## 2. Hard Bound Enforcement Contract (Required for Step 4b Live Adapters)

`MeasuredAiProvider` reserves worst-case cost from `{ maxInputTokens, maxOutputTokens }` assuming **zero cached input tokens**:

- **`maxOutputTokens` is a hard combined output + thinking token bound.** Any live provider adapter built in Step 4b MUST enforce this bound on the upstream API request (including thinking budget) and return `usage.outputTokens` containing thinking tokens **once only** (never double-counted).
- **`usage.cachedInputTokens` is a subset of `usage.inputTokens`** (`0 <= cachedInputTokens <= inputTokens`). Uncached tokens are billed as `inputTokens - cachedInputTokens`.
- If a provider returns usage exceeding `maxInputTokens`, `maxOutputTokens`, or `reservedNano`:
  - `MeasuredAiProvider` settles the row as `'failed'` with `errorCode = 'usage_overrun'`.
  - `SpendLedger` records the **full measured cost** (never clamped down to the reservation), flags `overrun: true`, and blocks subsequent reservations if committed spend exceeds the cap.

---

## 3. Error, Usage & Privacy Semantics

- **Content-free operational logging:** `ai_calls` stores opaque IDs, allowlisted metadata (`purpose`, `provider`, `model`, `status`), numeric costs/tokens/timings, and finite `AI_ERROR_CODES` only. Prompts, generated code, patient details, API keys, and raw provider exception strings are NEVER persisted.
- **Dispatched failures with unknown usage:** Timeouts, mid-flight aborts, provider exceptions without valid usage, and malformed usage objects (`NaN`, negative, `cached > input`, unsafe integers) all charge the **full reserved worst-case cost** and settle as `'failed'`.
- **Pre-dispatch cancellation:** Only reservations provably never dispatched (e.g., `signal.aborted` or budget exhaustion before invoking `provider.generate`) may be released at `$0` via `ledger.releaseNotDispatched(id, errorCode)`.
- **Hung / late providers:** `MeasuredAiProvider` races `provider.generate` against the remaining active deadline using a combined `AbortController`. A late resolution or rejection after timeout/abort is ignored (no refund, no status flip, no unhandled promise rejection).
- **Idempotence & conflicts:** Exact duplicate `settle()` calls return `{ idempotent: true }`. Conflicting settlements fail with `LedgerConflictError`.
- **Corrupted rows fail closed:** Any invalid/negative/non-finite monetary column in `ai_calls` throws `LedgerIntegrityError` and blocks new reservations.
- **Process-wide cap:** Configure one consistent `capUsd` across all `SpendLedger` instances sharing a SQLite file (default `$8`, leaving `$2` of the `$10` paid credit for the live round).

---

## 4. Pending Reservation Recovery

Reservations are inserted in a `BEGIN IMMEDIATE` transaction before dispatch. If the server crashes mid-call:

- The `'reserved'` row remains in SQLite after restart and continues to count against the `$8` cap.
- Reservations are **never auto-refunded** on startup (an in-flight provider call may have succeeded and billed).
- Operators/diagnostics can inspect stuck reservations via `ledger.listPendingReservations()` and settle them explicitly once external billing state is confirmed.

---

## 5. Pricing Assumptions

Rates in `server/ai/pricing.ts` are **recorded transcript assumptions from 2026-12-06**, NOT freshly verified vendor prices (`PRICING_ASSUMPTION_METADATA.vendorVerified === false`):

| Model | Pre-2027 Input (/1M) | Pre-2027 Cached Input (/1M) | Pre-2027 Output incl. Thinking (/1M) | From `2027-01-01T00:00:00.000Z` |
|---|---|---|---|---|
| `gemini-3.8-flash` | `$0.75` (`750` nano/tok) | `$0.075` (`75` nano/tok) | `$3.75` (`3750` nano/tok) | Doubles (`2x`) |
| `gemini-3.5-flash-lite` | `$0.30` (`300` nano/tok) | `$0.03` (`30` nano/tok) | `$2.50` (`2500` nano/tok) | Doubles (`2x`) |
| `fixture-offline` | `$0` | `$0` | `$0` | Always `$0` (offline fixture provider only) |

All internal pricing and cap arithmetic uses exact safe integers in **nano-USD** (`1 USD = 1e9 nano-USD`).

---

## 6. Commands

Run Step 4a focused unit tests:
```bash
node_modules/.bin/vitest run tests/ai-*.test.ts tests/evaluation.test.ts
```

Run strict TypeScript check:
```bash
node_modules/.bin/tsc --noEmit -p tsconfig.json
```

Run offline simulated evaluation baselines (`$0`):
```bash
# Default tuning mode (18 tuning cases; held-out excluded)
node --import tsx scripts/evaluate.ts --mode=tuning --output=test-results/step4a

# Explicit final mode (all 23 cases; tuning and 5 held-out reported separately)
node --import tsx scripts/evaluate.ts --mode=final --fixture --output=test-results/step4a-final
```

---

## 7. Interpreting Evaluation Reports

Each run writes three artifacts into `--output=<dir>`:
1. `manifest.json` — Frozen before run 1 with cases, required check IDs, expected tricky outcomes, deterministic seeds, versions, and canonical SHA-256 digest.
2. `runs.jsonl` — Incremental line-per-phase log (`create` and `edit`) appended immediately so mid-run failures never discard earlier results.
3. `summary.json` — Aggregated metrics split by `tuning` vs `heldOut`, profile (`low-everywhere` vs `split`), phase (`create` vs `edit`), and category (`realistic` vs `tricky`).

Key metrics:
- **Headline:** `zeroRepairSuccessRate` and working active latency (`medianWorkingActiveMs`, `worstWorkingActiveMs`).
- **Separate:** `repairedSuccessRate` (never folded into first-try headline), `bothRunsPassRate` (paired by case/profile/phase), `editRegressionCount`, `timeoutCount`, `crashCount`.
- **Denominators:** Always include failures, timeouts, crashes, and edits skipped after a failed create.
- **Visual scores:** `null` unless produced by an actual calibrated external visual judge (`simulated` drivers always yield `null`).
- **Simulated disclaimer:** Fixture runs carry `simulated: true` and an explicit notice that results prove plumbing only, NOT real model performance.

---

## 8. Integration Still Needed (Step 4b & Step 9)

- **Step 4b:** Live Gemini (`gemini-3.8-flash`, `gemini-3.5-flash-lite`) and optional Claude fallback `AiProvider` adapters enforcing `maxOutputTokens` and mapping upstream errors to finite `AI_ERROR_CODES`.
- **Step 4b / Step 9:** Real `EvaluationDriver` passed to `runEvaluationWithDriver(...)` in `scripts/evaluate.ts` that invokes Amphion's generation harness, compiles bundles, renders apps in the sealed frame via Playwright, executes behavioral/security assertions for every `requiredCheckId`, and records real harness/compiler versions.
- **Step 9:** Calibrated external visual judge (Claude scoring screenshots against the owner-calibrated rubric) populating `visualScore` with `calibrated: true`.
