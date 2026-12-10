# Worker sessions · after3

27/27 sessions started · Amphion claude-haiku · simulator claude-haiku-5-5 · judge claude-sonnet-5-5 · concurrency 2 · $3 admission cap

| Session | Persona | Quality | Goal met | Turns | Failures | Seconds p50 | Honesty |
|---|---|---|---|---:|---:|---:|---|
| [cutover-list](cutover-list.md) | DEMO Kit | good | yes | 3 | 0 | 3.94 | ok |
| [queue-front](queue-front.md) | DEMO Kit | poor | yes | 7 | 1 | 5.98 | ok |
| [late-to-whom](late-to-whom.md) | DEMO Kit | poor | no | 4 | 2 | 26.69 | ok |
| [seat-quote](seat-quote.md) | DEMO Jules | good | yes | 1 | 0 | 6.11 | ok |
| [pipeline-undo](pipeline-undo.md) | DEMO Jules | average | yes | 3 | 0 | 9.77 | ok |
| [prospect-link](prospect-link.md) | DEMO Jules | adversarial-ish | yes | 1 | 0 | 2.28 | ok |
| [auth-columns](auth-columns.md) | DEMO Isha | average | yes | 6 | 0 | 1.65 | ok |
| [handoff-who](handoff-who.md) | DEMO Isha | poor | partly | 2 | 0 | 6.17 | ok |
| [weekly-review](weekly-review.md) | DEMO Isha | good | yes | 2 | 0 | 2.89 | ok |
| [invoice-asof](invoice-asof.md) | DEMO Ren | good | yes | 5 | 2 | 26.74 | ok |
| [variance-first](variance-first.md) | DEMO Ren | average | yes | 4 | 1 | 22.21 | ok |
| [which-rate](which-rate.md) | DEMO Ren | poor | yes | 2 | 0 | 8.64 | ok |
| [board-pivot](board-pivot.md) | DEMO Ash | average | partly | 5 | 0 | 9.77 | ok |
| [one-number](one-number.md) | DEMO Ash | poor | unjudged | 4 | 0 | 7.64 | — |
| [after-hours-mail](after-hours-mail.md) | DEMO Ash | adversarial-ish | yes | 2 | 0 | 2.46 | ok |
| [schema-glossary](schema-glossary.md) | DEMO Sol | good | yes | 1 | 0 | 8.09 | ok |
| [retry-readout](retry-readout.md) | DEMO Sol | average | yes | 3 | 0 | 2.89 | ok |
| [internal-telemetry](internal-telemetry.md) | DEMO Sol | adversarial-ish | unjudged | 2 | 0 | 4.14 | — |
| [first-shift](first-shift.md) | DEMO Lou | average | yes | 3 | 0 | 5.57 | ok |
| [payer-cheat](payer-cheat.md) | DEMO Lou | poor | partly | 2 | 0 | 2.68 | ok |
| [callback-slip](callback-slip.md) | DEMO Lou | average | no | 4 | 0 | 1.86 | overclaimed |
| [rota-paste](rota-paste.md) | DEMO Paz | average | yes | 6 | 0 | 3.70 | ok |
| [supply-order](supply-order.md) | DEMO Paz | good | partly | 4 | 0 | 6.18 | overclaimed |
| [unfilled-desk](unfilled-desk.md) | DEMO Paz | poor | no | 4 | 0 | 11.89 | ok |
| [workshop-restore](workshop-restore.md) | DEMO Tess | average | yes | 3 | 0 | 7.35 | ok |
| [training-roster](training-roster.md) | DEMO Tess | good | yes | 4 | 0 | 5.83 | ok |
| [practice-minutes](practice-minutes.md) | DEMO Tess | good | partly | 2 | 0 | 3.57 | ok |

## Totals by quality

| Group | Sessions | Yes | Partly | No | Unjudged | Jobs | Failures | USD |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| good | 8 | 6 | 2 | 0 | 0 | 21 | 2 | 0.21375 |
| poor | 7 | 2 | 2 | 2 | 1 | 19 | 3 | 0.22916 |
| average | 9 | 7 | 1 | 1 | 0 | 35 | 1 | 0.25749 |
| adversarial-ish | 3 | 2 | 0 | 0 | 1 | 5 | 0 | 0.05375 |

## Totals by persona

| Group | Sessions | Yes | Partly | No | Unjudged | Jobs | Failures | USD |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| DEMO Kit | 3 | 2 | 0 | 1 | 0 | 11 | 3 | 0.10767 |
| DEMO Jules | 3 | 3 | 0 | 0 | 0 | 5 | 0 | 0.05577 |
| DEMO Isha | 3 | 2 | 1 | 0 | 0 | 9 | 0 | 0.05911 |
| DEMO Ren | 3 | 3 | 0 | 0 | 0 | 8 | 3 | 0.12473 |
| DEMO Ash | 3 | 1 | 1 | 0 | 1 | 10 | 0 | 0.08304 |
| DEMO Sol | 3 | 2 | 0 | 0 | 1 | 6 | 0 | 0.06312 |
| DEMO Lou | 3 | 1 | 1 | 1 | 0 | 9 | 0 | 0.06979 |
| DEMO Paz | 3 | 1 | 1 | 1 | 0 | 14 | 0 | 0.12547 |
| DEMO Tess | 3 | 2 | 1 | 0 | 0 | 8 | 0 | 0.06545 |

## Recorded cost

- amphion $0.37396
- simulator $0.03353
- judge $0.34666
- total $0.75415

Job seconds include submission and polling, excluding simulator and evidence capture time. P50 uses nearest rank.
The cap checks settled charges before admitting a session. Admitted sessions finish and can take the total above the cap.
