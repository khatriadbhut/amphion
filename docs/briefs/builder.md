# Brief: the builder (Codex)
The visible half of the assignment: a person types what they want, watches it build, refines it by chat, sees every
version, restores and publishes. The back end loop exists (`server/harness/*`, routes in `server/harness/routes.ts`).
Source of truth for behaviour: `docs/DECISIONS.md` — read "Decision 4: Versions", "Publishing and crashes",
"UI (prototype built …)" (the element map and "Conversation around the bar"), "Builder look LOCKED … Obsidian",
and "Memory between edits". `docs/DESIGN.md` § Builder. If this brief and the log disagree, follow the log and say so.

## Look and interactions: port the prototype, don't reinvent
`~/repos/harmony-builder-ui` is the approved prototype (open `index.html?d=2`: **Obsidian**). Port its layout, CSS
(`base.css` + `themes/d2-obsidian.css`) and interactions (`app.js`) into Amphion's client as the real builder:
top line (mark, app name, Draft/Live state), left **dock** with macOS-style magnification, the **bar** (centred on an
empty screen; on send it shrinks into a blob, drops to the bottom and opens again), the **caption line** + conversation
**card** (peek on hover, keep open on click, capped at 240 px / 30%, History sheet, "More room"), the **questions card**
(multiple choice, best guess preselected, "Just build it"), progress text of the REAL stages with the **time-budget arc**
on the send button, the patient-detail warning, failure states with [Try again] [Adjust], the **version ring** (Live/
Draft tags, scrub to preview, Restore, Publish), **one toast line**. Drop the prototype's direction switcher, demo
buttons and fake apps. Desktop-first; keyboard reachable; respects reduced motion.
- The preview is the REAL sealed frame (`client/bridge/host.ts` `mountSealedFrame`), with `?theme=dark` on the frame
  URL (the kit's dark colours are being added in parallel by another agent; if `theme` isn't supported yet, pass it
  anyway). **Only one app frame live on a page** (security rule); anything else is an image or text.
- Pending builds/changes preview exactly as the lab does now (`client/lab/pending.ts`): the job's pending revision is
  shown while it's being checked; the frame's ready/error report goes to `POST /api/jobs/:id/preview`.

## Server routes to add (Origin-guarded writes, session required, access checked like the bridge)
- `GET /api/apps` (my apps: title, state, updated), `GET /api/apps/:id` (title, draft/published version ids, brief,
  data shape summary), `GET /api/apps/:id/versions` (newest first: n, summary, prompt, who, when, kind, health,
  based_on, tags Live/Draft), `GET /api/apps/:id/messages` (the thread), `GET /api/apps/:id/versions/:vid/source`
  (generated file, read-only).
- `POST /api/apps/:id/restore {versionId}`: points the DRAFT at that version, no new version, never touches Live;
  reply carries the line "Restored v5 to your draft. The team still sees v7." The next change on top is tagged
  "based on v5" (the harness already records based_on — check).
- `POST /api/apps/:id/publish {versionId?}`: promotes the draft (or the given version) to Live. Blocked when the version
  crashed (health) unless `force: true` (logged); runs the data-fit check (the version's data schema must read today's
  data: every field it needs exists with a compatible type) and blocks with a reason otherwise. First publish of a new
  app is one click and private to the creator.
- `PUT /api/apps/:id/brief` ("About this app" box): edits purpose/askedFor/saidNoTo lines; creates a brief-only version.
- Viewing an old version in the ring = mounting that version's frame (read-only preview); Restore is the only action.

## Also fix (found in the first end-to-end run)
- The brief stored a change twice: the keeper's clean lines AND the raw message. When the keeper returned brief lines
  for that message, don't also add the raw message to askedFor.

## Done means
- `/` serves the builder (the lab stays at `/lab/sealed`). Build with the same esbuild approach the lab uses.
- Playwright tests (fixture provider, no network) for: first build from the empty screen to a saved version; a change
  creating v2; restore (draft moves, Live doesn't, the line appears); publish (Live tag moves; crashed version blocked
  unless forced); questions card "Just build it"; patient warning stops before any AI call; history sheet.
- Both tsc checks clean, vitest + playwright green (name any sandbox-only failures). Final message: files, screenshots
  you could take (if any), and every place you deviated from the prototype or the log, with why. Do not commit.
  No network. Don't read .env.
