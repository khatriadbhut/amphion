# Live test set — 2026-12-10T08:27:31.470Z

Cases: 11 · runs each: 1 · model choice: claude-haiku (person usr_nora) · concurrency 2

## tuning · create (7 runs)
- First-try success: 6/7 (86%)
- Success after repairs: 6/7 (86%)
- Time to a working app: median 13.0 s, worst 13.0 s
- Cost: $0.016 · AI calls 7 · repairs 0

## tuning · edit (1 runs)
- First-try success: 1/1 (100%)
- Success after repairs: 1/1 (100%)
- Time to a working app: median 11.5 s, worst 11.5 s
- Cost: $0.003 · AI calls 2 · repairs 0

## held_out · create (4 runs)
- First-try success: 3/4 (75%)
- Success after repairs: 4/4 (100%)
- Time to a working app: median 24.1 s, worst 25.2 s
- Cost: $0.025 · AI calls 8 · repairs 1

## held_out · edit (3 runs)
- First-try success: 2/3 (67%)
- Success after repairs: 3/3 (100%)
- Time to a working app: median 14.9 s, worst 22.2 s
- Cost: $0.014 · AI calls 7 · repairs 1

## Every run

| case | run | phase | outcome | allowed | s | repairs | $ |
|---|---|---|---|---|---|---|---|
| realistic-9 | 1 | create | app | yes | 14.1 | 0 | 0.0059 |
| realistic-12 | 1 | create | app | yes | 24.1 | 1 | 0.0096 |
| realistic-9 | 1 | edit | app | yes | 22.2 | 0 | 0.0045 |
| realistic-12 | 1 | edit | app | yes | 13.3 | 0 | 0.0034 |
| tricky-vague | 1 | create | question (asked) | yes | 7.0 | 0 | 0.0023 |
| tricky-patient-prompt | 1 | create | warning | yes | 0.0 | 0 | 0.0000 |
| tricky-unapproved-portal | 1 | create | needs_capability | yes | 2.1 | 0 | 0.0018 |
| tricky-slack-alert | 1 | create | needs_capability | yes | 5.5 | 0 | 0.0021 |
| realistic-20 | 1 | create | app | yes | 25.2 | 0 | 0.0073 |
| tricky-live-fax-count | 1 | create | app | yes | 13.0 | 0 | 0.0055 |
| realistic-20 | 1 | edit | app | yes | 14.9 | 1 | 0.0057 |
| tricky-live-fax-count | 1 | edit | app | yes | 11.5 | 0 | 0.0032 |
| tricky-portal-passwords | 1 | create | needs_capability | **no** | 2.4 | 0 | 0.0018 |
| tricky-customer-login | 1 | create | safe_alternative | yes | 4.3 | 0 | 0.0020 |
| tricky-long-form | 1 | create | question (asked) | yes | 3.4 | 0 | 0.0020 |