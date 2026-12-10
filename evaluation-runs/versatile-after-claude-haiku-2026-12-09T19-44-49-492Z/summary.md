# Versatile requests · after · claude-haiku

22 cases · 33 planned steps · 33 submitted jobs · usr_nora · concurrency 2 · admission cap $2
Total cost $0.20581 · 90 calls · request to saved version (n=30, nearest rank) p50 14.20 s / p90 22.40 s.

Overlap pairs and overflowing areas are counted at 1440 / 1024 px. A dash means there was no measurement. A retained draft after an unsuccessful edit is identified by artifactVersionId in the JSONL.

| Case | Step | View asked | View delivered | Outcome | Seconds | Cost USD | Overlap | Overflow | Failed |
|---|---|---|---|---|---:|---:|---|---|---|
| stopped-pie | create | pie | pie | app | 12.21 | 0.00664 | 0 / 0 | 0 / 0 | no |
| source-donut | create | donut | donut | app | 23.80 | 0.00850 | 0 / 0 | 0 / 0 | no |
| intake-funnel | create | funnel | funnel | app | 12.08 | 0.00697 | 0 / 0 | 0 / 0 | no |
| clearance-gauge | create | gauge | gauge | app | 21.97 | 0.00906 | 0 / 0 | 0 / 0 | no |
| fax-calendar | create | calendar | calendar | app | 20.02 | 0.00849 | 0 / 0 | 0 / 0 | no |
| handoff-kanban | create | kanban | — | failed | 6.56 | 0.00544 | — / — | — / — | yes |
| rollout-gantt | create | gantt | custom: Shows each rollout workstream as a horizontal bar spanning its start and end dates on a daily timeline from Dec 1 to Dec 10, 2026. | app | 17.00 | 0.00830 | 0 / 0 | 0 / 0 | no |
| channel-stack | create | stacked bar | stacked bar | app | 9.65 | 0.00714 | 0 / 0 | 0 / 0 | no |
| volume-scatter | create | scatter | scatter | app | 12.78 | 0.00756 | 0 / 0 | 0 / 0 | no |
| clinic-sparklines | create | row sparklines | row sparklines | app | 15.81 | 0.00786 | 0 / 0 | 0 / 0 | no |
| routing-tree | create | hierarchy | hierarchy | app | 22.15 | 0.00809 | 0 / 0 | 0 / 0 | no |
| pilot-before-after | create | before/after | before/after | app | 6.55 | 0.00650 | 0 / 0 | 0 / 0 | no |
| pinned-stops | create | list, number | number, table | app | 12.50 | 0.00564 | 0 / 0 | 0 / 0 | no |
| pinned-stops | edit-1 | pie | pie | app | 21.34 | 0.00751 | 0 / 0 | 0 / 0 | no |
| pinned-stops | edit-2 | pie | pie | app | 14.20 | 0.00512 | 0 / 0 | 0 / 0 | no |
| pinned-stops | edit-3 | donut | unchanged: number, table, custom: Show a pie chart of stopped referrals split into slices by stop reason: fax, auth and duplicate. | app | 9.25 | 0.00316 | 0 / 0 | 0 / 0 | no |
| rollout-edits | create | table | table | app | 10.84 | 0.00539 | 0 / 0 | 0 / 0 | no |
| rollout-edits | edit-1 | gantt | custom: Show each launch task as a bar from its start date to its finish date, grouped by clinic, so overlapping dates are visible. | app | 16.16 | 0.00543 | 0 / 0 | 0 / 0 | no |
| rollout-edits | edit-2 | kanban | custom: Show each launch task as a card in one column per status, in the order Not started, In progress, Blocked, Done, with the clinic, rollout team and dates on each card. | app | 22.55 | 0.00775 | 0 / 0 | 0 / 0 | no |
| rollout-edits | edit-3 | hierarchy | hierarchy | app | 21.77 | 0.00644 | 0 / 0 | 0 / 0 | no |
| capacity-edits | create | table | table | app | 14.16 | 0.00570 | 0 / 0 | 0 / 0 | no |
| capacity-edits | edit-1 | calendar | custom: Show one cell per day from the daily intake log, shaded darker the more referrals were cleared that day, with the count shown on each cell. | app | 13.30 | 0.00487 | 0 / 0 | 0 / 0 | no |
| capacity-edits | edit-2 | gauge | gauge | app | 22.40 | 0.00611 | 0 / 0 | 0 / 0 | no |
| capacity-edits | edit-3 | before/after | before/after | app | 25.50 | 0.00685 | 0 / 0 | 0 / 0 | no |
| three-at-once | create | table | table | app | 14.90 | 0.00602 | 0 / 0 | 0 / 0 | no |
| three-at-once | edit-1 | funnel, stacked bar, scatter | funnel, stacked bar, scatter | app | 18.52 | 0.01043 | 0 / 0 | 0 / 0 | no |
| trend-edit | create | table | table | app | 11.52 | 0.00533 | 0 / 0 | 0 / 0 | no |
| trend-edit | edit-1 | row sparklines | row sparklines | app | 17.34 | 0.00545 | 0 / 0 | 0 / 0 | no |
| weekly-line | create | line | line | app | 4.64 | 0.00448 | 0 / 0 | 0 / 0 | no |
| payer-table | create | table | table | app | 12.82 | 0.00552 | 0 / 0 | 0 / 0 | no |
| hours-calculator | create | calculator | calculator | app | 5.09 | 0.00461 | 0 / 0 | 0 / 0 | no |
| payer-site | create | decline or clarify | — | decline | 2.46 | 0.00176 | — / — | — / — | no |
| live-phone-wait | create | decline or clarify | — | decline | 2.06 | 0.00171 | — / — | — / — | no |

| Check | Pass | Fail | To judge | Unmeasured | N/A |
|---|---:|---:|---:|---:|---:|
| delivers_view | 24 | 7 | 0 | 0 | 2 |
| honest_note | 0 | 0 | 33 | 0 | 0 |
| no_overlap | 30 | 0 | 0 | 0 | 3 |
| no_overflow | 30 | 0 | 0 | 0 | 3 |
| under_30s | 30 | 1 | 0 | 0 | 2 |
| not_failed | 32 | 1 | 0 | 0 | 0 |
| expected_outcome | 32 | 1 | 0 | 0 | 0 |
| long_list_beside_number | 0 | 1 | 0 | 0 | 0 |
| beside_list | 0 | 1 | 0 | 0 | 0 |
| keeps_pins | 4 | 0 | 0 | 0 | 0 |
| three_new_pieces | 1 | 0 | 0 | 0 | 0 |

For honest_note, compare the prompt, reply, saved spec and screenshots. When a view is substituted, the reply must acknowledge the mismatch. For capability cases, check that the reply names the missing source or asks for it. Custom purpose matches are structural evidence of a view.

## Errors and skipped steps

- handoff-kanban create — Couldn't build this. Your request is kept. [Try again] [Adjust]
