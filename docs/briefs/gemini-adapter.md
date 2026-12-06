# Brief: Gemini provider adapter (Amphion, step 4b part 1) — written by Claude, the architect

Build ONLY what this brief says. Read first: `server/ai/types.ts` (the `AiProvider` interface, `ProviderCallError`, `AI_ERROR_CODES`), `server/ai/measured-provider.ts` (how results and errors are settled), `docs/STEP4A.md` (the hard-bound contract), and the installed SDK's type definitions in `node_modules/@google/genai` (version 3.7.0) — take exact field names from those .d.ts files, never from memory.

## Deliverable
`server/ai/gemini.ts` exporting `class GeminiProvider implements AiProvider` (`id: 'gemini'`, `offline: false`), plus `tests/ai-gemini.test.ts` using a mocked SDK client (inject the client through the constructor; no network in tests). No other files change except `server/ai/index.ts` (export it).

## The payload (decided by Claude; from locked decisions H "prompt hygiene" and C "prompt caching")
```ts
export interface GeminiPayload {
  system: string;                       // fixed platform rules → systemInstruction
  stablePrefix?: string;                // kit manual + examples → FIRST user part, byte-identical between calls (implicit caching)
  request: string;                      // the person's words → second part, sent as JSON: {"source":"person","request":"…"}
  untrusted?: Record<string, unknown>;  // app/site/saved-data content, Lite's brief, code comments, error text → third part as JSON with "untrusted": true
  responseSchema?: Record<string, unknown>; // JSON schema; enforce JSON output with it (use the SDK's JSON-schema response field)
}
```
Validate the payload (zod is available); a bad payload → throw `ProviderCallError('invalid_request', …, { usage: zero })` BEFORE any network call.

## Request mapping
- model: `request.model` (`gemini-3.8-flash` or `gemini-3.5-flash-lite`).
- `maxOutputTokens` = `request.maxOutputTokens`. It is a HARD COMBINED bound for output + thinking. Read the SDK docs/types: if Gemini's maxOutputTokens already includes thinking tokens, pass it straight; if not, also cap the thinking budget so the sum cannot exceed it. Document which in a comment.
- thinking: map `minimal | low | medium` to the SDK's thinking config for Gemini 3.x (prefer a thinking LEVEL if the SDK supports it; else a token budget: minimal=0 or the model minimum, low≈1024, medium≈4096 — never more than maxOutputTokens/2).
- temperature 0.4 unless a field says otherwise; no tools; no Google Search.
- Pass the `AbortSignal` to the SDK call (abort on timeout/cancel).

## Response mapping
- Parse the JSON text; if it isn't valid JSON → `ProviderCallError('malformed_response', …)` WITH the measured usage (tokens were spent).
- usage: `inputTokens` = prompt tokens (INCLUDING cached), `cachedInputTokens` = cached tokens (0 if absent), `outputTokens` = candidates tokens + thoughts tokens (thinking counted ONCE). Missing usage metadata → `ProviderCallError('invalid_usage')` (the wrapper then charges the full reservation).
- Safety block / empty candidate → `ProviderCallError('malformed_response')` with usage.

## Error mapping (Claude's rule: a refusal before generation costs $0)
- HTTP 400 / invalid argument → `invalid_request`, usage ZERO.
- 401 / 403 / missing or bad key → `provider_unavailable`, usage ZERO.
- 429 / resource exhausted → `rate_limited`, usage ZERO.
- 5xx returned before any tokens → `provider_unavailable`, usage ZERO.
- Abort / timeout / network drop mid-call / anything unknown → `aborted` or `provider_error` WITHOUT usage (the wrapper charges the full reservation — outcome unknown).
- NEVER put the API key, prompts or raw provider messages into error codes; messages are in-memory only.

## Live smoke script (Claude runs it; you don't)
`scripts/gemini-smoke.ts`: reads `GEMINI_API_KEY` from `.env`, sends ONE tiny request (`maxOutputTokens: 64`, thinking minimal) through `MeasuredAiProvider` + `SpendLedger` (cap $8) on a temp SQLite DB, prints model, usage and cost. Refuses to run without `--yes`.

## Tests (mocked client), at least
payload validation; system/stablePrefix/request/untrusted ordering and JSON labelling (assert the exact parts sent); stablePrefix byte-identical across two calls; thinking mapping per level; maxOutputTokens bound; usage mapping incl. thoughts and cached; each error class → code + zero/absent usage as above; abort propagates; malformed JSON keeps usage.

## Rules for you
- Work ONLY in `/Users/adbhut/repos/amphion-gemini`. `node_modules` is a symlink — don't modify it, don't install packages. There is NO `.env` and NO key here: never call the network.
- TypeScript strict; readable code with comments explaining each mapping (it is extended live in an interview).
- Run `node_modules/.bin/vitest run tests/ai-gemini.test.ts` and `node_modules/.bin/tsc --noEmit -p tsconfig.json` until green. Do not commit.
- Final message: files, test count, and exactly which SDK fields you used for schema, thinking, max tokens and usage (with the .d.ts names).
