# Brief: integrate the harness loop with main (Codex)
The harness loop (server/harness/*, your earlier work) was merged into main, which had moved on. Make it fit, then
add an end-to-end driver. Source of truth: docs/DECISIONS.md (read the newest "Step 4b" entries first).

1. **Fit main's contracts** (Claude's files; don't change them): query columns are now `QueryColumn` objects
   (`shared/query.ts`), not strings — fix `server/harness/assemble.ts` and anything else. Build answers now REQUIRE
   a title on every piece and carry `sample: [{ collection, rows: string[] }]` (each row a JSON object string). A plan
   may have an empty outline only when `decline` is set.
2. **Seed rows (owner's amendment of item 6):** sample rows for a new app come from the build's `sample` through
   `guardSeedRows(spec, appId, seeds)` in `server/apps/sample-data.ts` (parse each row string; a row that isn't valid
   JSON is dropped). Store the guard's report in the version/job `meta` (no row content). Edits that add a collection
   keep using the generator.
3. **Plan thinking = low** (measured: medium took 15–27 s). Keep it a single named setting next to the others.
4. Update tests (fixtures need titles, `sample`, typed columns). Commit `.env.example`'s RPM lines.
5. **E2E driver** `scripts/e2e-build.ts "<request>" [--edit "<change>"] [--app-id id]`: logs in as usr_nora like
   `scripts`/tests do, POSTs `/api/build` (or `/api/apps/:id/change`), follows the job (SSE or polling), answers any
   questions with their guesses ("Just build it"), confirms nothing on a patient warning (prints it and stops), and
   opens each pending preview in a Playwright Chromium page exactly as the real builder client would, so the sealed
   frame reports ready/errors. Prints one JSON line: state, timings per stage, AI calls, repairs, version id, app id,
   seed report, error text. Reuse the lab page or the client code that already mounts sealed frames; if the client has
   no way to mount a pending preview, add the smallest route/page for it. It must work against `npm run dev` with a
   real key; you can't run that (no key here), so cover the driver's logic with the offline fixture where possible
   and say exactly what you could not run.
Done = both tsc checks clean, vitest green (`--configLoader native --no-cache`; sandbox EPERM failures named), final
message lists files and anything unresolved. Do not commit. No network. Don't read .env.
