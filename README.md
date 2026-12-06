<div align="center">

# Amphion

**Small internal tools for Harmony staff, described in plain English.**

The idea: describe a tool, try it in an isolated preview, then refine it by chat.
Each working change becomes a version to browse and restore.

Named after Amphion, who built the walls of Thebes by playing music: the stones moved into place on their own.

[Run locally](#run-locally) · [How it works](#how-it-works) · [Security](#security) · [Decisions](docs/DECISIONS.md)

</div>

<table>
<tr>
  <td width="68%"><img src="docs/images/referral-review.png" alt="Referral review example app"></td>
  <td valign="top"><strong>Referral review</strong><br><br>Work through flagged referrals with record details, filters and actions.</td>
</tr>
<tr>
  <td width="68%"><img src="docs/images/hours-saved.png" alt="Hours saved example app"></td>
  <td valign="top"><strong>Hours saved</strong><br><br>Calculate monthly hours saved during a sales call.</td>
</tr>
<tr>
  <td width="68%"><img src="docs/images/fax-to-order.png" alt="Fax to order example app"></td>
  <td valign="top"><strong>Fax to order</strong><br><br>Read daily totals, weekly trends and customer results.</td>
</tr>
</table>

These three example apps run through the generator, compiler and sealed frame using fictional seeded data.

---

The lab also has:

| Open in the lab | What it does |
| --- | --- |
| **Kit specimen** | Inspect the kit's pieces and states together. |
| **Sealed frame demo** | Read company data and save app records through the bridge. |
| **Attack lab** | Watch attempts to escape the frame and their results. |

## Run locally

**Node.js 22 or newer.** From the repository root:

```sh
npm install
cp .env.example .env
npm run seed
npm run dev
```

Open **[localhost:4400](http://localhost:4400)**. Choose a fictional staff member
and sign in. Describe an app in the centre bar, then refine it by chat. The
version ring previews saved versions; Restore moves only your draft, and Publish
changes the live version. My apps, About, Data and Code are in the left dock.

The [sealed-frame lab](http://localhost:4400/lab/sealed) stays available separately.
Use **Nora** there for access to all lab apps.

The lab and examples run without a Gemini key. The builder uses real jobs; it never substitutes demo apps for a missing provider. For real builds, set
`GEMINI_API_KEY` in your local `.env`.

Seeding writes fictional company data and a separate sample copy under `data/`.
The builder creates its SQLite database and applies migrations at startup.
The sample clock is fixed, so queries for today show the same data on any date.

### Tests

```sh
npm test
npm run test:e2e
```

The suites use offline fixtures and mocked providers. Browser tests start their
own server with temporary data on ports 4520 and 4521. They need Playwright's
Chromium; install it once with `npx playwright install chromium` if needed.

### Build from a request

Choose a case ID from [the evaluation cases](server/evaluation/cases.ts):

```sh
npx tsx scripts/try-build.ts <case-id>
```

For example, build the go-live tracker with planning at low thinking:

```sh
npx tsx scripts/try-build.ts realistic-1 --plan-thinking low
```

This makes paid Gemini calls through the project's **$8 spend ledger**.
Successful builds appear as `Try · …` apps after reloading the lab as Nora.
Plan, build and log files go into `data/tries/`. The tool refuses held-out case IDs.

## How it works

1. **Describe the app as data.** The [app format](shared/app-spec.ts) lists pieces
   in reading order, saved-record collections, logic functions and custom React
   pieces. Schema and reference checks reject invalid shapes and missing references.

2. **Plan, then build.** The [tuning tool](scripts/try-build.ts) sends separate
   Gemini calls with [the prompts](server/harness/prompts.ts). It answers start
   questions with the plan's suggested choices. Gemini follows a light JSON schema
   derived from [the strict contracts](server/harness/contract.ts); the server
   checks the full rules afterwards.

3. **Set access and sample data.** The tool derives permitted collections and
   queries from the app. The [seed guard](server/apps/sample-data.ts) replaces
   patient-detail and person fields with generated values, scans other text for
   identifiers, and falls back to generated rows when a collection fails the scan.

4. **Place the pieces.** The [layout engine](shared/layout/) uses a 12-column
   square dot grid with heights in quarter-square steps. The
   [renderer](runtime/kit/spec-app.tsx) measures content and adjusts heights.
   Hand-placed pieces keep their positions; phones stack pieces in reading order.

5. **Generate and compile.** The [generator](server/apps/generator.ts) turns a
   validated app into React source. The same spec produces the same source.
   [Code checks](server/apps/checks.ts) catch prohibited operations;
   [esbuild](server/apps/compile.ts) compiles on the server with allowed imports only.

6. **Save and display.** The [version store](server/apps/store.ts) saves the spec,
   source and bundle with the prompt and author. The [frame host](server/apps/host.ts)
   serves the app from a separate origin in a sandboxed iframe. A private
   MessageChannel carries requests to the [server bridge](server/apps/bridge.ts),
   which checks access on every call.

AI calls go through the [measured provider](server/ai/measured-provider.ts) and
[spend ledger](server/ai/ledger.ts). Before a call, the ledger reserves its maximum
estimated cost and refuses it if that reservation would exceed $8. It records
time, token use and cost without prompt or response content. Calls with unknown
outcomes keep their reservation charged.

## Security

| Boundary | What enforces it |
| --- | --- |
| **Builder and app** | The builder uses `localhost:4400`; apps use `127.0.0.1:4401`. Builder cookies stay on `localhost`. |
| **Browser access** | The sandbox gives the app an opaque origin, blocking access to builder pages, cookies and browser storage. The server sends the sandbox policy as a header too. |
| **Network access** | Content Security Policy blocks direct network calls, outside scripts, nested frames and form submissions. |
| **App records** | The bridge checks declared permissions, arguments, access, rate limits and row revisions. Records belong to their app. |
| **Company data** | Apps use named, read-only queries with the creator's access. Patient-detail queries also restrict the viewer's teams. Drafts read the separate sample database. |
| **Identity** | The server derives the person, app, version and mode from its frame record. App code supplies neither trusted identity nor raw SQL. |
| **Links and downloads** | The builder handles both. Links outside approved destinations ask the person first. |

The [attack app](runtime/lab/attack-app.js) makes **46 attempts**, including cookie
reads, network requests, forged bridge messages and access to a sibling frame.
The [browser tests](tests/e2e/sealed.spec.ts) check each expected failure and require
the recording endpoints to receive no requests from those probes. Separate tests
cover navigation, revoked access and data isolation.

A frame can navigate itself to an address containing data it can already see.
A replacement page loses the bridge, but the outgoing request can occur; a 204
response loads no replacement page. DNS leakage is also unverified.
[The security notes](docs/SECURITY.md) explain these limits and deployment
assumptions. Sign-in uses fictional staff, and the seeded data is fictional.

## The kit

The kit follows [Harmony's product language](docs/research/harmony-ui.md), measured
from its product shots: a warm page, white pieces with inset rings, Inter type,
large regular-weight numbers and status dots paired with words. Fonts are local.
[The pattern notes](docs/research/kit-patterns.md) name the sources;
[the CSS](runtime/kit/kit.css) holds the tokens.

| Need | Pieces |
| --- | --- |
| Work through records | Searchable tables, two-pane queues with filter tabs, lists, detail views |
| Read results | Stats strips, numbers, line and bar charts, progress bars |
| Enter or calculate | Forms with pages, steps or tabs; calculator inputs and results |
| Follow work | Checklists, timelines, text |
| Add specific behaviour | Custom React pieces |

Data pieces include loading, empty and error states. The
[three example apps](shared/examples.ts) run through the real generator and compiler.

## Measured results

These are development tuning runs recorded in [the decision log](docs/DECISIONS.md).
They are separate from the held-out test set.

| Measurement | Recorded result |
| --- | --- |
| Tuning round 1, planning at low thinking | 9 of 10 built first try; 12.8–28.7 seconds |
| Go-live tracker probes, with the deadline lifted | Planning at medium: 15–27 seconds; at low: 6–8 seconds. Building at low: 9–15 seconds. |

Built first try means the generation checks passed. The same tuning log records
incorrect status counts and logic returning empty results in some apps.

## Decisions and process

[DECISIONS.md](docs/DECISIONS.md) records choices and reasons, rejected options,
review findings and measured results. Its build entries record amendments to the
earlier planning discussion. [DESIGN.md](docs/DESIGN.md) sets the UI standard;
[PLAN.md](docs/PLAN.md) records the build sequence and review checkpoints.

Claude handled architecture, design, prompts and reviews. Codex and Antigravity
wrote code from [briefs](docs/briefs/) in separate worktrees. Astra reviewed
architecture and changes; findings and judgments are in the decision log.

[Agent sessions](sessions/) are included, unedited except for removed API keys
and tokens. The [manifest](sessions/MANIFEST.json) lists the exported conversations.
The [snapshot script](scripts/sessions-snapshot.ts) exports matching Claude Code
and Codex sessions with `npm run sessions:snapshot -- --export`.

## Repo map

| Folder | Contents |
| --- | --- |
| `client/` | Obsidian builder, frame bridge and sealed-frame lab |
| `docs/` | Decisions, security notes, design rules, research and briefs |
| `runtime/` | In-frame code, React kit, assets and lab apps |
| `scripts/` | Prompt tuning, evaluation, compile/query checks and session export |
| `server/` | HTTP listeners, SQLite storage, permissions, compiler and AI accounting |
| `sessions/` | Exported agent conversations and their manifest |
| `shared/` | App and bridge contracts, layout engine and example apps |
| `tests/` | Unit and integration tests, plus browser tests |

### Builder verification

`npm run typecheck` checks both server and client. `npm test` covers the lifecycle
routes, permission and Origin guards, data-fit checks, old-version write refusal,
brief history and keeper deduplication. If dependencies are a read-only symlink,
use `npm test -- --configLoader native` to avoid Vite’s temporary config bundle.

`npm run test:e2e` runs an isolated fixture-provider server with no external AI
calls. Builder tests cover create/change, restore, publish and force confirmation,
questions, patient warnings, conversation/history and failures. Successful browser
runs save empty, saved-app, versions and history screenshots in `test-results/`.

The builder ports the approved Obsidian layout and styles. Local Inter replaces
the prototype’s remotely loaded Geist face; Geist Mono stays local. The ring also
provides a newest-first list so prompts, authors, times and ancestry are keyboard
reachable. About uses labelled line editors and an explicit save to create a
brief-only version. Patient-warning copy follows the newer decision log, which
dropped “free”. Arrange uses real grid move/resize handles, saves a layout version
on completion, and supports arrow keys and Escape. Team links use the published
version and existing access; changing team access, prospect links and external
connections remain outside this builder brief and are labelled unavailable.
Inside the builder, sealed frame URLs request `theme=dark`; the runtime theme
implementation is a separate kit change.
