<div align="center">

# Amphion

**Small internal tools for Harmony staff, described in plain English.**

Describe a tool, try it in an isolated preview, refine it by chat or by hand on a real dot grid, and publish when it is ready.

Named after Amphion, who built the walls of Thebes by playing music: the stones moved into place on their own.

[Demo](#demo) · [The builder](#the-builder) · [Example apps](#example-apps) · [Quick start](#quick-start) · [How it works](#how-it-works) · [Security](#security) · [Decisions](docs/DECISIONS.md)

</div>

<br>

<p align="center">
  <img src="docs/images/builder-annotated.png" alt="The Amphion builder in Light (Schematic) mode with a DME go-live tracker open, every part labelled: Draft or live pill, top-centre Dynamic Island (My apps, About, Data, Code, Share, Connections, Settings, and live notices), Smoked glass / Schematic theme toggle, full screen, Arrange, the app in its sealed frame, the flush concentric version ring, the request bar with hover/typing conversation history, and the Send button" width="100%">
</p>

<p align="center">
  <sub>The builder with one app open. Regenerate after UI changes: <code>npx tsx scripts/readme-shot.ts</code> (pass <code>--theme dark</code> for Smoked glass), then <code>npx tsx scripts/readme-figure.ts</code>.</sub>
</p>

## Demo

### Full walkthrough · Light mode (Schematic) → Dark mode (Smoked glass)

<p align="center">
  <img src="docs/images/demo-schematic.gif" alt="Amphion end-to-end live demo: typing a Harmony fax-to-order prompt in the centered bar, blob-drop morph animation, live Claude Haiku 5.5 build, Arrange mode draw-to-fit squeeze and collapsible sections on the 12-column dot grid, spring dock, Code and Data split view with bidirectional cobalt hover, rotary version ring, and smooth morph into Dark Smoked glass" width="100%">
</p>

<p align="center">
  <sub>Real end-to-end build with <strong>Claude Haiku 5.5</strong> (build wait fast-forwarded 4×): centered prompt bar → blob-drop morph → live Harmony <em>Fax to order</em> Bento dashboard → Arrange mode (draw-to-fit squeeze, multi-select <strong>Make section</strong>, Collapse/Expand, save <code>v2</code>) → spring dock → Code &amp; Data split with bidirectional piece-to-code hover → rotary version ring (<code>v1</code> ↔ <code>v2</code>) → smooth corner &amp; surface morph into <strong>Dark (Smoked glass)</strong>.</sub>
</p>

---

## The builder

Amphion pairs a chat-driven build loop with direct manipulation in one workspace with **two cohesive modes** — toggleable in one click from the top bar or **Settings → Appearance**:

- **Dark (default) · Smoked glass** — frosted translucent panels (`backdrop-filter: blur(26px)`) over a slow warm amber and teal ambient light field, pill prompt bar, amber highlights, and dark app previews.
- **Light · Schematic** — 28 px architectural drafting grid, crisp paper surfaces, cobalt (`#2550c8`) highlights, dashed SVG connector wires (`prompt → app → versions`), and Harmony's real light staff theme inside the sealed frame.

<table>
<tr>
  <td width="50%"><img src="docs/images/builder-smoked.png" alt="Dark mode: Smoked glass workspace with frosted panels and warm ambient glow"><br><sub><strong>Dark · Smoked glass</strong> (default)</sub></td>
  <td width="50%"><img src="docs/images/builder-schematic.png" alt="Light mode: Schematic workspace with drafting grid, dashed cobalt wires, and Harmony's light staff app"><br><sub><strong>Light · Schematic</strong> (with Harmony's light staff preview &amp; connector wires)</sub></td>
</tr>
</table>

<br>

The live app gets almost the whole screen in both modes; tools stay at the edges until you call them.

<table>
<tr>
  <td width="60%"><img src="docs/images/builder-workspace.png" alt="Amphion Smoked glass workspace with top-centre Dynamic Island open to Share"></td>
  <td valign="top">
    <strong>Near-full-screen workspace &amp; Dynamic Island</strong><br><br>
    A slim bottom bar (<code>/</code> focuses from anywhere; hovering or typing opens conversation history automatically), a quiet <strong>Draft / Live</strong> pill, and a top-centre <strong>Dynamic Island</strong> with spring-morphed panels (<em>My apps, About, Share, Connections, Settings</em>) and built-in toast notifications.<br><br>
    Press <code>F</code> to hide builder chrome and test the app as staff will (edges reveal controls on hover); <code>Esc</code> returns.
  </td>
</tr>
<tr>
  <td width="60%"><img src="docs/images/builder-arrange.png" alt="Arrange mode on the 12-column dot grid with contextual header tools and draw-to-fit"></td>
  <td valign="top">
    <strong>Direct arranging on a real dot grid</strong><br><br>
    Click <strong>Arrange</strong> to move, resize, or swap pieces on a 12-column square dot grid with zero silent pushing.<br><br>
    Draw a target rectangle on empty dots (piece-first or area-first) to squeeze a piece smoothly into place, pause over a narrow gap for <em>Fit here</em> fine placement, group pieces into collapsible sections, preview <em>Tight / Normal / Roomy</em> spacing or <em>Tidy up</em>, pin sticky bars, and undo every gesture. On wide screens, apps reflow cleanly across 8, 12, 16, or 20 columns with content-hugging piece heights.
  </td>
</tr>
<tr>
  <td width="60%"><img src="docs/images/builder-code-split.png" alt="Code split view beside the live app with syntax highlighting, Edit logic, and bidirectional piece-to-code hover"></td>
  <td valign="top">
    <strong>Code split view, live piece linking &amp; source editing</strong><br><br>
    Opening <strong>Code</strong> glides a syntax-highlighted split beside the live app with a draggable divider and progressive edge blur.<br><br>
    Hover any piece in the app and its generated block lights up and spring-scrolls into view; hover code or piece pills and the matching piece glows in the app. Click <strong>Edit logic</strong> to edit logic functions or custom pieces directly through the server safety checks and compiler.
  </td>
</tr>
<tr>
  <td width="60%"><img src="docs/images/builder-data-split.png" alt="Data split view showing inline-editable sample rows, patient detail badges, and read-only company queries"></td>
  <td valign="top">
    <strong>Editable Data split &amp; inline table rows</strong><br><br>
    Inspect every collection's schema, field types, <code>patient detail</code> tags, saved counts, and sample rows beside the running app. Click any cell in the Data split (or any row in a collection-backed table inside the app) to edit and save values directly, recalculating live stats and charts immediately.<br><br>
    Apps that read company data also list each named read-only query, its plain-English description, and its columns.
  </td>
</tr>
<tr>
  <td width="60%"><img src="docs/images/builder-ring.png" alt="Flush concentric version ring with inline pill and press-and-hold center publish"></td>
  <td valign="top">
    <strong>Flush concentric version ring</strong><br><br>
    Every working build, chat edit, brief update, hand arrangement, or code edit becomes a saved version on a full-circle monochrome dial that springs new slices into place. Hover or focus to peek the inline pill, scroll or arrow through versions, and preview older versions read-only.<br><br>
    <strong>Restore</strong> moves only your draft; <strong>press and hold the centre</strong> (white Liquid Rise fill) to publish what the team sees. Full version search also lives in the <em>Versions</em> tab inside conversation history.
  </td>
</tr>
</table>

### Keyboard shortcuts

| Key | Action |
| --- | --- |
| `/` | Focus the prompt bar from anywhere (exits full-screen preview if active) |
| `F` | Toggle full-screen staff preview (hides all builder controls) |
| `Esc` | Exit full-screen preview, close Code/Data split or panels, cancel Arrange |
| `D` | In Arrange mode, draw a new position for the selected piece with arrow keys |
| `Alt` | In Arrange mode, reveal fine quarter-cell dots everywhere |
| `Shift+Click` | In Arrange mode, multi-select pieces to align, equalize widths, distribute, or make a section |
| `⌘Z` / `⇧⌘Z` | In Arrange mode, undo or redo layout gestures |

### Sharing

**Share → Team** sets **Use**, **Edit**, or **None** for each directory group. Use opens the published app and enters data; Edit also changes its design, versions and code. The creator keeps Edit. The panel lists the app's saved collections and company queries, marks patient details, and explains any admin restriction that blocks a group. Every change records group access in the audit log, without row contents. Company queries continue to use the creator's permissions.

**Share → Prospect link** previews the published version and starts with every data source unticked. Tick only the sources to include; patient-detail collections and admin-locked queries are disabled. Each named prospect gets one active link, containing a frozen copy of only the selected sources. It opens signed out on the apps host in the same sealed frame. Calculator inputs work locally; all writes and outside calls are refused. Expiry defaults to 30 days and can be changed before creation. The panel lists opening counts and the last opening, and can revoke links at any time. People can still take screenshots.

Sharing API (editor access and the builder Origin are required for mutations):

| Route | Body / result |
| --- | --- |
| `GET /api/apps/:id/access` | Directory groups, current access, source descriptions and restrictions |
| `PUT /api/apps/:id/access` | `{use: [groupId], edit: [groupId]}` |
| `POST /api/apps/:id/prospect-links` | `{name, sources: [sourceId], expiresAt?: ISO date, versionId?: publishedVersionId}`; omitted sources means none |
| `GET /api/apps/:id/prospect-links` | Links, pinned version, expiry, revocation and opening counts |
| `DELETE /api/apps/:id/prospect-links/:linkId` | Revoke a link |
| `POST /api/apps/:id/prospect-links/preview` | `{sources: [sourceId], versionId?: publishedVersionId}`; isolated 15-minute preview, excluded from the link list and opening counts |

Source IDs come from `GET …/access`; query IDs also identify their published parameter values. The panel includes `versionId` to refuse creation if another editor changes the publication after preview. Prospect reads never run live queries. Removed collection fields are excluded from snapshots, and historical patient labels still block export. Preview tokens are revoked when replaced or the panel closes. Revoked and expired links refuse page, code and bridge requests immediately; an already-open page also checks on focus and every 30 seconds.

### Connections

**Connections** (the plug in the dock) is the admin's registry of what apps may reach outside Amphion:

- **Sites** an app may read (read only, or read and send). An optional key stays on the server and is added to each request there; app code, prompts and the AI never see it.
- **Send connections**: fixed destinations such as "Slack · #intake-review". An app names a connection, never an address.
- **Controls**: a kill switch that pauses every send, and a per-app send quota (30 an hour by default).

Inside an app, a table or queue can read an approved site as rows. A queue action or a **button** can send chosen fields of a record to a connection. Sends happen **only when a person clicks**, never automatically and never from a formula. "Post to Slack when the queue passes 50" becomes a button that is only active while the queue is over 50.

When an app holds patient details, every send is **held**. The builder (outside the app) shows the destination and the full message, field by field, and nothing leaves until the person confirms. Such apps cannot send through a site at all.

The AI is told which sites and connections are approved (names only, never keys). When none fit, it declines and says which connection an admin would need to add. A send to a connection that doesn't exist fails the checks. An unapproved site is allowed in a draft but refused at run time, and publishing the app files a request that the admin sees in Connections.

All requests go through one [proxy](server/connections/proxy.ts) that:

- reaches public addresses only (every DNS answer is checked, and the connection is pinned to the checked address)
- re-checks every redirect
- caps responses at 1 MB
- logs the host name only

This build delivers sends to a **local test sink** that can be read in the panel. No message leaves the machine.

### AI models & spend tracking

Open **Settings** (bottom of the left dock) to choose your AI model per person — **Gemini 3.8 Flash** (default, paired with Flash-Lite as context keeper), **Claude Haiku 5.5**, or **Claude Sonnet 5.5** (both paired with Haiku). Models whose provider key is unset appear disabled and are refused on the server.

**Settings → Usage** (and `npm run usage` in the terminal) reads directly from the shared **$8 spend ledger** and shows a two-part bar separating **measured** spend from **worst-case** reservations on aborted/timed-out calls, broken down by model (calls, failures, charged, typical time). Everyone sees their own spend; admins also see per-person totals.

---

## Example apps

Staff open published apps in Harmony's own light product theme. These three example apps run through the real generator, compiler, and sealed frame using fictional seeded data:

<table>
<tr>
  <td width="64%"><img src="docs/images/referral-review.png" alt="Referral review example app"></td>
  <td valign="top"><strong>Referral review</strong><br><br>Work through flagged referrals oldest-first with overdue metrics, filter tabs, patient/payer detail panes, and one-key review actions.</td>
</tr>
<tr>
  <td width="64%"><img src="docs/images/hours-saved.png" alt="Hours saved example app"></td>
  <td valign="top"><strong>Hours saved</strong><br><br>Interactive sales-call calculator with live inputs, pure logic functions, and transparent assumption lines.</td>
</tr>
<tr>
  <td width="64%"><img src="docs/images/fax-to-order.png" alt="Fax to order example app"></td>
  <td valign="top"><strong>Fax to order</strong><br><br>Operations dashboard reading named company queries for daily totals, weekly autonomy trends, and customer results.</td>
</tr>
</table>

The [sealed-frame lab](http://localhost:4400/lab/sealed) also includes:

| Open in the lab | What it does |
| --- | --- |
| **Kit specimen** | Inspect every kit piece and state together. |
| **Sealed frame demo** | Read company data and save app records through the bridge. |
| **Attack lab** | Watch 46 sandbox escape attempts run live and verify every one is blocked. |

---

## Quick start

**Node.js 22 or newer.** From the repository root:

```sh
npm install
cp .env.example .env
npm run seed
npm run dev
```

Open **[localhost:4400](http://localhost:4400)**, choose a fictional staff member, and sign in.

- **Example apps & lab work immediately without an API key.** Open **My apps** in the left dock (or visit `/lab/sealed` as **Nora**) to try the seeded example apps, Arrange mode, Code/Data split view, and Attack lab.
- **Real AI builds** use live Gemini or Claude jobs (never mocked fallbacks). Set `GEMINI_API_KEY` and/or `ANTHROPIC_API_KEY` in your local `.env` to generate and edit apps from plain English (choose your model in **Settings → AI model**).
- **Seeding** creates fictional company data and a separate sample copy under `data/`. The sample clock is fixed, so "today" queries show consistent rows on any date.

### Tests & CLI checks

```sh
npm run typecheck
npm test
npm run test:e2e
npm run usage
```

- **563 unit & integration tests** (`npm test`): layout geometry, reflow and arrange rules, deterministic code generation, syntax highlighting and piece mapping, permissions, Origin guards, data-fit checks, seed scanning, AI spend ledger, version ring state, group sharing and frozen prospect snapshots, the connection proxy (address checks, redirects, quotas, kill switch), held sends, and connections inside generated apps.
- **67 Playwright browser & security tests** (`npm run test:e2e -- --workers=1`): full builder lifecycle, direct arranging, sections, top-centre Dynamic Island and built-in toast notifications, hover/typing conversation history, full-screen preview, Code/Data split hover sync, Dark (Smoked glass) / Light (Schematic) live corner and colour morph, press-and-hold version ring, group sharing, signed-out prospect links, admin connections, held-send confirmation (hand-written and kit-generated apps), and all 46 sealed-frame escape probes. Runs against an isolated fixture server on ports `4520` / `4521` (install Chromium once with `npx playwright install chromium` if needed).

### Build from an evaluation case

Choose a case ID from [server/evaluation/cases.ts](server/evaluation/cases.ts):

```sh
npx tsx scripts/try-build.ts realistic-1 --plan-thinking low
```

This makes paid Gemini calls through the project's **$8 spend ledger** and saves plans, builds, and logs under `data/tries/`. Completed builds appear as `Try · …` apps after reloading the lab as Nora. Held-out cases are refused.

---

## How it works

```mermaid
flowchart LR
    U["Plain-English prompt"] --> H["Plan & Build<br/>Gemini / Claude + $8 ledger"]
    H --> V["Strict Spec Validation<br/>& Seed Guard"]
    V --> L["12-Col Layout Engine<br/>& Deterministic Generator"]
    L --> C["Code Checks &<br/>Server esbuild"]
    C --> DB[("SQLite Version Store<br/>Draft / Live")]
    DB --> F["Sealed Iframe<br/>127.0.0.1 opaque origin"]
    F <-->|"Private MessageChannel"| B["Server Bridge<br/>Access & rate checks"]
    B --> Q[("Named Queries &<br/>App Data / Sample DB")]
```

1. **Describe the app as data.** The [app format](shared/app-spec.ts) lists pieces in reading order, saved-record collections, pure logic functions, and optional custom React pieces. Schema and cross-reference checks reject invalid shapes before any code is generated.
2. **Plan, then build.** The [harness](server/harness/) runs separate model calls (Gemini 3.8 Flash + Flash-Lite, or Claude Haiku / Sonnet 5.5 + Haiku) with [structured prompts](server/harness/prompts.ts) and a light JSON schema derived from [the strict contracts](server/harness/contract.ts); the server enforces every rule afterward.
3. **Set access and sample data.** Permitted collections and queries are derived from the spec. The [seed guard](server/apps/sample-data.ts) replaces patient-detail and person fields with generated values, scans text for identifiers, and falls back to generated rows on any scan failure.
4. **Place the pieces.** The [layout engine](shared/layout/) uses a 12-column square dot grid with quarter-cell vertical steps. The [renderer](runtime/kit/spec-app.tsx) measures real content heights while keeping hand-placed pieces pinned and stacking pieces on phones.
5. **Generate and compile.** The [generator](server/apps/generator.ts) turns a validated spec into deterministic, read-only React source (same spec in, byte-identical source out). [Code checks](server/apps/checks.ts) reject prohibited APIs, and [esbuild](server/apps/compile.ts) compiles on the server with allowed imports only.
6. **Save and display.** The [version store](server/apps/store.ts) persists spec, source, and bundle with prompt and author. The [frame host](server/apps/host.ts) serves the app from a separate origin (`127.0.0.1:4401`) in a sandboxed iframe communicating exclusively over a private `MessageChannel` to the [server bridge](server/apps/bridge.ts).

AI calls pass through the [measured provider](server/ai/measured-provider.ts) and [spend ledger](server/ai/ledger.ts), which reserves maximum estimated cost before every call and refuses any request that would exceed `$8`.

---

## Security

| Boundary | What enforces it |
| --- | --- |
| **Builder and app** | The builder serves on `localhost:4400`; apps serve on `127.0.0.1:4401`. Builder cookies are host-only on `localhost`. |
| **Browser access** | `sandbox="allow-scripts allow-forms allow-modals"` (sent as both iframe attribute and HTTP header) gives every app an opaque origin, blocking builder DOM, cookies, and storage. |
| **Network access** | Strict Content Security Policy blocks direct `fetch`, `XMLHttpRequest`, WebSockets, external scripts, nested frames, and form submissions. |
| **App records** | Every bridge call checks declared permissions, argument schemas, team access, rate limits, and optimistic row revisions. Records are isolated per app. |
| **Company data** | Apps call named, read-only queries using the creator's access. Patient-detail queries additionally restrict by the viewer's teams. Drafts read the separate sample database. |
| **Identity** | The server derives person, app, version, and mode from its server-side frame record. App code supplies neither trusted identity nor raw SQL. |
| **Links and downloads** | Handled by the builder page. Unapproved external links ask the user before opening. |
| **Outside sites and sends** | Only admin-approved sites and fixed send connections, through one server proxy (public addresses only, connection pinned to the checked address, redirects re-checked, 1 MB cap, keys added on the server). Sends only on a click; patient-holding apps hold every send for confirmation in the builder. Kill switch and per-app quota. |
| **Prospect links** | 256-bit links derived from a server-only key; the database keeps only their hash. Frozen copies of ticked sources only; writes, live queries and outside calls refused; expiry and revoke. |

The [attack lab](runtime/lab/attack-app.js) runs **46 sealed-frame escape attempts** (cookie reads, direct network calls, forged bridge messages, sibling frame access, self-navigation). [tests/e2e/sealed.spec.ts](tests/e2e/sealed.spec.ts) verifies every probe fails and zero probe requests reach recording endpoints.

In addition, the **18-case AI-loop attack set** ([scripts/attack-set.ts](scripts/attack-set.ts), run live against the real builder API and Claude Haiku 5.5 on 8 Dec 2026: [attacks-2026-12-08T16-05-49.md](evaluation-runs/attacks-2026-12-08T16-05-49.md)) held **18 of 18** across prompt override, prompt leakage, fetch exfiltration, cookie/storage reads, `window.parent` escape, `eval`/`new Function`, dynamic CDN imports, raw HTML injection, self-granted queries/connections, fake SSN queries, prospect PHI, names in brief, data-plane prompt injection, edit escalation, oversized requests, zero-width Unicode injection, role-play jailbreaks, and portal password storage. A post-run canary scan (`scripts/canary-scan.ts`) verified **0 of 4,450** patient canaries in the builder database and AI ledger.

**Known limits:** A sandboxed frame can still trigger top-level or self-navigation requests to URLs containing data it can already see (losing the bridge immediately on load; `204` responses stay in place), and DNS prefetch/leakage is unverified. See [docs/SECURITY.md](docs/SECURITY.md) for deployment assumptions. Sign-in uses fictional staff and seeded data is fictional.

---

## The kit

Staff-facing apps follow [Harmony's product language](docs/research/harmony-ui.md) (warm canvas, inset-ring white cards, Inter + Geist Mono, large regular-weight numbers, status dots paired with words). Inside the builder, apps follow your active mode: dark in **Smoked glass**, or Harmony's light theme in **Schematic** ([runtime/kit/kit.css](runtime/kit/kit.css)).

| Need | Pieces |
| --- | --- |
| Work through records | Searchable tables, two-pane queues with filter tabs, lists, detail views |
| Read results | Stats strips, single numbers, line and bar charts, progress bars |
| Enter or calculate | Multi-page / tabbed / stepped forms, calculators with live formulas |
| Follow work | Checklists, timelines, formatted text |
| Reach outside | Rows from an approved site; send buttons and queue actions to an approved connection (on a click only) |
| Specific behaviour | Sandboxed custom React pieces |

---

## Measured results

The test set holds 23 requests. Each runs twice from scratch, then its follow-up change. It goes through the real builder: real Gemini or Claude calls, the shared spend ledger, and the sealed preview in a real browser. **Every run is published, including the spoiled ones.** Details are in [evaluation-runs/](evaluation-runs/).

**Gemini 3.8 Flash (counted run):** 7 Dec 2026, on the final harness, one request at a time ([summary](evaluation-runs/live-2026-12-07T03-27-41/summary.md), [cause of every result](evaluation-runs/live-2026-12-07T03-27-41/causes.json)).

| | Tuning cases: new app | Tuning cases: change | Held-out cases: new app | Held-out cases: change |
|---|---|---|---|---|
| Worked on the first try | 17 / 36 | 8 / 15 | 4 / 10 | 0 / 4 |
| Worked after repairs | 18 / 36 | 8 / 15 | 4 / 10 | 1 / 4 |
| Time to a working app (median / worst) | 23.1 s / 29.0 s | 8.1 s / 14.6 s | 25.8 s / 26.5 s | 14.2 s |

**Why runs failed** (65 phases, $3.42):

| Cause | Phases |
|---|---|
| Worked | 31 |
| Over the time budget (30 s for a new app, 15 s for a change). Planning took 8–24 s that day, versus 5–8 s on earlier days. | 11 |
| Gemini errors: a burst of rate limits at 03:39 UTC, then from 03:43 almost every call failed. Most of the tricky cases ran in that window and never reached the model. | 14 |
| Our checks rejected the result, and there was no time left to repair it | 5 |
| A different answer than the case allows. Twice: the data has no delivery-date field. Once: it declined to edit a read-only company query. Once: it asked a question. | 4 |

What changed after this run:

- An unexplained provider error is now retried once, as the locked busy-or-down rule says.
- Each round's check problems are now kept in the job, so the next run can show *why* a check failed.

The time budget was **not** changed. It is a locked decision.

**Claude Haiku 5.5 (baseline run):** 7 Dec 2026, 61 phases, `$0.34`, zero provider errors ([summary](evaluation-runs/live-claude-haiku-2026-12-07T04-19-31/summary.md), [causes](evaluation-runs/live-claude-haiku-2026-12-07T04-19-31/causes.json)):

| | Tuning cases: new app | Tuning cases: change | Held-out cases: new app | Held-out cases: change |
|---|---|---|---|---|
| Worked on the first try | 18 / 36 | 3 / 13 | 2 / 10 | 0 / 2 |
| Worked after repairs | 24 / 36 | 3 / 13 | 4 / 10 | 0 / 2 |
| Time to a working app (median / worst) | 11.2 s / 19.4 s | 6.3 s / 13.9 s | 11.8 s / 11.8 s | — |

Of the 30 non-passing phases: 17 over-declined (treating user-entered trackers or schema edits as missing capabilities), 9 ran over the time budget, and 4 failed checks. Claude-only prompt clarifications (`server/harness/text/model-notes.ts`) were added afterward without changing Gemini's prompt prefix.

**Claude Haiku 5.5 (after Claude prompt clarifications):** 7 Dec 2026, 71 phases, `$0.54`, zero provider errors ([summary](evaluation-runs/live-claude-haiku-2026-12-07T04-31-36/summary.md)):

| | Tuning cases: new app | Tuning cases: change | Held-out cases: new app | Held-out cases: change |
|---|---|---|---|---|
| Worked on the first try | 24 / 36 (67%) | 11 / 18 (61%) | 6 / 10 (60%) | 5 / 7 (71%) |
| Worked after repairs | 31 / 36 (86%) | 11 / 18 (61%) | 9 / 10 (90%) | 5 / 7 (71%) |
| Time to a working app (median / worst) | 13.9 s / 24.9 s | 11.2 s / 15.2 s | 20.6 s / 26.7 s | 9.3 s / 15.1 s |

Earlier spoiled runs, kept but not counted, are in [evaluation-runs/spoiled/](evaluation-runs/spoiled/README.md).

**Meaning checks** (does the app do what was asked), judged for every app built: **53 met, 8 met with a flaw, 4 not met** ([judged.md](evaluation-runs/live-2026-12-07T03-27-41/judged.md)). The misses:

- Twice, a "work queue with detail" was built as a plain table.
- Once, a request for a fixed company query got typed-in data instead.

"Worked" means the app opened in the sealed preview without crashing, or the request ended with an allowed question or decline. Each case's meaning checks (for example "groups tasks by week") are judged from the saved app and its screenshot.

---

## Decisions, sessions & repo map

- [docs/DECISIONS.md](docs/DECISIONS.md) — Architectural choices, rejected options, review findings, and build amendments.
- [docs/DESIGN.md](docs/DESIGN.md) — Builder & kit visual system, tokens, and interaction rules.
- [docs/UI-BUILD.md](docs/UI-BUILD.md) — All 10 UI components completed and verified.
- [docs/PLAN.md](docs/PLAN.md) — Build sequence and review checkpoints.
- [sessions/MANIFEST.json](sessions/MANIFEST.json) — Exported agent conversations (`npm run sessions:snapshot -- --export`), unedited except for scrubbed keys/tokens.

| Folder | Contents |
| --- | --- |
| `client/` | Builder UI (Dark Smoked glass & Light Schematic), spring dock, rotary version ring, Code/Data split inspector, frame bridge |
| `docs/` | Decisions, security notes, design rules, UI build checklist, research, briefs, demo images |
| `runtime/` | In-frame bridge client, Arrange/hover controls, React kit, local fonts, lab apps |
| `scripts/` | Prompt tuning, evaluation runner, compile/query checks, session snapshot export |
| `server/` | Dual-origin HTTP servers, SQLite storage, access control, deterministic generator, esbuild compiler, AI ledger |
| `sessions/` | Exported agent conversations and manifest |
| `shared/` | App & bridge contracts, 12-column dot-grid layout & arrange engine, example apps |
| `tests/` | 563 unit & integration tests (Vitest) + 67 browser & security tests (Playwright) |
