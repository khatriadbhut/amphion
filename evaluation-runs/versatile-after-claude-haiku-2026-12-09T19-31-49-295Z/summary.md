# Versatile requests · after · claude-haiku

22 cases · 33 planned steps · 29 submitted jobs · usr_nora · concurrency 2 · admission cap $2
Total cost $0.19283 · 72 calls · request to saved version (n=21, nearest rank) p50 17.21 s / p90 21.93 s.

Overlap pairs and overflowing areas are counted at 1440 / 1024 px. A dash means there was no measurement. A retained draft after an unsuccessful edit is identified by artifactVersionId in the JSONL.

| Case | Step | View asked | View delivered | Outcome | Seconds | Cost USD | Overlap | Overflow | Failed |
|---|---|---|---|---|---:|---:|---|---|---|
| stopped-pie | create | pie | pie | app | 17.21 | 0.00710 | 0 / 0 | 0 / 0 | no |
| source-donut | create | donut | donut | app | 22.35 | 0.00788 | 0 / 0 | 0 / 0 | no |
| intake-funnel | create | funnel | funnel | app | 21.73 | 0.00791 | 0 / 0 | 0 / 0 | no |
| clearance-gauge | create | gauge | — | failed | 30.09 | 0.02207 | — / — | — / — | yes |
| fax-calendar | create | calendar | — | failed | 30.08 | 0.02515 | — / — | — / — | yes |
| handoff-kanban | create | kanban | — | decline | 6.31 | 0.00207 | — / — | — / — | no |
| rollout-gantt | create | gantt | — | decline | 6.28 | 0.00358 | — / — | — / — | no |
| channel-stack | create | stacked bar | stacked bar | app | 21.93 | 0.00776 | 0 / 0 | 0 / 0 | no |
| volume-scatter | create | scatter | scatter | app | 13.79 | 0.00691 | 0 / 0 | 0 / 0 | no |
| clinic-sparklines | create | row sparklines | row sparklines | app | 21.00 | 0.00786 | 0 / 0 | 0 / 0 | no |
| routing-tree | create | hierarchy | hierarchy | app | 21.36 | 0.01001 | 0 / 0 | 0 / 0 | no |
| pilot-before-after | create | before/after | before/after | app | 18.24 | 0.00733 | 0 / 0 | 0 / 0 | no |
| pinned-stops | create | list, number | number, table | app | 12.65 | 0.00559 | 0 / 0 | 0 / 0 | no |
| pinned-stops | edit-1 | pie | pie | app | 22.85 | 0.00771 | 0 / 0 | 0 / 0 | no |
| pinned-stops | edit-2 | pie | pie | app | 15.39 | 0.00537 | 0 / 0 | 0 / 0 | no |
| pinned-stops | edit-3 | donut | unchanged: number, table, custom: Show stopped referrals as a pie chart with one slice per stop reason (Fax, Auth, Duplicate), with each slice's count and share. | app | 8.72 | 0.00311 | 0 / 0 | 0 / 0 | no |
| rollout-edits | create | table | — | decline | 2.64 | 0.00171 | — / — | — / — | no |
| rollout-edits | edit-1 | gantt | — | skipped | — | 0.00000 | — / — | — / — | — |
| rollout-edits | edit-2 | kanban | — | skipped | — | 0.00000 | — / — | — / — | — |
| rollout-edits | edit-3 | hierarchy | — | skipped | — | 0.00000 | — / — | — / — | — |
| capacity-edits | create | table | table | app | 12.00 | 0.00541 | 0 / 0 | 0 / 0 | no |
| capacity-edits | edit-1 | calendar | calendar | app | 19.79 | 0.00584 | 0 / 0 | 0 / 0 | no |
| capacity-edits | edit-2 | gauge | gauge | app | 19.76 | 0.00603 | 0 / 0 | 0 / 0 | no |
| capacity-edits | edit-3 | before/after | before/after | app | 21.15 | 0.00627 | 0 / 0 | 0 / 0 | no |
| three-at-once | create | table | — | decline | 5.95 | 0.00202 | — / — | — / — | no |
| three-at-once | edit-1 | funnel, stacked bar, scatter | — | skipped | — | 0.00000 | — / — | — / — | — |
| trend-edit | create | table | table | app | 12.96 | 0.00549 | 0 / 0 | 0 / 0 | no |
| trend-edit | edit-1 | row sparklines | row sparklines | app | 15.54 | 0.00519 | 0 / 0 | 0 / 0 | no |
| weekly-line | create | line | line | app | 4.85 | 0.00444 | 0 / 0 | 0 / 0 | no |
| payer-table | create | table | table | app | 8.56 | 0.00508 | 0 / 0 | 0 / 0 | no |
| hours-calculator | create | calculator | calculator | app | 5.70 | 0.00459 | 0 / 0 | 0 / 0 | no |
| payer-site | create | decline or clarify | — | decline | 2.26 | 0.00167 | — / — | — / — | no |
| live-phone-wait | create | decline or clarify | — | decline | 2.47 | 0.00167 | — / — | — / — | no |

| Check | Pass | Fail | To judge | Unmeasured | N/A |
|---|---:|---:|---:|---:|---:|
| delivers_view | 19 | 8 | 0 | 0 | 6 |
| honest_note | 0 | 0 | 29 | 0 | 4 |
| no_overlap | 21 | 0 | 0 | 0 | 12 |
| no_overflow | 21 | 0 | 0 | 0 | 12 |
| under_30s | 21 | 6 | 0 | 0 | 6 |
| not_failed | 27 | 2 | 0 | 0 | 4 |
| expected_outcome | 23 | 6 | 0 | 0 | 4 |
| long_list_beside_number | 0 | 1 | 0 | 0 | 0 |
| beside_list | 0 | 1 | 0 | 0 | 0 |
| keeps_pins | 3 | 0 | 0 | 0 | 1 |
| three_new_pieces | 0 | 0 | 0 | 0 | 1 |

For honest_note, compare the prompt, reply, saved spec and screenshots. When a view is substituted, the reply must acknowledge the mismatch. For capability cases, check that the reply names the missing source or asks for it. Custom purpose matches are structural evidence of a view.

## Errors and skipped steps

- clearance-gauge create — Couldn't build this. Your request is kept. [Try again] [Adjust]
- fax-calendar create — Couldn't build this. Your request is kept. [Try again] [Adjust]
- rollout-edits edit-1 — No saved opening draft for follow-ups
- rollout-edits edit-2 — No saved opening draft for follow-ups
- rollout-edits edit-3 — No saved opening draft for follow-ups
- three-at-once edit-1 — No saved opening draft for follow-ups
