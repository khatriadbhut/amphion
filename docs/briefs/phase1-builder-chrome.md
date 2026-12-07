# Phase 1 brief: one motion language, less on screen, better spacing (Antigravity)

The owner reviewed the builder with the island (`docs/DECISIONS.md`, "Owner's review … (8 Dec)", points 1–19, and
"Owner's answers (8 Dec)"). This phase covers the **builder chrome** only: `client/builder/*`. The ring (points 13–15)
is Phase 2; apps, density and columns (5, 6, 11, 12) are Phase 3, done in parallel by someone else. Don't touch
`runtime/`, `shared/`, `server/`, or the ring's code (`client/builder/version-ring.ts`).

You can't run commands. Edit files only; Claude runs the type checks and tests, screenshots both themes and reduced
motion, and measures the motion before anything merges.

## Quality bar (every item)
- **One motion language:** reuse `spring()` and the Final values from `client/builder/island.ts` (export what you
  need; don't copy-paste a second spring). Animate only `transform`, `opacity` and `clip-path`. Never animate
  `width`, `height`, `top` or `left`. Every animation is interruptible from its live value, like the island.
- **Reduced motion:** short fades only, no springs or stretch.
- **Both themes:** Smoked glass (dark) and Schematic (light), through the tokens in `themes.css`.
- **Copy:** plain words; no "A · B · C" chains of three or more; no paragraphs in panels.
- Keep every element id and `data-panel` used by `client/builder/app.ts` and the tests; rename nothing.

## The items
1. **Caption (point 1):** remove the permanent last-exchange caption under the app. After each finished change, show
   one short line ("v3 · Added an owner column") just above the bar for about 3.5 s, then fade it out.
2. **One conversation view (points 3, 4):** the separate chat card (`#thread`, `#chatCard`, "More room", minimise)
   and the history panel show the same thing. Keep ONE: the history button in the bar opens the conversation view,
   which grows up out of the bar with the island's Final spring (clip-path from the bar's shape to the panel). Remove
   "More room" and the minimise control. While a job runs, its progress still shows in the bar (as now).
3. **Code and Data split (point 7):** opening and closing slide on the same spring (the split pane's clip or
   transform; the app frame's width change may use one transform-based FLIP). Closing must look as fluid as opening.
4. **Scrollbars (point 8):** hide visible scrollbars in the builder's own scroll areas (panels, conversation view, the
   split pane, version lists): `scrollbar-width: none` and `::-webkit-scrollbar{display:none}`. Show a soft fade at
   the top or bottom edge only while there is more to scroll in that direction (a mask-image toggled by a small
   scroll listener; one shared helper). Not inside the app's sealed frame (Phase 3 owns that).
5. **Connections (point 9):** the per-app "Hourly send limits" list (a number and a Save button for every app) goes
   into one folded row: "Send limits per app (N)". Opening it shows compact rows (app name, number field, saved on
   blur, with a toast). "Local messages" also folds by default, showing its count. Both intro paragraphs go; keep
   one short line where a rule really needs it.
6. **Settings (point 10):** name and Sign out on one line; Appearance as a compact two-option switch; the AI model as
   three one-line rows (notes: "Default. Measured in the test set." / "Fastest and cheapest." / "Most capable. About
   20× Haiku's cost."); usage as one figure, the bar, and one short line, with the tables folded under "Details".
7. **Logo and state (point 16):** remove the "harmony. builder" wordmark text and keep the mark (the brand set will
   replace it later). Replace the frame header's sentences ("Your draft · v2", "Looking at v2 · read-only") with a
   quiet tag on the app pill: `Draft v2`, `Live v3`, or `Viewing v2 (read only)`; the frame header keeps only the
   Arrange control.
8. **Full screen (point 17):** in full-screen preview the island, the bar and the ring are hidden off-screen and slide
   back in, with the island's spring, when the pointer comes within about 24 px of their edge (top for the island,
   bottom for the bar, bottom-right corner for the ring); they slide out again 600 ms after the pointer leaves. Esc
   still exits.
9. **Theme switch (point 18):** switching dark/light cross-fades everything together over about 420 ms: every
   token-driven colour, border, shadow and the background glow (`.bgfx`). Use the View Transitions API
   (`document.startViewTransition`) with a cross-fade, falling back to CSS colour transitions where unsupported. Sealed
   apps already reload with their theme; let that happen inside the transition.
10. **Spacing (point 19):** more space between the island and the app frame (at least 14 px of clear gap under the
    island at rest); less between the app frame's bottom and the bar (the bar sits 12 px under the frame).

## Done means
A final message listing items 1–10, each done or not done (with the reason). Never substitute silently. No commit.
