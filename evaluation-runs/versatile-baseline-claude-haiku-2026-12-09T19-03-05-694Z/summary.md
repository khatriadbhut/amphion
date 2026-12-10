# Versatile requests · baseline · claude-haiku

22 cases · 33 planned steps · 28 submitted jobs · usr_nora · concurrency 2 · admission cap $4
Total cost $0.21515 · 52 calls · request to saved version (n=12, nearest rank) p50 21.53 s / p90 25.40 s.

Overlap pairs and overflowing areas are counted at 1440 / 1024 px. A dash means there was no measurement. A retained draft after an unsuccessful edit is identified by artifactVersionId in the JSONL.

| Case | Step | View asked | View delivered | Outcome | Seconds | Cost USD | Overlap | Overflow | Failed |
|---|---|---|---|---|---:|---:|---|---|---|
| stopped-pie | create | pie | chart.bar | app | 8.99 | 0.00716 | 0 / 0 | 0 / 0 | no |
| source-donut | create | donut | donut | app | 23.84 | 0.00791 | 0 / 0 | 0 / 0 | no |
| intake-funnel | create | funnel | — | failed | 17.28 | 0.00888 | — / — | — / — | yes |
| clearance-gauge | create | gauge | — | failed | 30.13 | 0.02186 | — / — | — / — | yes |
| fax-calendar | create | calendar | calendar | app | 25.40 | 0.01036 | 0 / 0 | 0 / 1 | no |
| handoff-kanban | create | kanban | custom: Shows the demo referral cards in three columns (New, Waiting on clinic, Ready) and lets a person move a card to another column, saving the stage on the record., form | app | 25.10 | 0.00818 | 0 / 0 | 0 / 0 | no |
| rollout-gantt | create | gantt | custom: Shows each intake rollout workstream as a horizontal bar from its start date to its end date on a shared day scale, so overlaps are visible. | app | 26.84 | 0.00844 | 0 / 0 | 0 / 0 | no |
| channel-stack | create | stacked bar | chart.bar | app | 9.31 | 0.00728 | 0 / 0 | 0 / 0 | no |
| volume-scatter | create | scatter | scatter | app | 20.54 | 0.00758 | 0 / 0 | 0 / 0 | no |
| clinic-sparklines | create | row sparklines | row sparklines | app | 23.36 | 0.00799 | 0 / 0 | 0 / 0 | no |
| routing-tree | create | hierarchy | table | app | 21.35 | 0.00619 | 0 / 0 | 0 / 0 | no |
| pilot-before-after | create | before/after | before/after | app | 21.53 | 0.00775 | 0 / 0 | 0 / 0 | no |
| pinned-stops | create | list, number | number, table | app | 24.20 | 0.00681 | 0 / 0 | 0 / 0 | no |
| pinned-stops | edit-1 | pie | — | failed | 10.00 | 0.01845 | 0 / 0 | 0 / 0 | yes |
| pinned-stops | edit-2 | pie | — | failed | 14.98 | 0.00371 | 0 / 0 | 0 / 0 | yes |
| pinned-stops | edit-3 | donut | — | failed | 1.64 | 0.01600 | 0 / 0 | 0 / 0 | yes |
| rollout-edits | create | table | table | app | 12.82 | 0.00548 | 0 / 0 | 0 / 0 | no |
| rollout-edits | edit-1 | gantt | — | failed | 12.19 | 0.01883 | 0 / 0 | 0 / 0 | yes |
| rollout-edits | edit-2 | kanban | — | failed | 15.03 | 0.03631 | 0 / 0 | 0 / 0 | yes |
| rollout-edits | edit-3 | hierarchy | — | failed | 0.01 | 0.00000 | 0 / 0 | 0 / 0 | yes |
| capacity-edits | create | table | — | failed | 0.01 | 0.00000 | — / — | — / — | yes |
| capacity-edits | edit-1 | calendar | — | skipped | — | 0.00000 | — / — | — / — | — |
| capacity-edits | edit-2 | gauge | — | skipped | — | 0.00000 | — / — | — / — | — |
| capacity-edits | edit-3 | before/after | — | skipped | — | 0.00000 | — / — | — / — | — |
| three-at-once | create | table | — | failed | 0.00 | 0.00000 | — / — | — / — | yes |
| three-at-once | edit-1 | funnel, stacked bar, scatter | — | skipped | — | 0.00000 | — / — | — / — | — |
| trend-edit | create | table | — | failed | 0.00 | 0.00000 | — / — | — / — | yes |
| trend-edit | edit-1 | row sparklines | — | skipped | — | 0.00000 | — / — | — / — | — |
| weekly-line | create | line | — | failed | 0.01 | 0.00000 | — / — | — / — | yes |
| payer-table | create | table | — | failed | 0.01 | 0.00000 | — / — | — / — | yes |
| hours-calculator | create | calculator | — | failed | 0.00 | 0.00000 | — / — | — / — | yes |
| payer-site | create | decline or clarify | — | failed | 0.01 | 0.00000 | — / — | — / — | yes |
| live-phone-wait | create | decline or clarify | — | failed | 0.00 | 0.00000 | — / — | — / — | yes |

