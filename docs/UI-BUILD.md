# UI build list (Claude codes the UI; started 2026-12-07)
The owner: "now it's time for you to code since it's the UI part … the grid and the dots and everything we decided in
the design isn't implemented as we discussed; reread and start building the whole app one by one."
Each item: built by Claude, checked side by side against the decision/reference at real size, then the next one.

1. [x] Version ring: smaller when open (owner: "gets too big when you hover").
2. [ ] Obsidian match — the checklist in docs/briefs/obsidian-match.md (fonts, glow, two-line caption, send button,
       dark apps = flat Obsidian surface with hairlines).
3. [ ] The real dot grid: main dots at cell corners of the 12 square columns (greyed), under every app; finer dots only
       when needed (item 5).
4. [ ] Arrange mode: drag move + resize handles on the dots; no push (occupied → refuse with a worded hint + swap offer
       for a single blocker); size shown while dragging; undo per gesture (~50); keyboard placement; ~0.2 s
       interruptible animation (reduced motion respected); multi-select move; save = version "Rearranged by hand";
       broken layouts allowed while editing, save blocked.
5. [ ] "Fit here": pause over a gap that only fits with finer placement → ghost + "Fit here" + only that gap's fine
       dots; Alt / "Fine placement" toggle = fine dots everywhere.
6. [ ] Draw-area gesture: "Draw new position" — pick a piece, draw an area on the dots, the piece squeezes into it;
       click-two-corners and keyboard alternatives; generous snapping; size shown.
7. [ ] Sections (make, move, shrink/grow, collapse, empty-section rules), align / equal widths / distribute, spacing
       presets, Tidy up (preview + one-step undo), adding at the top with Undo, sticky bars, fill remaining height.
8. [ ] Dock: smooth magnification (design-library dock-magnification-spring); panels redesigned (owner picks A/B/C).
