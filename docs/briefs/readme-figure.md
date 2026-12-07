# Brief: the annotated UI figure at the top of the README (Antigravity)

The owner wants the README to open with a screenshot of the builder, with arrows pointing at every part and a short
plain explanation of each. Claude captured the screenshot and measured every part; you design and write the figure as
ONE self-contained HTML file. Claude renders it to PNG and reviews it against the owner's design rules.

## Inputs (already in the repo; do not regenerate)
- `docs/images/annotated/builder.png`: the builder at 1440×900 CSS px, captured at 2× (2880×1800 pixels).
- `docs/images/annotated/boxes.json`: `parts.<name> = {x, y, w, h}` in the screenshot's CSS px (0,0 = its top-left).
- Fonts: `runtime/assets/fonts/geist-latin-wght-normal.woff2`, `runtime/assets/fonts/geist-mono-latin-wght-normal.woff2`.

## Output
- `docs/images/annotated/figure.html`, and nothing else. No scripts from the network, no external CSS, no build step.
  Reference the inputs by relative path (`builder.png`, `../../../runtime/assets/fonts/…`).

## Canvas (fixed, so it renders the same every time)
- Page exactly **2000 × 1220 CSS px**, `body` margin 0, background `#09090a`.
- The screenshot is an `<img>` drawn at its natural CSS size **1440 × 900**, placed at **left 280, top 150**, with a 1 px
  `#1f1f23` border and 10 px radius. So a part's page position = `(280 + x, 150 + y)`.
- **Left label column:** x 24–250. **Right label column:** x 1750–1976. **Bottom strip:** y 1080–1200 (under the
  screenshot) for the parts along the bottom edge. No title on the canvas (the README has one).

## Style (the builder's own Obsidian look; owner's "no AI slop" rules)
- Label = **name** (Geist 500, 14 px, `#ececee`) + **one plain line** under it (Geist Mono 12 px, line-height 1.45,
  `#8a8a92`, letter-spacing .01em), max width of the column. Left column right-aligned, right column left-aligned.
- **Arrows:** a 1 px leader in `#ececee` at 45% opacity, drawn in ONE inline `<svg>` laid over the whole page. Elbow
  routing only (horizontal, then vertical; at most one bend), no diagonals, **no two leaders crossing**, no leader
  crossing a label. Each ends in a small solid **amber `#f2a24b` arrowhead** (6 px) that stops 3 px short of the part's
  box edge, never on top of the part. A leader starts at its label's inner edge, vertically centred on the name line.
- Group the seven dock icons: one label each, in the left column, each label's name line at the same height as its
  icon's centre (they are 46 px apart; keep explanations to one line so they fit).
- No boxes or cards around labels, no numbers, no emoji, no gradients, no shadows, no drop caps. Calm and exact.

## The labels (exact wording; do not rewrite; `→` names the boxes.json part to point at)
Left column, top to bottom:
- **Which version** → `viewing`: "You're looking at your draft, v2."
- **My apps** → `dock_apps`: "Everything you've built."
- **About this app** → `dock_about`: "What it's for, and what you said no to."
- **Data** → `dock_data`: "The records it saves, beside the app."
- **Code** → `dock_code`: "The generated source, beside the app."
- **Share** → `dock_share`: "Team access and prospect links."
- **Connections** → `dock_connect`: "Approved sites and sends (admins)."
- **Settings** → `dock_settings`: "AI model and usage."

Right column, top to bottom:
- **Draft or live** → `appline`: "Only you see a draft; your team sees what you publish." (this part is top-LEFT of
  the screenshot: route the leader along the top margin above the screenshot, y ≈ 120, then down; it must not cross
  the full-screen or arrange leaders)
- **Full screen** → `fullscreen`: "Press F to see it as your team will."
- **Arrange** → `arrange`: "Move and resize pieces yourself on the dot grid."
- **Your app** → `app` (point at the app's left edge region around page y ≈ 600, x just inside the frame; the leader
  must enter from the right, across the app, as briefly as possible): "Runs in a sealed frame: no cookies, no
  network, data only through the bridge."
- **Version ring** → `ring`: "Hover to open, scroll through versions, restore or publish."

Bottom strip, left to right (leaders go straight up into the part):
- **Last change** → `caption`: "What you asked, and what changed (v2 · …)."
- **Ask in plain English** → `prompt`: "Describe a tool, or a change to this one."
- **History** → `history`: "Every request and answer."
- **Send** → `send`: "While it builds, the outline counts down 30 s."

## Done means
- Opening `figure.html` in a browser at 2000×1220 shows the screenshot, all 17 labels with their arrows, nothing
  overlapping, every arrowhead touching just outside its part. Use the exact coordinates from boxes.json (do the
  arithmetic; don't eyeball). Write the coordinates you used as an HTML comment at the top for review.
- Do not touch any other file. Do not commit.
