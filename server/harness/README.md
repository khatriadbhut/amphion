# Harness flow
1. Builder writes require a session, the builder Origin, and edit access for changes.
2. Patient patterns pause before AI; confirmation uses the amended paid-model warning.
3. Create uses Flash low to plan; a decline (including an empty outline) ends without a version.
4. Questions pause the active clock; answers or “Just build it” resume without replanning.
5. Flash low builds the plan; up to three Flash medium custom calls run in parallel.
6. The server owns capabilities, layout, brief and fixed formula examples. New apps use build sample
   rows only through guardSeedRows; edits generate samples for added collections and keep existing rows.
7. Exact reviewed aliases run before strict Zod parsing; every fix is recorded.
8. Schema, references, layout, code rules, generation and compilation must pass.
9. Repairs target the faulty stage, at most twice, only with enough measured time left.
10. A checked revision stays in jobs; GET /api/jobs/:id returns its sealed preview.
11. Bind the preview’s private bridge port to its frameId, as with saved frames.
12. Forward ready/error reports to POST /api/jobs/:id/preview with its revisionId.
13. The frame waits for data, checks examples/boundaries and mounts hidden form groups.
14. Ready saves health=ok atomically; crashes repair; ten seconds without a report fails.
15. Changes run Lite first; a skipped keeper catches up from marked message exchanges.
16. Edits are atomic; pinned geometry, field identities and saved rows are preserved.
17. Brief-only preferences reuse checked code; refusals persist even after failed edits.
18. Active limits: create 30s/10 calls, change 15s/8 calls; cancellation aborts work.
19. Jobs/events survive reload; restarts fail interrupted work; retries create fresh jobs.

The thinking levels live in `settings.ts`. Seed reports contain only collection ids, whether seeds or
the generator were used, and fallback reasons. Reports, cumulative AI stage durations, calls and repairs
are saved in job `meta` (including failures) and version `meta`; no seed row content goes into metadata.

## End-to-end driver

With the seeded databases and `npm run dev` running with a real server-side key:

```sh
npx tsx scripts/e2e-build.ts "A go-live tracker" --edit "Add a notes collection"
npx tsx scripts/e2e-build.ts "Add a date column" --app-id app_existing
```

`--app-id` applies the first request as a change to an existing draft; `--edit` applies a second change
after the first saved version. The driver uses `usr_nora` and needs Playwright Chromium installed locally.
It defaults to `http://localhost:4400`; `BUILDER_URL` or `BUILDER_HOST`/`BUILDER_PORT` override that address.
It reads no key, `.env` or database itself.

The driver polls jobs, accepts plan question guesses with “Just build it”, and opens each pending revision
at `/lab/sealed?job=<id>&revision=<id>` in Chromium. The lab mounts `mountSealedFrame` and forwards its real
private-port ready/error reports with the captured revision id. It never manufactures a successful preview.
Repaired revisions get new pages. Patient warnings are printed and left pending without confirmation.
A keeper clarification has no guess in the contract, so the driver prints it and stops for a person.

Stdout is one JSON line with `state`, `timingsMs` (wall time by progress stage, summed across repairs),
`aiCalls`, `repairs`, `versionId`, `appId`, `seedReport`, `error`, and per-job details in `jobs`. An unfinished
or unsuccessful run exits nonzero. The most recent saved version remains in the summary if a later edit
stops or fails. Failed browser launches preserve the measured job metadata in the output.

Offline coverage runs the driver through the real Express routes, measured fixture provider, SQLite,
pending frame host and client report callbacks, without sockets or provider calls:

```sh
npm run typecheck
npx vitest run --configLoader native --no-cache
```

That fixture mocks the browser mount; it does not verify Chromium execution or live Gemini latency/quality.
