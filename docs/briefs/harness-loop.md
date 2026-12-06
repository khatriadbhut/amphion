# Brief: the harness loop (step 4b plumbing), for Codex Sol

You are building the server-side loop that turns a person's words into a saved app version, and a later
message into a new version. **Claude owns the prompts and the contracts; you own the plumbing.**
Source of truth for every rule: `docs/DECISIONS.md` (sections "Harness", "Harness pieces", "Harness answers",
items 5–16, A–I, and "Step 4b"). If this brief and the decisions disagree: where this brief deliberately updates a decision (it will be
logged in DECISIONS.md), follow the brief; otherwise follow the decisions. Either way, list every disagreement in
your final message. Stop only if you cannot tell which is meant.

## Do not touch
- `server/harness/prompts.ts`, `server/harness/text/*`, `server/harness/contract.ts` (Claude's). Call them as they are.
  If you need a change there, describe it in your final message.
- `server/ai/*` except to read. The kit/runtime, layout engine, generator, checks and compile are done; call them.
- No real AI calls: this worktree has no key. Every test uses the offline fixture provider (`server/ai/fixture.ts`).

## What exists (read these first)
- `server/ai/measured-provider.ts` (`MeasuredAiProvider.execute(request, { budget, signal })`, the ledger, the $8 cap),
  `server/ai/budget.ts` (`RequestBudget`: 30 s / 10 calls / 2 repairs for create, 15 s / 8 for edit; the clock pauses),
  `server/ai/fixture.ts` (scripted offline provider), `server/ai/gemini.ts` (`diagnostic` on a rejected request).
- `server/harness/contract.ts`: `PlanSchema`, `BuildSchema`, `CustomPieceSchema`, `EditSchema`, `KeeperSchema`,
  `geminiSchema(zod)` → pass as `payload.responseSchema`. Always run the STRICT Zod parse on the answer.
- `server/harness/prompts.ts`: `planPrompt`, `buildPrompt`, `customPiecePrompt`, `repairPrompt`, `editPrompt`,
  `keeperPrompt`, each returning `{ system, stablePrefix, request, untrusted }` = the Gemini payload (add `responseSchema`).
- `shared/app-spec.ts` (`AppSpecSchema`, `crossCheck`), `server/apps/generator.ts` (`parseSpec`, `generateSource`),
  `server/apps/checks.ts` (`checkSpecCode`), `server/apps/compile.ts` (`compileApp`), `server/apps/sample-data.ts`,
  `server/apps/store.ts` (`createApp`, `addVersion`), `shared/layout/*` (`insertAtTop`, `placeRelative`, `move`, …).
- `server/company/queries.ts` (`QUERIES`: the only query names that exist).

## Build these (new files under `server/harness/`, routes in `server/app.ts`)

### 1. Assemble + check (pure, no AI) — `assemble.ts`
- `fromBuild(build, plan, customCode)` → `AppSpec`:
  - **capabilities derived, never from the model:** `collections` = the app's own collection ids; `queries` = query names
    referenced by piece sources, each must exist in `QUERIES` (unknown name = a problem, never auto-fixed);
    `actions`, `connections` = `[]`, `files` = false.
  - **logic examples copied from the plan** (`plan.formulas[].examples`, JSON strings parsed; a parse failure = a plan
    problem) onto the logic with the same id; fixed during repair.
  - **brief from the plan, by the server:** `purpose` = [plan.brief.purpose], `askedFor` from the request's
    explicit asks (start with the plan's `understood` line), `saidNoTo` = [].
  - **the build must follow the plan:** same piece ids, kinds and order as `plan.outline`; extra or missing pieces = problems.
- `aliases.ts` (locked item 8): exact-entry fixes ONLY, applied to the raw JSON before the strict parse, each logged
  `{ where, before, after, rule }`: setting-name case/spelling from a small reviewed list (e.g. `colums`→`columns`),
  enum case (`"Large"`→`"large"`, `"R"`→`"r"` for queue action keys), icon aliases for the same symbol. No fuzzy
  matching. Never rename building blocks or query names. Start with ≤10 entries; add only when tests show a slip.
- `checkAll(spec)` → problems: strict parse + `crossCheck` + `checkSpecCode` + generate + compile. Problem strings must be
  specific and actionable (piece id, field, what to do) because they go straight into the repair prompt.

### 2. Create — `create.ts`
States, each reported as a progress event with the REAL stage text (decision A): `planning` "Planning the screen…",
`waiting_for_answers`, `building` "Building <first piece title>…", `writing_custom` "Writing <purpose>…",
`checking` "Checking it opens…", `done`, `failed`, `cancelled`.
1. **Patient-detail warning (before any AI call):** a heuristic detector over the request (a name-like pair plus a
   DOB / member ID / diagnosis-like token, e.g. "DEMO Ana Ruiz, DOB 03/04/1961, COPD"). If it fires and the person did
   not confirm, return `needs_confirmation` with the locked wording ("This looks like it contains patient names; the
   AI shouldn't see them. Remove them, or use made-up names?"). Nothing is sent. Make the detector a pure function with tests.
2. **Plan** (Flash `gemini-3.8-flash`, thinking `medium`, purpose `plan`). If `decline` is set → finish with the decline
   shown. If `questions` is non-empty → `waiting_for_answers` with the questions (+ "Just build it", which takes every
   `guess`), **budget clock paused** until answers arrive (`POST …/answers`), then continue with the answers — no second plan call.
3. **Build** (Flash, thinking `low`, purpose `build`).
4. **Custom pieces** (Flash, `medium`, purpose `custom_piece`), one call each, run in parallel, ≤3.
5. **Assemble + check.** On problems: **repair** = `repairPrompt` for the stage that produced the fault (build or the
   one custom piece), same model and thinking, purpose `repair`, **at most 2 repairs per request**, and **only if the
   repair can finish in the time left** (use the budget's remaining time vs. the last call's measured duration).
6. **Hold, don't save:** a build that passes server checks is stored as the job's *pending revision* (spec + source + bundle +
   sample rows) — NOT a version yet. The person's preview opens it in the sealed frame; the frame reports
   `ready` or a caught error (crash or failed logic example) via `POST /api/jobs/:id/preview`. `ready` → save the
   version (`createApp` / `addVersion`, health `ok`, kind `generate`, `meta` = timings, calls, repairs, alias fixes).
   An error → repair (if budget and time allow; the error text goes in as a problem) → new pending revision → preview again.
   Never save unchecked work. Preview timeout (10 s with no report) = failure.
7. **Failure** → state `failed` with the locked message: new app "Couldn't build this. Your request is kept. [Try again]
   [Adjust]". "Try again" = a clean fresh run, only when the person chooses it.
8. **Deadline:** at 30 s total (clock paused while waiting for answers), abort the in-flight call (AbortSignal) and fail.
   Timeouts never count as success.

### 3. Change — `change.ts`
1. **Context keeper** (Flash-Lite `gemini-3.5-flash-lite`, thinking `minimal`, purpose `keeper`) runs first. **If it fails**
   (timeout, limit, bad answer): no retry; use the safe default (brief + last 2 exchanges + data shape + request), mark the
   message `keeper_skipped`, and run the keeper over it together with the next message.
   - `ask` set (3rd similar attempt) → reply with the question, no Flash call. If dismissed, do nothing and wait.
   - `type: preference` with brief changes only → a brief-only version (no Flash call).
2. **Edit** (Flash, `low`, purpose `build`) with `editPrompt` (whole app incl. brief, data shape = fields/types/allowed
   values/counts never values, the exchanges the keeper chose, the keeper's note, request last).
3. **Apply atomically** to a copy: ops (the layout engine places added/moved pieces; hand-placed pieces never move;
   `set_collection` never changes an existing field's id or type — that is a data migration, out of scope: report it),
   then code edits: **exact match** of `find` inside the named logic body / custom piece only, exactly once; whitespace
   tolerance only inside that piece; zero or multiple matches = a problem. Overlapping or contradictory ops = a problem.
   Refuse removing a piece/logic/collection something else uses (say what uses it).
4. Brief: apply the keeper's changes (server-side), plus the edit's asks when the change succeeds. Preferences and
   rejections are always saved; failed attempts stay in the exchanges labelled failed.
5. Then the same checks → repair (≤2, 15 s) → pending revision → preview → version (kind `edit`, parent = draft,
   `based_on` when the draft was a restored older version). **Stale save** (draft moved since the job started) → reject,
   ask to retry. Failure message: "We couldn't apply this change. Your previous version is unchanged. [Try again] [Adjust request]".

### 4. Jobs, routes, events
- Migration `003_jobs.sql`: `jobs` (id, app_id nullable, kind create|change, state, request text, answers, pending
  revision JSON, error, budget snapshot, created/updated, created_by) and `job_events` (job_id, seq, stage, text, at).
  No AI content in events beyond the stage text. Messages go in the existing `messages` table.
- Routes (Origin-guarded like the other builder writes, session required):
  `POST /api/build {request, confirmPatientDetails?}` → `{jobId}`; `POST /api/apps/:id/change {message}` → `{jobId}`;
  `GET /api/jobs/:id` (state, events, questions, pending preview info); `GET /api/jobs/:id/events` (SSE);
  `POST /api/jobs/:id/answers`; `POST /api/jobs/:id/cancel`; `POST /api/jobs/:id/preview {ok, error?, pieceId?}`;
  `POST /api/jobs/:id/retry`.
- One job per app at a time (send disabled while busy). A project-wide limiter queues calls under the per-minute model
  limits and backs off on `rate_limited` (decision E: retry once or twice within the time budget, then
  "The AI is busy. Try again in a minute", keeping the request). `credits_exhausted` and `cap_reached` fail at once.
- Provider: constructed once in `server/app.ts` from `.env` (`GEMINI_API_KEY`); with no key, the routes answer
  "AI isn't set up" — never fall back to the fixture in the running app.

## Tests (offline fixture only)
Cover at least: questions pause the clock and "Just build it" uses the guesses; a decline finishes without building;
the plan↔build mismatch is a problem; capabilities can't be granted by the model (a build naming an unknown query
fails; actions stay empty); logic examples come from the plan; repairs stop at 2 and never start without time left;
deadline aborts in-flight work; a preview crash triggers repair and nothing is saved until `ready`; keeper failure →
safe default + catch-up; 3rd-attempt question; brief-only version on a preference; exact-match edits (0 and 2 matches
fail; whitespace tolerance only inside the piece); hand-placed pieces never move on an edit; stale save rejected;
the patient-detail detector (fires on name+DOB+clinical, not on "DEMO" alone or on company names); rate-limit backoff;
no event or ledger row contains prompt or answer text.

## Done means
`npx tsc --noEmit -p tsconfig.json` clean, `npx vitest run` green, a short `server/harness/README.md` (the flow in 20
lines), and a final message listing: files, every place you resolved an ambiguity (and how), anything you think the
contracts or prompts need. No commits — Claude reviews and commits.
