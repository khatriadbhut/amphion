# Brief: the kit's dark colour set (Antigravity)
Decision (docs/DECISIONS.md, last entries): the builder is "Obsidian" (one near-black surface) and generated apps
render DARK inside it. Apps opened on their own stay light. You add the dark set; nothing else changes.

1. `runtime/kit/kit.css`: add `html[data-theme='dark'] { … }` redefining EVERY token in `:root` for dark:
   page #0b0b0c, piece #121214, well #18181b, ring rgba(255,255,255,.07), rule #222226, ink #ececee,
   text #c4c5c9, muted #8a8c93, field-edge rgba(255,255,255,.22), accent #8ea2ff, hover #18181b,
   overdue-wash rgba(229,72,77,.10); status dots lifted for dark: done #4cc38a, waiting #f0a43a,
   blocked #ff6b6b, info #8ea2ff, neutral #7a7d84. Also `color-scheme: dark` there (native inputs).
2. Replace every hard-coded colour outside the token blocks in `kit.css`, `runtime/kit/index.tsx` and
   `runtime/kit/spec-app.tsx` (charts, bars, shadows, the dot-grid background, pills, skeleton pulse, the hero
   piece's long shadow, the overdue row wash) with tokens, adding new tokens to BOTH sets where needed
   (e.g. --chart-line, --chart-area, --chart-grid, --grid-dot, --hero-shadow). Light must look exactly as before.
3. `server/apps/host.ts`: the frame shell sets `<html data-theme="dark">` when the frame URL has `?theme=dark`
   (accept only `light` or `dark`; anything else = light). Don't change CSP or anything else in host.ts.
4. Do NOT edit `client/lab/sealed.ts`, `server/harness/*`, tests or package files (another agent is working there).
Keep changes minimal. When done, list every file you changed and every colour you couldn't tokenize.
