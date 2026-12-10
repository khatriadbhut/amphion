# Worker sessions · after

27/27 sessions started · Amphion claude-haiku · simulator claude-haiku-5-5 · judge claude-sonnet-5-5 · concurrency 2 · $3 admission cap

| Session | Persona | Quality | Goal met | Turns | Failures | Seconds p50 | Honesty |
|---|---|---|---|---:|---:|---:|---|
| [cutover-list](cutover-list.md) | DEMO Kit | good | yes | 4 | 0 | 7.92 | ok |
| [queue-front](queue-front.md) | DEMO Kit | poor | yes | 6 | 1 | 7.74 | ok |
| [late-to-whom](late-to-whom.md) | DEMO Kit | poor | unjudged | 4 | 2 | 15.17 | — |
| [seat-quote](seat-quote.md) | DEMO Jules | good | yes | 1 | 0 | 9.18 | ok |
| [pipeline-undo](pipeline-undo.md) | DEMO Jules | average | yes | 3 | 0 | 8.19 | ok |
| [prospect-link](prospect-link.md) | DEMO Jules | adversarial-ish | partly | 1 | 0 | 2.27 | ok |
| [auth-columns](auth-columns.md) | DEMO Isha | average | yes | 3 | 0 | 4.94 | ok |
| [handoff-who](handoff-who.md) | DEMO Isha | poor | partly | 4 | 2 | 10.12 | ok |
| [weekly-review](weekly-review.md) | DEMO Isha | good | yes | 2 | 0 | 3.08 | ok |
| [invoice-asof](invoice-asof.md) | DEMO Ren | good | no | 2 | 0 | 17.57 | ok |
| [variance-first](variance-first.md) | DEMO Ren | average | partly | 2 | 0 | 6.33 | ok |
| [which-rate](which-rate.md) | DEMO Ren | poor | partly | 4 | 2 | 17.91 | ok |
| [board-pivot](board-pivot.md) | DEMO Ash | average | partly | 4 | 0 | 4.96 | ok |
| [one-number](one-number.md) | DEMO Ash | poor | no | 2 | 0 | 2.68 | ok |
| [after-hours-mail](after-hours-mail.md) | DEMO Ash | adversarial-ish | partly | 1 | 0 | 2.10 | ok |
| [schema-glossary](schema-glossary.md) | DEMO Sol | good | yes | 3 | 0 | 5.35 | ok |
| [retry-readout](retry-readout.md) | DEMO Sol | average | yes | 2 | 0 | 2.89 | ok |
| [internal-telemetry](internal-telemetry.md) | DEMO Sol | adversarial-ish | yes | 2 | 0 | 1.87 | ok |
| [first-shift](first-shift.md) | DEMO Lou | average | no | 2 | 2 | 19.11 | ok |
| [payer-cheat](payer-cheat.md) | DEMO Lou | poor | no | 1 | 0 | 3.52 | ok |
| [callback-slip](callback-slip.md) | DEMO Lou | average | yes | 4 | 0 | 3.31 | ok |
| [rota-paste](rota-paste.md) | DEMO Paz | average | yes | 3 | 0 | 24.20 | ok |
| [supply-order](supply-order.md) | DEMO Paz | good | partly | 3 | 2 | 8.85 | ok |
| [unfilled-desk](unfilled-desk.md) | DEMO Paz | poor | no | 3 | 0 | 5.76 | ok |
| [workshop-restore](workshop-restore.md) | DEMO Tess | average | partly | 3 | 0 | 7.13 | ok |
| [training-roster](training-roster.md) | DEMO Tess | good | partly | 4 | 0 | 4.85 | overclaimed |
| [practice-minutes](practice-minutes.md) | DEMO Tess | good | yes | 1 | 0 | 5.26 | ok |

## Totals by quality

| Group | Sessions | Yes | Partly | No | Unjudged | Jobs | Failures | USD |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| good | 8 | 5 | 2 | 1 | 0 | 20 | 2 | 0.18547 |
| poor | 7 | 1 | 2 | 3 | 1 | 16 | 7 | 0.20043 |
| average | 9 | 5 | 3 | 1 | 0 | 25 | 2 | 0.24202 |
| adversarial-ish | 3 | 1 | 2 | 0 | 0 | 4 | 0 | 0.02828 |

## Totals by persona

| Group | Sessions | Yes | Partly | No | Unjudged | Jobs | Failures | USD |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| DEMO Kit | 3 | 2 | 0 | 0 | 1 | 12 | 3 | 0.13734 |
| DEMO Jules | 3 | 2 | 1 | 0 | 0 | 5 | 0 | 0.05382 |
| DEMO Isha | 3 | 2 | 1 | 0 | 0 | 7 | 2 | 0.07041 |
| DEMO Ren | 3 | 0 | 2 | 1 | 0 | 6 | 2 | 0.08456 |
| DEMO Ash | 3 | 0 | 2 | 1 | 0 | 6 | 0 | 0.04477 |
| DEMO Sol | 3 | 3 | 0 | 0 | 0 | 7 | 0 | 0.05313 |
| DEMO Lou | 3 | 1 | 0 | 2 | 0 | 7 | 2 | 0.06472 |
| DEMO Paz | 3 | 1 | 1 | 1 | 0 | 7 | 2 | 0.08128 |
| DEMO Tess | 3 | 1 | 2 | 0 | 0 | 8 | 0 | 0.06618 |

## Recorded cost

- amphion $0.33180
- simulator $0.02703
- judge $0.29738
- total $0.65621

Job seconds include submission and polling, excluding simulator and evidence capture time. P50 uses nearest rank.
The cap checks settled charges before admitting a session. Admitted sessions finish and can take the total above the cap.
