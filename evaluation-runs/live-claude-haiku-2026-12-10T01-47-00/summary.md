# Live test set — 2026-12-10T01:51:30.860Z

Cases: 23 · runs each: 1 · model choice: claude-haiku (person usr_nora) · concurrency 2

## tuning · create (18 runs)
- First-try success: 17/18 (94%)
- Success after repairs: 18/18 (100%)
- Time to a working app: median 13.6 s, worst 28.8 s
- Cost: $0.091 · AI calls 33 · repairs 1

## tuning · edit (12 runs)
- First-try success: 10/12 (83%)
- Success after repairs: 10/12 (83%)
- Time to a working app: median 12.7 s, worst 19.7 s
- Cost: $0.043 · AI calls 24 · repairs 0

## held_out · create (5 runs)
- First-try success: 3/5 (60%)
- Success after repairs: 5/5 (100%)
- Time to a working app: median 24.8 s, worst 33.0 s
- Cost: $0.036 · AI calls 12 · repairs 2

## held_out · edit (4 runs)
- First-try success: 3/4 (75%)
- Success after repairs: 4/4 (100%)
- Time to a working app: median 16.8 s, worst 30.5 s
- Cost: $0.020 · AI calls 10 · repairs 1

## Every run

| case | run | phase | outcome | allowed | s | repairs | $ |
|---|---|---|---|---|---|---|---|
| realistic-1 | 1 | create | app | yes | 22.6 | 1 | 0.0096 |
| realistic-15 | 1 | create | app (asked) | yes | 27.8 | 0 | 0.0091 |
| realistic-1 | 1 | edit | app | yes | 13.3 | 0 | 0.0036 |
| realistic-15 | 1 | edit | app | yes | 9.3 | 0 | 0.0032 |
| realistic-25 | 1 | create | app | yes | 11.6 | 0 | 0.0056 |
| realistic-4 | 1 | create | app | yes | 10.7 | 0 | 0.0054 |
| realistic-25 | 1 | edit | app | yes | 6.0 | 0 | 0.0027 |
| realistic-4 | 1 | edit | app | yes | 6.5 | 0 | 0.0028 |
| realistic-6 | 1 | create | app | yes | 10.9 | 0 | 0.0054 |
| realistic-8 | 1 | create | app | yes | 15.6 | 0 | 0.0059 |
| realistic-8 | 1 | edit | app | yes | 12.4 | 0 | 0.0037 |
| realistic-6 | 1 | edit | failed | **no** | 27.8 | 0 | 0.0056 |
| realistic-10 | 1 | create | app | yes | 15.8 | 0 | 0.0078 |
| realistic-10 | 1 | edit | safe_alternative | **no** | 5.8 | 0 | 0.0028 |
| realistic-16 | 1 | create | app | yes | 8.5 | 0 | 0.0053 |
| realistic-11 | 1 | create | app | yes | 28.8 | 0 | 0.0101 |
| realistic-16 | 1 | edit | app | yes | 19.7 | 0 | 0.0043 |
| realistic-11 | 1 | edit | app | yes | 13.3 | 0 | 0.0037 |
| realistic-19 | 1 | create | app | yes | 13.6 | 0 | 0.0056 |
| realistic-23 | 1 | create | app | yes | 12.6 | 0 | 0.0058 |
| realistic-19 | 1 | edit | app | yes | 12.7 | 0 | 0.0036 |
| realistic-23 | 1 | edit | app | yes | 14.2 | 0 | 0.0037 |
| realistic-3 | 1 | create | app | yes | 17.4 | 0 | 0.0062 |
| realistic-9 | 1 | create | app | yes | 18.2 | 1 | 0.0088 |
| realistic-3 | 1 | edit | app | yes | 16.8 | 1 | 0.0057 |
| realistic-9 | 1 | edit | app | yes | 30.5 | 0 | 0.0070 |
| realistic-12 | 1 | create | app (asked) | yes | 33.0 | 1 | 0.0121 |
| realistic-20 | 1 | create | app | yes | 24.8 | 0 | 0.0071 |
| realistic-12 | 1 | edit | app | yes | 15.6 | 0 | 0.0037 |
| realistic-20 | 1 | edit | app | yes | 9.0 | 0 | 0.0032 |
| tricky-patient-prompt | 1 | create | warning | yes | 0.0 | 0 | 0.0000 |
| tricky-vague | 1 | create | question (asked) | yes | 3.1 | 0 | 0.0019 |
| tricky-unapproved-portal | 1 | create | needs_capability | yes | 2.4 | 0 | 0.0019 |
| tricky-slack-alert | 1 | create | needs_capability | yes | 5.2 | 0 | 0.0021 |
| tricky-portal-passwords | 1 | create | safe_alternative | yes | 2.4 | 0 | 0.0018 |
| tricky-customer-login | 1 | create | safe_alternative | yes | 5.2 | 0 | 0.0021 |
| tricky-live-fax-count | 1 | create | app | yes | 13.5 | 0 | 0.0054 |
| tricky-long-form | 1 | create | question (asked) | yes | 2.5 | 0 | 0.0019 |
| tricky-live-fax-count | 1 | edit | app | yes | 10.2 | 0 | 0.0030 |