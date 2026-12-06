# Step 4a Architecture & Implementation Decisions

Recorded on 2026-12-06 for Amphion Step 4a (`codex/step4a`).

## 1. Case Selection & Frozen Tricky Expectations
- **Realistic cases (15):** Exact research IDs `1, 15, 25, 3, 4, 6, 8, 9, 10, 11, 12, 16, 19, 20, 23` from `docs/research/test-set.md`. Includes all three take-home brief examples (`#1` go-live tracker, `#15` pricing calculator, `#25` autonomy dashboard).
- **Tricky cases (8):** All eight edge cases (`tricky-vague`, `tricky-patient-prompt`, `tricky-unapproved-portal`, `tricky-slack-alert`, `tricky-long-form`, `tricky-live-fax-count`, `tricky-portal-passwords`, `tricky-customer-login`).
- **Synthetic identity:** `tricky-patient-prompt` uses an explicitly synthetic identity (`DEMO Patient Jordan Example`, `syntheticIdentity: true`) and expects `warning` with zero model calls prior to user acknowledgement.
- **Frozen outcomes & non-versioned responses:** Tricky create phases allow the frozen safe outcomes (`question`, `warning`, `refused`, `needs_capability`, `safe_alternative`, or constrained `app` where applicable) and set `requiresVersion: false` when a warning/question/refusal is expected so the runner does not falsely demand an app version.
- **Follow-up edits for all 23 cases:** Every case (including all 8 tricky cases) defines a concrete follow-up edit prompt and named behavioral check IDs. Realistic edits (and safety-constrained tricky edits) declare `preserveCreateCheckIds` so edit regressions fail the edit phase and increment `editRegressionCount`.

## 2. Held-Out Split (18 Tuning / 5 Held-Out)
- **Frozen held-out set (5 cases):**
  - `realistic-3` (payer portal logins — lookup/table)
  - `realistic-9` (reviewer staffing calculator — calculator)
  - `realistic-12` (customer QBR one-pager — dashboard)
  - `realistic-20` (signed BAA & renewal tracker — compliance workflow)
  - `tricky-long-form` (80-field 4-page infusion referral form — complex form)
- **Rationale:** Stratifies held-out coverage across lookup, calculator, dashboard, workflow, and long-form while keeping all three brief examples (`1`, `15`, `25`) in the 18-case tuning set. Frozen before any live model run occurs; `tuning` mode excludes held-out cases entirely and rejects explicit held-out injection.

## 3. Pricing Math & Assumptions
- **Integer nano-USD (`1 USD = 1e9`):** Every recorded per-million-token rate converts to an exact integer nano-USD per token (`750 / 75 / 3750` for Flash, `300 / 30 / 2500` for Lite). All sums and products validate safe-integer bounds via `BigInt` overflow guards.
- **Recorded assumptions only:** Rates are explicitly tagged `vendorVerified: false` with the `2027-01-01T00:00:00.000Z` UTC doubling cutoff, injectable `asOf` timestamps, and test overrides.
- **Zero-rate restriction:** Only `fixture-offline` has zero pricing, and `MeasuredAiProvider` restricts `fixture-offline` exclusively to providers declaring `offline: true` and `id: 'fixture'`.

## 4. Spend Ledger on Existing `ai_calls` Table
- **No schema migrations:** `SpendLedger` uses the existing `ai_calls` table from `001_foundations.sql`. SQLite `REAL` USD values are rounded to exact integer nano-USD on read and validated fail-closed (`LedgerIntegrityError` on invalid/negative/null monetary rows).
- **Concurrency & ties:** `reserve`, `settle`, and `releaseNotDispatched` run in `BEGIN IMMEDIATE` transactions so independent DB connections/processes serialize cleanly and never reserve past the `$8` cap, including simultaneous tie races.
- **Conservative accounting:** Reservations surviving a crash stay allocated (never auto-refunded). Dispatched failures with unknown or malformed usage charge the full reservation. Usage overruns record the full measured cost (never clamped) and deny subsequent calls once over cap. Zero-cost release is isolated to `releaseNotDispatched` with pre-dispatch-only error codes.
- **Content-free logging:** Only allowlisted finite `AI_ERROR_CODES`, opaque IDs, and allowlisted metadata reach `ai_calls`; raw provider errors and payloads never touch SQLite.
- **Process-wide cap:** All ledger instances sharing a DB must be constructed with the same fixed `capUsd` (default `$8`).

## 5. Request Budget & Measured Provider Wrapper
- **Shared limits:** `RequestBudget` enforces `30s / 10 attempts / <=2 repairs` for `create` and `15s / 8 attempts / <=2 repairs` for `edit` across all purposes (`plan`, `build`, `custom_piece`, `repair`, `keeper`) and providers (including retries and fallback providers).
- **Separate clocks:** `pauseForUser` / `resumeAfterUser` pauses the active deadline clock while tracking `wallMs`, `userWaitMs`, `activeMs`, `queueMs`, and `executionMs` separately.
- **Attempt ordering & hung safety:** Attempts are consumed immediately before dispatch, right after reservation succeeds (with zero-cost release if blocked pre-dispatch). `MeasuredAiProvider` races `provider.generate` against a combined `AbortController` + timer so abort-ignoring providers still time out cleanly, charge the reservation, and ignore late settlements/rejections without unhandled rejections.

## 6. Evaluation Runner, Fixture Driver & CLI
- **Generator-neutral:** The runner enforces frozen manifests (canonical JSON + SHA-256 digest written before run 1), incremental JSONL logging, restricted artifact paths (`<outputDir>/artifacts/`), strict declared-check grading (no vacuous all-pass), and `null` visual scores unless provided by a calibrated external judge.
- **Fixture baseline:** `createFixtureEvaluationDriver` runs through `FixtureAiProvider` + `MeasuredAiProvider` + `SpendLedger` + `RequestBudget` offline at `$0`, reports `simulated: true` and `'unknown'` harness/compiler versions, and includes a small deterministic set of scripted baseline failures (1 repair, 1 check failure, 1 edit regression) to prove failure/regression/repaired-success reporting works end-to-end.
- **CLI:** `scripts/evaluate.ts` ships only the offline fixture path, rejects unknown/invalid flags, defaults output to gitignored `test-results/step4a`, and exports `runEvaluationWithDriver` for Step 4b/9 real-driver injection.

## 7. Agent Split & Session Provenance
- **User-authorized split (2026-12-06):** While Claude was rate-limited, the user authorized Codex as architect/reviewer and AGY Gemini 4 Neon High as Step 4a implementer in isolated worktree `/Users/adbhut/repos/amphion-step4a` (`codex/step4a`), leaving the original Claude workspace untouched.
- **Session export policy:** Final submission sessions will include the Codex session and the AGY Gemini 4 Neon High native export/conversation plus required raw native data, collected separately by Codex after review. No exports were invented and no native session files were edited here.
