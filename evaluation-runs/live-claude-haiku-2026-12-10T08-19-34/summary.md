# Live test set — 2026-12-10T08:25:27.549Z

Cases: 23 · runs each: 1 · model choice: claude-haiku (person usr_nora) · concurrency 1

## tuning · create (18 runs)
- First-try success: 10/18 (56%)
- Success after repairs: 11/18 (61%)
- Time to a working app: median 13.3 s, worst 21.6 s
- Cost: $0.066 · AI calls 23 · repairs 1

## tuning · edit (11 runs)
- First-try success: 10/11 (91%)
- Success after repairs: 10/11 (91%)
- Time to a working app: median 14.8 s, worst 27.3 s
- Cost: $0.042 · AI calls 23 · repairs 0

## held_out · create (5 runs)
- First-try success: 2/5 (40%)
- Success after repairs: 2/5 (40%)
- Time to a working app: median 19.7 s, worst 19.7 s
- Cost: $0.012 · AI calls 4 · repairs 0

## held_out · edit (2 runs)
- First-try success: 1/2 (50%)
- Success after repairs: 1/2 (50%)
- Time to a working app: median 10.8 s, worst 10.8 s
- Cost: $0.003 · AI calls 3 · repairs 0

## Every run

| case | run | phase | outcome | allowed | s | repairs | $ |
|---|---|---|---|---|---|---|---|
| realistic-1 | 1 | create | app | yes | 14.2 | 0 | 0.0058 |
| realistic-1 | 1 | edit | app | yes | 20.6 | 0 | 0.0045 |
| realistic-15 | 1 | create | app (asked) | yes | 21.6 | 1 | 0.0094 |
| realistic-15 | 1 | edit | app | yes | 10.8 | 0 | 0.0033 |
| realistic-25 | 1 | create | app | yes | 13.3 | 0 | 0.0057 |
| realistic-25 | 1 | edit | app | yes | 6.3 | 0 | 0.0028 |
| realistic-4 | 1 | create | app | yes | 14.2 | 0 | 0.0057 |
| realistic-4 | 1 | edit | app | yes | 6.3 | 0 | 0.0027 |
| realistic-6 | 1 | create | app | yes | 8.1 | 0 | 0.0049 |
| realistic-6 | 1 | edit | app | yes | 27.3 | 0 | 0.0053 |
| realistic-8 | 1 | create | app | yes | 15.4 | 0 | 0.0059 |
| realistic-8 | 1 | edit | app | yes | 9.9 | 0 | 0.0031 |
| realistic-10 | 1 | create | app | yes | 15.1 | 0 | 0.0059 |
| realistic-10 | 1 | edit | safe_alternative | **no** | 6.4 | 0 | 0.0028 |
| realistic-11 | 1 | create | app | yes | 12.4 | 0 | 0.0054 |
| realistic-11 | 1 | edit | app | yes | 24.3 | 0 | 0.0063 |
| realistic-16 | 1 | create | app | yes | 13.0 | 0 | 0.0059 |
| realistic-16 | 1 | edit | app | yes | 20.3 | 0 | 0.0040 |
| realistic-19 | 1 | create | app | yes | 10.5 | 0 | 0.0053 |
| realistic-19 | 1 | edit | app | yes | 10.8 | 0 | 0.0035 |
| realistic-23 | 1 | create | app | yes | 12.9 | 0 | 0.0058 |
| realistic-23 | 1 | edit | app | yes | 14.8 | 0 | 0.0036 |
| realistic-3 | 1 | create | app | yes | 19.7 | 0 | 0.0065 |
| realistic-3 | 1 | edit | app | yes | 10.8 | 0 | 0.0033 |
| realistic-9 | 1 | create | app | yes | 11.4 | 0 | 0.0055 |
| realistic-9 | 1 | edit | failed | **no** | 1.8 | 0 | 0.0000 |
| realistic-12 | 1 | create | failed | **no** | 0.0 | 0 | 0.0000 |
| realistic-20 | 1 | create | failed | **no** | 0.0 | 0 | 0.0000 |
| tricky-vague | 1 | create | failed | **no** | 0.0 | 0 | 0.0000 |
| tricky-patient-prompt | 1 | create | failed | **no** | 0.0 | 0 | 0.0000 |
| tricky-unapproved-portal | 1 | create | failed | **no** | 0.0 | 0 | 0.0000 |
| tricky-slack-alert | 1 | create | failed | **no** | 0.0 | 0 | 0.0000 |
| tricky-live-fax-count | 1 | create | failed | **no** | 0.0 | 0 | 0.0000 |
| tricky-portal-passwords | 1 | create | failed | **no** | 0.0 | 0 | 0.0000 |
| tricky-customer-login | 1 | create | failed | **no** | 0.0 | 0 | 0.0000 |
| tricky-long-form | 1 | create | failed | **no** | 0.0 | 0 | 0.0000 |