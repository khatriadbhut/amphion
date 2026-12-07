# Brief: put the approved island into the builder (Antigravity)

The owner approved the island dock with the **Final** motion. Port it into the real builder, replacing the left
dock. **Panel contents stay exactly as they are today** (the owner will decide content changes separately); this
task is only the container, its placement and its motion.

**Source of truth for the motion:** `docs/prototypes/island/flow.html` with `?flow=final` (the `FLOW.final` config,
`spring()`, `animateShape()`, `parseClip()`, `slideTo()`, `bringIn()`, `popIcon()`). Port that code; do not
re-invent it. Measurements and reasons: the island entries at the end of `docs/DECISIONS.md`.

You can't run commands here (headless). Edit files only; Claude runs the type checks, tests and screenshots, and
reviews against the prototype side by side.

## What changes
1. **Placement.** The island sits top centre in the top bar (`top: 7px`, centred), a smoked-glass pill holding the
   seven existing tool buttons, always visible. Keep every button's `data-panel` value and `aria-label` exactly as now
   (tests and code depend on them). Keep the divider before Connections. The app pill (`#appline`), theme, full-screen
   and avatar controls stay where they are in the top bar. Remove the left rail: no `.dock-shell` at the left, no
   `VerticalDock` magnification (`client/builder/dock.ts` is no longer used by the builder; leave the file).
2. **The app never moves for the island.** `.canvas` keeps its full width (`left: 14px`) whether a panel is open or
   not. Remove the rule that slides the canvas right when the dock opens.
3. **Opening a panel** (My apps, About, Share, Connections, Settings): the island grows down into the panel as one
   shape, exactly the Final morph (per-axis springs, clip-path over a fixed-size glass layer with a hidden margin for
   the overshoot). The tool row stays at the top of the island; the panel body (`#sheetBody`, rendered by the existing
   `panel()` code in `client/builder/app.ts`) sits under it. A dim layer covers the app (click it to close). The app
   behind eases back to 98.5% (Final's `appScale`). Panel rows arrive with Final's `bringIn` (stagger, rise, blur).
   - Panel width 460 px. Height hugs its content up to `calc(100vh - 120px)`; beyond that the body scrolls inside
     while the island keeps its size. Content that loads after opening (the panels fetch data) must re-morph the
     height smoothly from the current shape (use a `ResizeObserver` on the body; interruptible like the prototype).
   - The existing sheet header (`#sheetTitle`, `#sheetClose`) may stay as the first row of the body, styled to match.
   - Switching tools while open: Final's behaviour (content cross-fade, height morph, highlight glides).
   - Closing: click the same tool, the dim layer, `#sheetClose`, or Esc.
4. **Code and Data** keep opening the side-by-side split exactly as today (no island panel for them). While the split
   is open, the highlight sits on Code or Data. Opening an island panel closes the split, as today.
5. **One gliding highlight** (Final's `slideTo`, with stretch/squash) replaces each button's own active background;
   active icon amber; no browser focus ring on mouse click; keyboard focus shows the quiet amber ring
   (`box-shadow: 0 0 0 1.5px #f2a24b99`). Press feedback and the icon pop as in Final.
6. **Both themes.** Smoked glass (dark, default) and Schematic (light) via the existing tokens in
   `client/builder/themes.css`: add the island's glass, line and dim colours for both. Light: a light glass surface
   with a hairline, not a dark pill on a white page.
7. **Reduced motion:** no morph springs, stretch, blur or stagger; instant open/close with a short fade.

## Keep / don't touch
- Keep: `panel()`, `closePanel()`, `openSplit()`, `closeSplit()` behaviour and every element id they use
  (`#sheet`, `#sheetBody`, `#sheetTitle`, `#sheetClose`, `#dock`, `[data-panel]`). Rename nothing tests use.
- Don't touch `server/`, `runtime/`, `shared/`, harness or tests. Claude updates the tests that check the old left
  dock (`tests/e2e/builder.spec.ts`, the "dock magnifies…" test and `#dockShell` checks) after reviewing your change.
- No new dependencies. No network. No `.env`. Do not commit.

## Done means
Edits in `client/builder/{index.html,app.ts,base.css,themes.css}` (plus a new `client/builder/island.ts` if you
want to keep the motion code separate, imported by `app.ts`). A final message listing each of points 1–7 as done or
not done, with the reason for anything not done. Never substitute silently.
