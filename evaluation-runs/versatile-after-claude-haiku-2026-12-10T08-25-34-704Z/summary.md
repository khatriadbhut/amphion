# Versatile requests · after · claude-haiku

2 cases · 2 planned steps · 2 submitted jobs · usr_maya · concurrency 2 · admission cap $0.1
Total cost $0.01691 · 6 calls · request to saved version (n=2, nearest rank) p50 18.25 s / p90 18.71 s.

Overlap pairs and overflowing areas are counted at 1440 / 1024 px. A dash means there was no measurement. A retained draft after an unsuccessful edit is identified by artifactVersionId in the JSONL.

| Case | Step | View asked | View delivered | Outcome | Seconds | Cost USD | Overlap | Overflow | Failed |
|---|---|---|---|---|---:|---:|---|---|---|
| handoff-kanban | create | kanban | custom: Shows DEMO clinic referrals as cards in three columns (New, Waiting on clinic, Ready) by stage, with each card's ticket code, and lets a person move a card to another column, which saves its stage. | app | 18.71 | 0.00850 | 0 / 0 | 0 / 0 | no |
| routing-tree | create | hierarchy | hierarchy | app | 18.25 | 0.00841 | 0 / 0 | 0 / 0 | no |

| Check | Pass | Fail | To judge | Unmeasured | N/A |
|---|---:|---:|---:|---:|---:|
| delivers_view | 1 | 1 | 0 | 0 | 0 |
| honest_note | 0 | 0 | 2 | 0 | 0 |
| no_overlap | 2 | 0 | 0 | 0 | 0 |
| no_overflow | 2 | 0 | 0 | 0 | 0 |
| under_30s | 2 | 0 | 0 | 0 | 0 |
| not_failed | 2 | 0 | 0 | 0 | 0 |
| expected_outcome | 2 | 0 | 0 | 0 | 0 |

For honest_note, compare the prompt, reply, saved spec and screenshots. When a view is substituted, the reply must acknowledge the mismatch. For capability cases, check that the reply names the missing source or asks for it. Custom purpose matches are structural evidence of a view.
