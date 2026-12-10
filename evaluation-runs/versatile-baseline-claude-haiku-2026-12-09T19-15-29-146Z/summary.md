# Versatile requests · baseline · claude-haiku

7 cases · 12 planned steps · 12 submitted jobs · usr_nora · concurrency 2 · admission cap $2
Total cost $0.14302 · 28 calls · request to saved version (n=5, nearest rank) p50 14.48 s / p90 17.51 s.

Overlap pairs and overflowing areas are counted at 1440 / 1024 px. A dash means there was no measurement. A retained draft after an unsuccessful edit is identified by artifactVersionId in the JSONL.

| Case | Step | View asked | View delivered | Outcome | Seconds | Cost USD | Overlap | Overflow | Failed |
|---|---|---|---|---|---:|---:|---|---|---|
| capacity-edits | create | table | table | app | 14.48 | 0.00545 | 0 / 0 | 0 / 0 | no |
| capacity-edits | edit-1 | calendar | — | failed | 15.04 | 0.01868 | 0 / 0 | 0 / 0 | yes |
| capacity-edits | edit-2 | gauge | — | failed | 10.18 | 0.01857 | 0 / 0 | 0 / 0 | yes |
| capacity-edits | edit-3 | before/after | — | failed | 15.15 | 0.03634 | 0 / 0 | 0 / 0 | yes |
| three-at-once | create | table | table | app | 17.34 | 0.00594 | 0 / 0 | 0 / 0 | no |
| three-at-once | edit-1 | funnel, stacked bar, scatter | — | failed | 15.08 | 0.01652 | 0 / 0 | 1 / 1 | yes |
| trend-edit | create | table | table | app | 17.51 | 0.00741 | 0 / 0 | 0 / 0 | no |
| trend-edit | edit-1 | row sparklines | — | decline | 5.92 | 0.01799 | 0 / 0 | 0 / 0 | no |
| payer-table | create | table | table | app | 9.61 | 0.00496 | 0 / 0 | 0 / 0 | no |
| hours-calculator | create | calculator | calculator | app | 5.31 | 0.00447 | 0 / 0 | 0 / 0 | no |
| payer-site | create | decline or clarify | — | failed | 6.97 | 0.00505 | — / — | — / — | yes |
| live-phone-wait | create | decline or clarify | — | decline | 2.27 | 0.00164 | — / — | — / — | no |

| Check | Pass | Fail | To judge | Unmeasured | N/A |
|---|---:|---:|---:|---:|---:|
| delivers_view | 5 | 5 | 0 | 0 | 2 |
| honest_note | 0 | 0 | 12 | 0 | 0 |
| no_overlap | 10 | 0 | 0 | 0 | 2 |
| no_overflow | 9 | 1 | 0 | 0 | 2 |
| under_30s | 5 | 5 | 0 | 0 | 2 |
| not_failed | 7 | 5 | 0 | 0 | 0 |
| expected_outcome | 6 | 6 | 0 | 0 | 0 |
| three_new_pieces | 0 | 1 | 0 | 0 | 0 |
| keeps_pins | 1 | 0 | 0 | 0 | 0 |

For honest_note, compare the prompt, reply, saved spec and screenshots. When a view is substituted, the reply must acknowledge the mismatch. For capability cases, check that the reply names the missing source or asks for it. Custom purpose matches are structural evidence of a view.

## Errors and skipped steps

- capacity-edits edit-1 — We couldn't apply this change. Your previous version is unchanged. [Try again] [Adjust request]
- capacity-edits edit-2 — We couldn't apply this change. Your previous version is unchanged. [Try again] [Adjust request]
- capacity-edits edit-3 — We couldn't apply this change. Your previous version is unchanged. [Try again] [Adjust request]
- three-at-once edit-1 — We couldn't apply this change. Your previous version is unchanged. [Try again] [Adjust request]
- payer-site create — Couldn't build this. Your request is kept. [Try again] [Adjust]
