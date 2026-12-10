# Live test set — 2026-12-10T01:43:21.550Z

Cases: 23 · runs each: 1 · model choice: claude-haiku (person usr_nora) · concurrency 2

## tuning · create (18 runs)
- First-try success: 18/18 (100%)
- Success after repairs: 18/18 (100%)
- Time to a working app: median 14.0 s, worst 36.4 s
- Cost: $0.090 · AI calls 33 · repairs 0

## tuning · edit (12 runs)
- First-try success: 3/12 (25%)
- Success after repairs: 3/12 (25%)
- Time to a working app: median 11.5 s, worst 18.7 s
- Cost: $0.017 · AI calls 16 · repairs 0

## held_out · create (5 runs)
- First-try success: 2/5 (40%)
- Success after repairs: 4/5 (80%)
- Time to a working app: median 20.4 s, worst 42.1 s
- Cost: $0.044 · AI calls 13 · repairs 3

## held_out · edit (3 runs)
- First-try success: 2/3 (67%)
- Success after repairs: 2/3 (67%)
- Time to a working app: median 17.9 s, worst 17.9 s
- Cost: $0.008 · AI calls 5 · repairs 0

## Every run

| case | run | phase | outcome | allowed | s | repairs | $ |
|---|---|---|---|---|---|---|---|
| realistic-1 | 1 | create | app | yes | 18.6 | 0 | 0.0064 |
| realistic-15 | 1 | create | app (asked) | yes | 18.9 | 0 | 0.0080 |
| realistic-15 | 1 | edit | failed (asked) | **no** | 1.2 | 0 | 0.0005 |
| realistic-1 | 1 | edit | failed (asked) | **no** | 1.9 | 0 | 0.0005 |
| realistic-25 | 1 | create | app | yes | 10.7 | 0 | 0.0055 |
| realistic-4 | 1 | create | app | yes | 14.0 | 0 | 0.0057 |
| realistic-4 | 1 | edit | failed (asked) | **no** | 1.5 | 0 | 0.0005 |
| realistic-25 | 1 | edit | app | yes | 5.6 | 0 | 0.0027 |
| realistic-6 | 1 | create | app | yes | 10.8 | 0 | 0.0053 |
| realistic-8 | 1 | create | app | yes | 18.5 | 0 | 0.0062 |
| realistic-8 | 1 | edit | failed (asked) | **no** | 1.6 | 0 | 0.0005 |
| realistic-6 | 1 | edit | app | yes | 18.7 | 0 | 0.0042 |
| realistic-10 | 1 | create | app | yes | 18.1 | 0 | 0.0081 |
| realistic-10 | 1 | edit | safe_alternative | **no** | 5.5 | 0 | 0.0027 |
| realistic-16 | 1 | create | app | yes | 9.0 | 0 | 0.0053 |
| realistic-16 | 1 | edit | failed (asked) | **no** | 1.5 | 0 | 0.0005 |
| realistic-11 | 1 | create | app (asked) | yes | 36.4 | 0 | 0.0131 |
| realistic-11 | 1 | edit | failed (asked) | **no** | 1.5 | 0 | 0.0005 |
| realistic-19 | 1 | create | app | yes | 13.8 | 0 | 0.0055 |
| realistic-19 | 1 | edit | failed (asked) | **no** | 1.5 | 0 | 0.0005 |
| realistic-23 | 1 | create | app | yes | 12.9 | 0 | 0.0058 |
| realistic-23 | 1 | edit | failed (asked) | **no** | 1.5 | 0 | 0.0005 |
| realistic-3 | 1 | create | app | yes | 20.4 | 0 | 0.0064 |
| realistic-3 | 1 | edit | failed (asked) | **no** | 1.6 | 0 | 0.0005 |
| realistic-9 | 1 | create | app | yes | 17.0 | 1 | 0.0086 |
| realistic-9 | 1 | edit | app | yes | 17.9 | 0 | 0.0043 |
| realistic-12 | 1 | create | app | yes | 42.1 | 2 | 0.0142 |
| realistic-12 | 1 | edit | app | yes | 12.7 | 0 | 0.0035 |
| tricky-vague | 1 | create | question (asked) | yes | 3.7 | 0 | 0.0020 |
| tricky-patient-prompt | 1 | create | warning | yes | 0.0 | 0 | 0.0000 |
| tricky-unapproved-portal | 1 | create | needs_capability | yes | 2.4 | 0 | 0.0018 |
| tricky-slack-alert | 1 | create | needs_capability | yes | 4.5 | 0 | 0.0021 |
| realistic-20 | 1 | create | failed | **no** | 42.8 | 0 | 0.0123 |
| tricky-portal-passwords | 1 | create | safe_alternative | yes | 2.4 | 0 | 0.0018 |
| tricky-customer-login | 1 | create | needs_capability | yes | 4.0 | 0 | 0.0020 |
| tricky-live-fax-count | 1 | create | app | yes | 13.3 | 0 | 0.0055 |
| tricky-long-form | 1 | create | question (asked) | yes | 7.7 | 0 | 0.0023 |
| tricky-live-fax-count | 1 | edit | app | yes | 11.5 | 0 | 0.0032 |