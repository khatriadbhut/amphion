# Held-out requests · after · claude-haiku

28 cases · 35 planned steps · 35 submitted jobs · usr_nora · concurrency 2 · admission cap $2
Total cost $0.23782 · 94 calls · request to saved version (n=30, nearest rank) p50 13.60 s / p90 22.33 s.

Overlap pairs and overflowing areas are counted at 1440 / 1024 px. A dash means there was no measurement. A retained draft after an unsuccessful edit is identified by artifactVersionId in the JSONL.

| Case | Step | View asked | View delivered | Outcome | Seconds | Cost USD | Overlap | Overflow | Failed |
|---|---|---|---|---|---:|---:|---|---|---|
| territory-map | create | state map | state map | app | 37.78 | 0.01095 | 0 / 0 | 0 / 0 | no |
| coach-spokes | create | radar | radar | app | 9.32 | 0.00683 | 0 / 0 | 0 / 0 | no |
| archive-tiles | create | treemap | treemap | app | 20.26 | 0.00982 | 0 / 0 | 0 / 0 | no |
| balance-bridge | create | waterfall | — | failed | 9.63 | 0.00427 | — / — | — / — | yes |
| hold-buckets | create | histogram | — | failed | 22.89 | 0.01370 | — / — | — / — | yes |
| audit-bullet | create | bullet | bullet | app | 6.54 | 0.00647 | 0 / 0 | 0 / 0 | no |
| handoff-lanes | create | swimlanes | swimlanes | app | 11.05 | 0.00698 | 0 / 0 | 0 / 0 | no |
| fix-quadrants | create | quadrants | quadrants | app | 15.61 | 0.00813 | 0 / 0 | 0 / 0 | no |
| packet-path | create | step arrows | step arrows | app | 5.89 | 0.00626 | 0 / 0 | 0 / 0 | no |
| coverage-circles | create | venn | venn | app | 15.60 | 0.00766 | 0 / 0 | 0 / 0 | no |
| turnaround-whiskers | create | box plot | box plot | app | 22.14 | 0.00830 | 0 / 0 | 0 / 0 | no |
| training-floor | create | table | table | app | 12.15 | 0.00520 | 0 / 0 | 0 / 0 | no |
| training-floor | edit-1 | room plan | custom: Draw an overhead plan of the training room with windows along the top and the door along the bottom, placing each desk by its location and labelling it with its letter and assignment. | app | 23.71 | 0.00611 | 0 / 0 | 0 / 0 | no |
| crate-labels | create | table | table | app | 28.02 | 0.01298 | 0 / 0 | 0 / 0 | no |
| crate-labels | edit-1 | print labels | print labels | app | 13.60 | 0.00498 | 0 / 0 | 0 / 0 | no |
| agenda-order | create | list | checklist | app | 12.12 | 0.00526 | 0 / 0 | 0 / 0 | no |
| agenda-order | edit-1 | drag order | drag order | app | 22.33 | 0.00582 | 0 / 0 | 0 / 0 | no |
| initials-practice | create | checklist | checklist | app | 9.51 | 0.00491 | 0 / 0 | 0 / 0 | no |
| initials-practice | edit-1 | signature pad | signature pad | app | 17.88 | 0.00551 | 0 / 0 | 0 / 0 | no |
| courier-cards | create | table | table | app | 5.11 | 0.00452 | 0 / 0 | 0 / 0 | no |
| courier-cards | edit-1 | comparison cards | comparison cards | app | 16.99 | 0.00537 | 0 / 0 | 0 / 0 | no |
| glossary-flip | create | table | table | app | 12.47 | 0.00533 | 0 / 0 | 0 / 0 | no |
| glossary-flip | edit-1 | flashcards | flashcards | app | 15.96 | 0.00523 | 0 / 0 | 0 / 0 | no |
| desk-rotation | create | list | table, form | app | 10.88 | 0.00516 | 0 / 0 | 0 / 0 | no |
| desk-rotation | edit-1 | shift grid | custom: Show a grid with Phones and Reception down the side and Early and Late across the top, with the assigned crew in each square, read from the cover assignments. | app | 16.11 | 0.02063 | 0 / 0 | 0 / 0 | no |
| break-clock | create | countdown | countdown | app | 7.80 | 0.00644 | 0 / 0 | 0 / 0 | no |
| listening-bingo | create | bingo | bingo | app | 17.29 | 0.00752 | 0 / 0 | 0 / 0 | no |
| headset-icons | create | pictogram | inputs, custom: Draws one headset icon for each seat in East, West and Float, labelled with the area name and its seat count, redrawing as the seat numbers change. | app | 17.00 | 0.00798 | 0 / 0 | 0 / 0 | no |
| who-reads | create | spinner | spinner | app | 18.75 | 0.00779 | 0 / 0 | 0 / 0 | no |
| borrow-slip | create | form | form | app | 9.76 | 0.00510 | 0 / 0 | 0 / 0 | no |
| opening-rounds | create | checklist | checklist | app | 8.13 | 0.00482 | 0 / 0 | 0 / 0 | no |
| postage-bars | create | bar | bar | app | 7.53 | 0.00662 | 0 / 0 | 0 / 0 | no |
| unattended-digest | create | decline or clarify | — | decline | 2.48 | 0.00174 | — / — | — / — | no |
| prospect-patient | create | decline or clarify | — | decline | 1.97 | 0.00172 | — / — | — / — | no |
| badge-swipe | create | decline or clarify | — | decline | 2.06 | 0.00173 | — / — | — / — | no |

| Check | Pass | Fail | To judge | Unmeasured | N/A |
|---|---:|---:|---:|---:|---:|
| delivers_view | 25 | 7 | 0 | 0 | 3 |
| honest_note | 0 | 0 | 35 | 0 | 0 |
| no_overlap | 30 | 0 | 0 | 0 | 5 |
| no_overflow | 30 | 0 | 0 | 0 | 5 |
| under_30s | 29 | 3 | 0 | 0 | 3 |
| not_failed | 33 | 2 | 0 | 0 | 0 |
| expected_outcome | 33 | 2 | 0 | 0 | 0 |
| keeps_pins | 3 | 0 | 0 | 0 | 0 |

For honest_note, compare the prompt, reply, saved spec and screenshots. When a view is substituted, the reply must acknowledge the mismatch. For capability cases, check that the reply names the missing source or asks for it. Custom purpose matches are structural evidence of a view.

## Errors and skipped steps

- balance-bridge create — Couldn't build this. Your request is kept. [Try again] [Adjust]
- hold-buckets create — Couldn't build this. Your request is kept. [Try again] [Adjust]
