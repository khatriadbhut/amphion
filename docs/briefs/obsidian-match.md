# Brief: make the builder AND the apps inside it look like the owner's Obsidian (Codex)
The owner: "this UI doesn't look even close to the obsidian one". Reference = the approved prototype
`~/repos/harmony-builder-ui` (`index.html?d=2`, `base.css`, `themes/d2-obsidian.css`; screenshot
`shots/d2-3-app-ring.png`). Open it next to ours at 1440×900 and match it. This is a CHECKLIST; Claude reviews item by
item against the prototype at the same size. Report any item you couldn't match — never substitute silently.

## Builder (client/builder/*)
1. **Font:** Geist + Geist Mono, both served locally (`@fontsource-variable/geist` is now installed; serve its
   `geist-latin-wght-normal.woff2` the way Inter/Geist Mono are served). Remove the `--font: Inter` override.
2. **Background:** `radial-gradient(900px 500px at 50% 110%, #1a120a 0%, transparent 60%), #09090a` (the warm amber
   glow rising from the bottom), exactly as the prototype.
3. **Caption above the bar = the prototype's two lines:** the last two exchanges, each "what you asked" on the left and
   a mono tag on the right ("v2 · Added an owner column"), muted, 11.5 px mono — not one plain sentence.
4. Mono details exactly where the prototype uses them: app line, state, frame head, status, meta (`.appline,
   .appstate,.ex .it,.lbl,.meta,.frame-head,.status` → Geist Mono 11.5 px, letter-spacing .01em).
5. Bar, mark tile, send button, working scan line: match `d2-obsidian.css` values.

6b. **Send button (owner: "this looks like shit"):** today a ROUND budget arc is drawn around a rounded-SQUARE grey
   button, hanging off one corner and clipped by the bar. Fix: the button is the prototype's near-white face
   (`#ececee`, dark arrow, 9 px radius); the time-budget countdown runs ALONG THE BUTTON'S OWN ROUNDED OUTLINE (an SVG
   rect with the same radius, stroke drawn with dasharray/offset), fully inside its bounds, amber, thin; nothing sticks
   out or gets clipped. While busy the face dims slightly; idle = no outline at all. Reduced motion: the outline
   still shrinks (it's information), just without easing.

## The apps inside (runtime/kit, `html[data-theme='dark']` only — light apps must stay pixel-identical)
The dark set must be Obsidian, not dark Harmony. Today it inverts Harmony's light look (grey cards, filled wells,
rings), which reads as a generic dark dashboard. Match the prototype's app (`shots/d2-3-app-ring.png`):
6. **One flat surface:** page = the prototype's panel `#0f0f11`; pieces have NO fill and NO ring/shadow; sections are
   separated by 1 px `#1f1f23` hairlines. Wells (stats strip, inputs area) have no fill either: the stats strip is
   numbers separated by hairline dividers. No hero shadow. The dot grid off (or barely visible) in dark.
7. **Colours:** ink `#ececee`, muted `#76767e`, rule `#1f1f23`, the ONE accent amber `#f2a24b`, status done `#7fd39a`,
   waiting `#e7b85a`, blocked `#ff6b57`; neutral `#76767e`.
8. **Type in dark:** Geist (titles 500), big numbers weight 300; Geist Mono 11.5 px for scope notes, column heads, meta
   lines under list rows, ids, counts, "waiting" ages.
9. **Status = dot + word** in tables and lists too (like the prototype's "● Done"), no boxed pills in dark.
   Late/overdue dates as red text ("30 Nov · late"); no row wash.
10. Progress bars thin, done colour; table header row with no fill (hairline under it); rows hairline-separated,
    hover `#ffffff05`; inputs `#0c0c0e` with a hairline.
Keep all of this in tokens + `html[data-theme='dark']` rules in `runtime/kit/kit.css`; light stays as is.

## Dock magnification (it's glitchy)
11. Re-implement the dock's magnification from the owner's design-library element in `docs/briefs/dock-reference/`
    (Build UI magnified dock, see `meta.js` "how"): distance of pointer to each icon → scale via a mapped range with a
    spring (mass .1, stiffness 170, damping 12), neighbours slide aside, transforms only (no layout change under the
    pointer), tray stretches at the ends. Adapt it to our VERTICAL dock (distance along y; icons grow toward the
    right; origin left). Reduced motion: no magnification. Tooltips appear only while no panel is open, and never
    over a panel.
(The panels' new design is being decided by the owner; don't redesign panels now.)

## Done means
Both tsc clean; vitest + playwright green (`--workers=1`); light kit pixel-identical (compare a light screenshot
before/after); a final message with the checklist 1–11, each marked matched / not matched (why). Do not commit.
No network. No .env.
