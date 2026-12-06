# Amphion build plan (agreed 2026-12-06, revised after Astra review 32)

Approach: a thin end-to-end slice first, then deepen. One commit per working step. ◆ = the owner checks before work builds on it. Attack tests and regression tests rerun at every step from step 2 on.

| # | Step | Delivers | Done when |
|---|---|---|---|
| 1 | **Skeleton + foundations** | TypeScript project; one server, two listeners (builder `localhost`, apps `127.0.0.1`); SQLite + numbered migrations; stable app IDs, immutable versions, parent links, published pointer, app-data schema version; stand-in login (fake people, groups, admin); sample company DB (11 tables, normal/stress, DEMO names + canaries); session snapshot script with key scan | fresh install works; migrations replay cleanly; the generator is deterministic (same seed → same DB) |
| 2 | **Safe display + full bridge contract** | sealed iframe (sandbox flags), CSP/sandbox headers, cookie scope, the bridge contract for ALL building blocks (identity and permissions from the server, never from the app), allowed destinations, isolation between apps; a hand-written app displayed | attack suite passes: builder cookies, builder page, builder API, sibling apps, navigation, storage, forged and replayed messages ◆ Astra security review |
| 3 | **Kit + layout + generator + minimal versions** | app format (Zod), kit pieces in Harmony's brand, layout engine (reading order + sizes → 12-col square grid, sections, tabs, steps, sticky), generator → React → esbuild, hard-rule checks, import allow-list for custom pieces, crash check incl. hidden tabs/steps; minimal version lifecycle (create, edit, list, restore, publish) via API; recovery if generation, compile or publish crashes midway | deterministic compile; invalid formats rejected; hidden states render; restore survives a restart ◆ the owner approves the kit's look |
| 4a | **Measurement first** | test-set runner (18 tuning + 5 held-out), offline fixture model, scoring baseline, spend ledger with per-call worst-case reservation and the $8 cap | cap behaviour verified with simulated usage and failures BEFORE any paid call |
| 4b | **Harness** | rules prompt, kit manual, 3 examples, Gemini add-on; plan call + start questions; build with enforced JSON; custom pieces; repairs within 30 s / 15 s; structured edits + find/replace; alias auto-fixes; logic checks with plan-written examples; Lite context keeper; prompt hygiene; call caps + staged continue; retries/fallback; AI-call logging; cancellation and timeout recovery | repair loops bounded; logs reproducible; tuned on measured failures ◆ first real apps shown to the owner → Astra review |
| 5 | **Builder interface** | the Smoked-glass prototype in React: bar morph, step-by-step progress, conversation peek and history, dock, versions ring (restore, publish, crash), apps list | one complete generate → refine → restore flow in the real UI ◆ the owner reviews |
| 6 | **Versions + app data depth** | draft → publish, per-app saved data, data migrations (keep/migrate/discard), revision conflicts, manual code edits with review, "fix a number myself" without AI | conflicting edits, failed migrations and rollback tested |
| 7 | **Data access + permissions** | building blocks list/save/remove/query/fetch/send/me/files, live read-only queries, approved write actions, connections + approvals, embeds, proxy, kill switch, roles/sharing, patient-detail labels, prospect links, "AI may see app data" switch, audit log | denied actions, revoked access, malicious fetched content and audited writes tested |
| 8 | **Grid editing** | dot grid, fine placement, "Fit here", draw-an-area gesture, keyboard moves, sections, alignment, Tidy up, undo | keyboard operation, undo, persistence across reloads |
| 9 | **Consolidated testing** | full regression, canary leak scan, the full test set (incl. held-out), UI scoring ◆ calibrated with the owner | results recorded with evidence |
| 10 | **Hand-in** | README, sessions export (key scan), clean-machine rehearsal (fresh clone → runs, offline path), live-extension rehearsal ◆ the owner approves the push; add sidjin01 ◆ the owner sends the email | |

**Each ◆ checkpoint has stated pass criteria and keeps its evidence** (screenshots, test output).

**Budget:** paid Gemini key, $10 credit; hard cap $8 ($2 for the live round); offline model for all automated tests; dev real calls ~$1–2; full test set ~$5–6.

**Agents:** Claude Code writes all code; Astra reviews each step before commit; Codex tests from its own worktree and reports failures (it never edits the repo).
