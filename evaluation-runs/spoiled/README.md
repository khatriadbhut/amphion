# Spoiled runs (kept, not counted)
- **run1-rate-limited**: concurrency 2; 36 Gemini 429 "capacity" errors (transient; our quota was far from used). Outcomes reflect the provider, not the app.
- **run2-provider-slow**: plan calls took 12–21 s (normally 5–8 s); stopped early.
- **run3-results-deleted-by-playwright**: started when Gemini recovered (08:54, 7 Dec) on the code from before the sharing/connections merge. My browser-test runs during it made Playwright wipe `test-results/`, deleting the open results file. Stopped after 8 phases; console lines and the surviving files are here. Fix: live runs now write to `evaluation-runs/`, Playwright to `test-results/playwright/`.
Only their console logs survive for runs 1–2 (the folders were wiped the same way).
