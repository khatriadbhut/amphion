# Versatile requests · after · claude-haiku

22 cases · 33 planned steps · 33 submitted jobs · usr_maya · concurrency 2 · admission cap $0.4
Total cost $0.22972 · 94 calls · request to saved version (n=30, nearest rank) p50 17.39 s / p90 21.90 s.

Overlap pairs and overflowing areas are counted at 1440 / 1024 px. A dash means there was no measurement. A retained draft after an unsuccessful edit is identified by artifactVersionId in the JSONL.

| Case | Step | View asked | View delivered | Outcome | Seconds | Cost USD | Overlap | Overflow | Failed |
|---|---|---|---|---|---:|---:|---|---|---|
| stopped-pie | create | pie | pie | app | 13.20 | 0.00807 | 0 / 0 | 0 / 0 | no |
| source-donut | create | donut | donut | app | 16.45 | 0.00824 | 0 / 0 | 0 / 0 | no |
| intake-funnel | create | funnel | funnel | app | 11.27 | 0.00739 | 0 / 0 | 0 / 0 | no |
| clearance-gauge | create | gauge | gauge | app | 14.50 | 0.00819 | 0 / 0 | 0 / 0 | no |
| fax-calendar | create | calendar | calendar | app | 23.09 | 0.00903 | 0 / 0 | 0 / 0 | no |
| handoff-kanban | create | kanban | custom: Shows demo referrals as cards in three columns, New, Waiting on clinic and Ready, each card showing its demo ticket code. | app | 13.09 | 0.00794 | 0 / 0 | 0 / 0 | no |
| rollout-gantt | create | gantt | gantt | app | 17.39 | 0.00845 | 0 / 0 | 0 / 0 | no |
| channel-stack | create | stacked bar | stacked bar | app | 9.17 | 0.00719 | 0 / 0 | 0 / 0 | no |
| volume-scatter | create | scatter | custom: Plots each demo clinic from the clinics collection as a dot: referrals per day on the x axis, minutes to intake on the y axis, each dot labelled with its clinic letter. | app | 10.66 | 0.00758 | 0 / 0 | 0 / 0 | no |
| clinic-sparklines | create | row sparklines | row sparklines | app | 17.24 | 0.00842 | 0 / 0 | 0 / 0 | no |
| routing-tree | create | hierarchy | — | failed | 23.36 | 0.01154 | — / — | — / — | yes |
| pilot-before-after | create | before/after | before/after | app | 28.36 | 0.01493 | 0 / 0 | 0 / 0 | no |
| pinned-stops | create | list, number | number, table | app | 11.89 | 0.00574 | 0 / 0 | 0 / 0 | no |
| pinned-stops | edit-1 | pie | pie | app | 21.90 | 0.00816 | 0 / 0 | 0 / 0 | no |
| pinned-stops | edit-2 | pie | pie | app | 18.02 | 0.00581 | 0 / 0 | 0 / 0 | no |
| pinned-stops | edit-3 | donut | donut | app | 18.39 | 0.00590 | 0 / 0 | 0 / 0 | no |
| rollout-edits | create | table | table | app | 14.15 | 0.00600 | 0 / 0 | 0 / 0 | no |
| rollout-edits | edit-1 | gantt | custom: Show each launch task as a bar from its start date to its finish date, grouped by clinic, so overlapping dates are easy to see. | app | 18.84 | 0.00603 | 0 / 0 | 0 / 0 | no |
| rollout-edits | edit-2 | kanban | custom: Show each launch task as a card in one column per status (Not started, In progress, Blocked, Done), reading the same rows as the launch tasks table. Each card shows the task, clinic and dates. Read-only: change a status in the table. | app | 18.02 | 0.00579 | 0 / 0 | 0 / 0 | no |
| rollout-edits | edit-3 | hierarchy | hierarchy | app | 18.04 | 0.00610 | 0 / 0 | 0 / 0 | no |
| capacity-edits | create | table | table | app | 19.75 | 0.00656 | 0 / 0 | 0 / 0 | no |
| capacity-edits | edit-1 | calendar | custom: Show one cell per day from the intake log, shaded darker the more referrals were cleared that day, with the count shown in each cell. Days with no entry stay blank. | app | 18.08 | 0.00591 | 0 / 0 | 0 / 0 | no |
| capacity-edits | edit-2 | gauge | gauge | app | 23.34 | 0.00651 | 0 / 0 | 0 / 0 | no |
| capacity-edits | edit-3 | before/after | custom: Show the average intake minutes before Nov 9 and from Nov 9 as two dots joined by a line, computed from the intake log rows split at 2026-11-09, with each average labelled on its dot. | app | 20.68 | 0.00632 | 0 / 0 | 0 / 0 | no |
| three-at-once | create | table | table | app | 19.20 | 0.00650 | 0 / 0 | 0 / 0 | no |
| three-at-once | edit-1 | funnel, stacked bar, scatter | funnel, stacked bar, scatter | app | 19.48 | 0.01068 | 0 / 0 | 0 / 0 | no |
| trend-edit | create | table | table | app | 13.51 | 0.00578 | 0 / 0 | 0 / 0 | no |
| trend-edit | edit-1 | row sparklines | row sparklines | app | 18.20 | 0.00585 | 0 / 0 | 0 / 0 | no |
| weekly-line | create | line | line | app | 5.73 | 0.00489 | 0 / 0 | 0 / 0 | no |
| payer-table | create | table | table | app | 9.03 | 0.00528 | 0 / 0 | 0 / 0 | no |
| hours-calculator | create | calculator | calculator | app | 8.76 | 0.00525 | 0 / 0 | 0 / 0 | no |
| payer-site | create | decline or clarify | — | decline | 2.26 | 0.00185 | — / — | — / — | no |
| live-phone-wait | create | decline or clarify | — | decline | 2.27 | 0.00184 | — / — | — / — | no |

| Check | Pass | Fail | To judge | Unmeasured | N/A |
|---|---:|---:|---:|---:|---:|
| delivers_view | 23 | 8 | 0 | 0 | 2 |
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

- routing-tree create — Couldn't build this. Your request is kept. [Try again] [Adjust]
