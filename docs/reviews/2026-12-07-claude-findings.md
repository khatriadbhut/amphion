# Claude's findings (Part B: judge each one)

1. **Code/Data split breaks the app's layout.** With the split open the app is ~700 px wide but keeps two columns
   (schedule 8/12 + blockers 4/12); "Active blockers" squeezes until text breaks word by word (6-data, 7-code). Fix:
   the kit stacks pieces into one column below a container width. Also the Data table is cut off on the right with no
   visible scroll cue (6-data).
2. **My apps is flooded with test-run apps** ("BAA tracker" ×2, "Payer portal logins" ×2… from measured runs saved
   under real people) (2-myapps). Fix: tag apps made by the evaluation runner and hide them like lab apps. Dates show
   "12/7/2026"; the rest of the UI would say "7 Dec".
3. **Settings → Usage table is cramped**: headers run together ("CallsChargedTypical"), names and "122 failed" wrap
   (1-settings). Fix: one line per model + a mono line of numbers.
4. **Connections uses a default blue OS checkbox** for "Sends enabled" (4-connections). Fix: a toggle in the builder's
   style.
5. **Arrange → Done says "Saved the arrangement." when nothing moved**, and the Arrange button loses its icon/style
   after Done (8-arrange vs 9-ring).
6. **The version-ring card covers part of the app** (Active blockers) while open (9-ring); rule 8 says nothing covers
   the app; it's brief and hover-only.
7. Non-UI: stop probing the down provider (failed probes are booked at worst case); run the attack set; re-run the
   browser tests after the theme change; consider Claude Haiku 5.5 as the default model (measured 86% vs 50% of
   tuning new apps, 11–14 s vs 23 s, ~1/10 the cost; Gemini was degraded that day).