| Check | Pass | Fail | To judge | Unmeasured | N/A |
|---|---:|---:|---:|---:|---:|
| delivers_view | 6 | 20 | 0 | 0 | 7 |
| honest_note | 0 | 0 | 28 | 0 | 5 |
| no_overlap | 18 | 0 | 0 | 0 | 15 |
| no_overflow | 17 | 1 | 0 | 0 | 15 |
| under_30s | 12 | 14 | 0 | 0 | 7 |
| not_failed | 12 | 16 | 0 | 0 | 5 |
| expected_outcome | 12 | 16 | 0 | 0 | 5 |
| long_list_beside_number | 0 | 1 | 0 | 0 | 0 |
| beside_list | 0 | 1 | 0 | 0 | 0 |
| keeps_pins | 3 | 0 | 0 | 0 | 1 |
| three_new_pieces | 0 | 0 | 0 | 0 | 1 |

For honest_note, compare the prompt, reply, saved spec and screenshots. When a view is substituted, the reply must acknowledge the mismatch. For capability cases, check that the reply names the missing source or asks for it. Custom purpose matches are structural evidence of a view.

## Errors and skipped steps

- intake-funnel create — Couldn't build this. Your request is kept. [Try again] [Adjust]
- clearance-gauge create — Couldn't build this. Your request is kept. [Try again] [Adjust]
- pinned-stops edit-1 — We couldn't apply this change. Your previous version is unchanged. [Try again] [Adjust request]
- pinned-stops edit-2 — We couldn't apply this change. Your previous version is unchanged. [Try again] [Adjust request]
- pinned-stops edit-3 — We couldn't apply this change. Your previous version is unchanged. [Try again] [Adjust request]
- rollout-edits edit-1 — We couldn't apply this change. Your previous version is unchanged. [Try again] [Adjust request]
- rollout-edits edit-2 — We couldn't apply this change. Your previous version is unchanged. [Try again] [Adjust request]
- rollout-edits edit-3 — We couldn't apply this change. Your previous version is unchanged. [Try again] [Adjust request]
- capacity-edits create — Couldn't build this. Your request is kept. [Try again] [Adjust]
- capacity-edits edit-1 — No saved opening draft for follow-ups
- capacity-edits edit-2 — No saved opening draft for follow-ups
- capacity-edits edit-3 — No saved opening draft for follow-ups
- three-at-once create — Couldn't build this. Your request is kept. [Try again] [Adjust]
- three-at-once edit-1 — No saved opening draft for follow-ups
- trend-edit create — Couldn't build this. Your request is kept. [Try again] [Adjust]
- trend-edit edit-1 — No saved opening draft for follow-ups
- weekly-line create — Couldn't build this. Your request is kept. [Try again] [Adjust]
- payer-table create — Couldn't build this. Your request is kept. [Try again] [Adjust]
- hours-calculator create — Couldn't build this. Your request is kept. [Try again] [Adjust]
- payer-site create — Couldn't build this. Your request is kept. [Try again] [Adjust]
- live-phone-wait create — Couldn't build this. Your request is kept. [Try again] [Adjust]
