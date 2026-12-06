# Brief: the owner's ring as the version ring, plus builder review fixes (Codex)
The builder (`client/builder/*`) works. The owner wants the version ring to be THEIR portfolio ring, not the
prototype's. **The original is `docs/briefs/ring-reference/ring.html` (785 lines, the owner's own file; open it in a
browser; `ring-at-rest.png` / `ring-hover.png` show it).** It is a rotary dial of rounded, true-filleted slices with
small pixel icons; the current slice swells outward; a number sits in the centre ("00"), the slice's name above the
dial, a counter + one line ("00 / 09 · Turn the wheel…").
**The owner: "don't copy it exactly, use it in our app; copy exactly only where it fits."** So: reuse its slice
geometry, spring feel and scroll-to-turn behaviour as they are where they suit a version ring; ADAPT everything else to
the Obsidian builder and to the job of browsing versions — size, colours (Obsidian tokens), what slices and centre show,
where the summary line sits (next to the ring, not the page corner), how many slices are visible when there are many
versions (e.g. the latest ~12 with older ones reachable by turning). Say in your final message what you kept as-is and
what you adapted, and why. Secondary references in the same folder:
- `AlertsRing.port.jsx` — a faithful React port: true-filleted rounded annular sectors (every corner fillet tangent
  to its radial edge and arc), uniform 3 px gaps, critically damped spring (w = 22, "exact same feel as ring.html"),
  fisheye swell on the active slice, radial pop-out on hover. Its geometry and spring maths can be reused as they are.
- `ring.html.recovered-lines.txt` — 268 original lines (112–494) with the original behaviour (see lines 285–301).

## The version ring (replace the current knob + dial)
- Slices = versions (oldest → newest clockwise), each showing its version number in small type where the original
  shows a pixel icon (no icon set needed); the current version's slice swells like the original. Same place as now (bottom right). Small at rest; **opens on hover**
  (not on click); closes when the pointer leaves the ring and its card. Keyboard: focus the ring, arrows turn.
- **Scrolling on the ring turns it one version per notch**, like the original (accumulate wheel delta to 40,
  at least 150 ms between steps; vertical or horizontal). Turning = scrubbing: the preview shows that version
  (read-only frame, as now) after the spring settles, not on every intermediate step.
- Hover a slice: it pops out (radial pop-out + pointer). Click a slice: the ring turns the short way to it.
- The centre shows the version you're on ("v3") and the original's counter style ("03 / 07") + one line: that
  version's summary. Live and Draft stay visible as the slices' own marks (Live = green, Draft = the accent), plus
  a crashed version in the bad colour. Restore and Publish stay in the card beside the ring (as now).
- **Publishing turns the ring into a circular loader:** while `POST …/publish` runs, the ring's slices animate as a
  loader (a travelling highlight around the ring using the same spring/fillet look), then settles with the Live
  mark moving to the published version. On failure it stops and the reason shows in the card. Respect
  reduced motion (no spin: a static "Publishing…" state instead).
- Works in the Obsidian theme tokens; no hard-coded colours outside the builder's theme variables.

## Review fixes (from Claude's design review; screenshots in the log)
1. **Double border on the bar:** the text input draws its own focus rectangle inside the rounded bar. Remove the
   input's outline; show focus on the bar itself (subtle ring), keyboard focus still clearly visible.
2. **The conversation card must not open by itself over the app after a build.** After a build/change, show the
   caption line only; the card opens on hover (peek) or click, as the locked rules say. Questions and errors still open it.
3. **No repeated lines:** in the thread, when the AI's "understood" line restates the request, show the person's
   request once and the AI's result line (what was built/changed + version tag), not both restatements.
4. **Duplicate sample rows** ("Test fax received" twice): in `server/apps/sample-data.ts` `guardSeedRows`, drop exact
   duplicate rows (same values in every non-patient, non-person field) before use; keep at least 3 rows or fall back.

## Done means
Both tsc clean; vitest + playwright green (`--workers=1`); update/extend `tests/e2e/builder.spec.ts` for: hover opens
the ring, wheel turns one version per notch and the preview follows after settling, click turns to a slice, publish
shows the loader then moves Live, reduced motion shows no spin, the card doesn't auto-open after a build.
Final message: files, and any place you deviated from the references and why. Do not commit. No network. No .env.
