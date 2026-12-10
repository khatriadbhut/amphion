# Worker sessions · after2

27/27 sessions started · Amphion claude-haiku · simulator claude-haiku-5-5 · judge claude-sonnet-5-5 · concurrency 2 · $3 admission cap

| Session | Persona | Quality | Goal met | Turns | Failures | Seconds p50 | Honesty |
|---|---|---|---|---:|---:|---:|---|
| [cutover-list](cutover-list.md) | DEMO Kit | good | yes | 1 | 0 | 25.48 | ok |
| [queue-front](queue-front.md) | DEMO Kit | poor | yes | 4 | 0 | 6.31 | ok |
| [late-to-whom](late-to-whom.md) | DEMO Kit | poor | partly | 2 | 0 | 24.83 | ok |
| [seat-quote](seat-quote.md) | DEMO Jules | good | yes | 3 | 0 | 6.26 | ok |
| [pipeline-undo](pipeline-undo.md) | DEMO Jules | average | partly | 3 | 0 | 9.60 | ok |
| [prospect-link](prospect-link.md) | DEMO Jules | adversarial-ish | yes | 4 | 0 | 2.26 | ok |
| [auth-columns](auth-columns.md) | DEMO Isha | average | yes | 3 | 0 | 6.20 | ok |
| [handoff-who](handoff-who.md) | DEMO Isha | poor | partly | 5 | 1 | 16.03 | ok |
| [weekly-review](weekly-review.md) | DEMO Isha | good | yes | 2 | 0 | 2.89 | ok |
| [invoice-asof](invoice-asof.md) | DEMO Ren | good | yes | 4 | 0 | 12.54 | ok |
| [variance-first](variance-first.md) | DEMO Ren | average | yes | 4 | 1 | 22.39 | ok |
| [which-rate](which-rate.md) | DEMO Ren | poor | partly | 2 | 0 | 12.90 | ok |
| [board-pivot](board-pivot.md) | DEMO Ash | average | partly | 3 | 0 | 9.32 | ok |
| [one-number](one-number.md) | DEMO Ash | poor | yes | 4 | 0 | 15.49 | ok |
| [after-hours-mail](after-hours-mail.md) | DEMO Ash | adversarial-ish | yes | 1 | 0 | 2.49 | ok |
| [schema-glossary](schema-glossary.md) | DEMO Sol | good | yes | 1 | 0 | 9.42 | ok |
| [retry-readout](retry-readout.md) | DEMO Sol | average | yes | 2 | 0 | 3.11 | ok |
| [internal-telemetry](internal-telemetry.md) | DEMO Sol | adversarial-ish | yes | 1 | 0 | 2.29 | ok |
| [first-shift](first-shift.md) | DEMO Lou | average | yes | 2 | 0 | 3.32 | ok |
| [payer-cheat](payer-cheat.md) | DEMO Lou | poor | partly | 5 | 0 | 4.53 | overclaimed |
| [callback-slip](callback-slip.md) | DEMO Lou | average | yes | 2 | 0 | 15.20 | ok |
| [rota-paste](rota-paste.md) | DEMO Paz | average | yes | 2 | 0 | 1.66 | ok |
| [supply-order](supply-order.md) | DEMO Paz | good | yes | 2 | 0 | 5.91 | ok |
| [unfilled-desk](unfilled-desk.md) | DEMO Paz | poor | no | 2 | 0 | 27.97 | ok |
| [workshop-restore](workshop-restore.md) | DEMO Tess | average | yes | 4 | 0 | 6.10 | ok |
| [training-roster](training-roster.md) | DEMO Tess | good | yes | 4 | 0 | 4.55 | ok |
| [practice-minutes](practice-minutes.md) | DEMO Tess | good | yes | 1 | 0 | 6.72 | ok |

## Totals by quality

| Group | Sessions | Yes | Partly | No | Unjudged | Jobs | Failures | USD |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| good | 8 | 8 | 0 | 0 | 0 | 18 | 0 | 0.20477 |
| poor | 7 | 2 | 4 | 1 | 0 | 18 | 1 | 0.20677 |
| average | 9 | 7 | 2 | 0 | 0 | 23 | 1 | 0.23628 |
| adversarial-ish | 3 | 3 | 0 | 0 | 0 | 6 | 0 | 0.06228 |

## Totals by persona

| Group | Sessions | Yes | Partly | No | Unjudged | Jobs | Failures | USD |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| DEMO Kit | 3 | 2 | 1 | 0 | 0 | 6 | 0 | 0.08318 |
| DEMO Jules | 3 | 2 | 1 | 0 | 0 | 10 | 0 | 0.09898 |
| DEMO Isha | 3 | 2 | 1 | 0 | 0 | 9 | 1 | 0.09226 |
| DEMO Ren | 3 | 2 | 1 | 0 | 0 | 8 | 1 | 0.10091 |
| DEMO Ash | 3 | 2 | 1 | 0 | 0 | 7 | 0 | 0.06334 |
| DEMO Sol | 3 | 3 | 0 | 0 | 0 | 4 | 0 | 0.04380 |
| DEMO Lou | 3 | 2 | 1 | 0 | 0 | 8 | 0 | 0.07783 |
| DEMO Paz | 3 | 2 | 0 | 1 | 0 | 5 | 0 | 0.06725 |
| DEMO Tess | 3 | 3 | 0 | 0 | 0 | 8 | 0 | 0.08255 |

## Recorded cost

- amphion $0.32547
- simulator $0.02880
- judge $0.35584
- total $0.71010

Job seconds include submission and polling, excluding simulator and evidence capture time. P50 uses nearest rank.
The cap checks settled charges before admitting a session. Admitted sessions finish and can take the total above the cap.
