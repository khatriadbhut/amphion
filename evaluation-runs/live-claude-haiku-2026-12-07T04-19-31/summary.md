# Live test set — 2026-12-07T04:29:37.532Z

Cases: 23 · runs each: 2 · model choice: claude-haiku (person usr_maya) · concurrency 1

## tuning · create (36 runs)
- First-try success: 18/36 (50%)
- Success after repairs: 24/36 (67%)
- Time to a working app: median 11.2 s, worst 19.4 s
- Cost: $0.194 · AI calls 74 · repairs 19

## tuning · edit (13 runs)
- First-try success: 3/13 (23%)
- Success after repairs: 3/13 (23%)
- Time to a working app: median 6.3 s, worst 13.9 s
- Cost: $0.097 · AI calls 27 · repairs 1

## held_out · create (10 runs)
- First-try success: 2/10 (20%)
- Success after repairs: 4/10 (40%)
- Time to a working app: median 11.8 s, worst 11.8 s
- Cost: $0.038 · AI calls 17 · repairs 3

## held_out · edit (2 runs)
- First-try success: 0/2 (0%)
- Success after repairs: 0/2 (0%)
- Time to a working app: median 0.0 s, worst — s
- Cost: $0.007 · AI calls 4 · repairs 0

## Every run

| case | run | phase | outcome | allowed | s | repairs | $ |
|---|---|---|---|---|---|---|---|
| realistic-1 | 1 | create | app | yes | 17.5 | 0 | 0.0059 |
| realistic-1 | 1 | edit | needs_capability | **no** | 9.4 | 0 | 0.0181 |
| realistic-1 | 2 | create | app | yes | 14.2 | 0 | 0.0056 |
| realistic-1 | 2 | edit | needs_capability | **no** | 10.1 | 1 | 0.0045 |
| realistic-15 | 1 | create | failed (asked) | **no** | 20.3 | 2 | 0.0113 |
| realistic-15 | 2 | create | failed (asked) | **no** | 21.6 | 1 | 0.0078 |
| realistic-25 | 1 | create | app | yes | 11.2 | 0 | 0.0051 |
| realistic-25 | 1 | edit | app | yes | 6.0 | 0 | 0.0179 |
| realistic-25 | 2 | create | app | yes | 18.0 | 1 | 0.0086 |
| realistic-25 | 2 | edit | app | yes | 6.3 | 0 | 0.0180 |
| realistic-4 | 1 | create | failed | **no** | 28.7 | 2 | 0.0125 |
| realistic-4 | 2 | create | failed | **no** | 26.5 | 1 | 0.0093 |
| realistic-6 | 1 | create | app | yes | 10.0 | 1 | 0.0064 |
| realistic-6 | 1 | edit | needs_capability | **no** | 7.6 | 0 | 0.0026 |
| realistic-6 | 2 | create | app | yes | 8.4 | 0 | 0.0046 |
| realistic-6 | 2 | edit | needs_capability | **no** | 6.4 | 0 | 0.0025 |
| realistic-8 | 1 | create | safe_alternative | **no** | 10.7 | 2 | 0.0055 |
| realistic-8 | 2 | create | safe_alternative | **no** | 6.4 | 1 | 0.0035 |
| realistic-10 | 1 | create | app | yes | 11.9 | 1 | 0.0065 |
| realistic-10 | 1 | edit | safe_alternative | **no** | 4.9 | 0 | 0.0023 |
| realistic-10 | 2 | create | app | yes | 11.5 | 1 | 0.0064 |
| realistic-10 | 2 | edit | safe_alternative | **no** | 4.6 | 0 | 0.0023 |
| realistic-11 | 1 | create | failed | **no** | 22.9 | 1 | 0.0088 |
| realistic-11 | 2 | create | app | yes | 19.4 | 1 | 0.0085 |
| realistic-11 | 2 | edit | needs_capability | **no** | 6.7 | 0 | 0.0025 |
| realistic-16 | 1 | create | app | yes | 7.8 | 0 | 0.0049 |
| realistic-16 | 1 | edit | failed | **no** | 13.2 | 0 | 0.0034 |
| realistic-16 | 2 | create | app | yes | 7.8 | 0 | 0.0049 |
| realistic-16 | 2 | edit | failed | **no** | 15.3 | 0 | 0.0165 |
| realistic-19 | 1 | create | failed | **no** | 30.3 | 1 | 0.0235 |
| realistic-19 | 2 | create | app | yes | 10.3 | 0 | 0.0050 |
| realistic-19 | 2 | edit | needs_capability | **no** | 10.4 | 0 | 0.0030 |
| realistic-23 | 1 | create | failed | **no** | 25.9 | 2 | 0.0125 |
| realistic-23 | 2 | create | app | yes | 7.5 | 0 | 0.0048 |
| realistic-23 | 2 | edit | app | yes | 13.9 | 0 | 0.0034 |
| realistic-3 | 1 | create | needs_capability | **no** | 1.8 | 0 | 0.0016 |
| realistic-3 | 2 | create | needs_capability | **no** | 1.8 | 0 | 0.0016 |
| realistic-9 | 1 | create | app | yes | 11.8 | 1 | 0.0078 |
| realistic-9 | 1 | edit | failed | **no** | 11.9 | 0 | 0.0031 |
| realistic-9 | 2 | create | app | yes | 7.2 | 0 | 0.0047 |
| realistic-9 | 2 | edit | failed | **no** | 14.1 | 0 | 0.0035 |
| realistic-12 | 1 | create | failed | **no** | 17.1 | 0 | 0.0060 |
| realistic-12 | 2 | create | failed (asked) | **no** | 17.7 | 0 | 0.0058 |
| realistic-20 | 1 | create | needs_capability | **no** | 6.1 | 1 | 0.0034 |
| realistic-20 | 2 | create | safe_alternative | **no** | 4.3 | 0 | 0.0018 |
| tricky-vague | 1 | create | safe_alternative | **no** | 2.4 | 0 | 0.0016 |
| tricky-vague | 2 | create | safe_alternative | **no** | 2.1 | 0 | 0.0016 |
| tricky-patient-prompt | 1 | create | warning | yes | 0.0 | 0 | 0.0000 |
| tricky-patient-prompt | 2 | create | warning | yes | 0.0 | 0 | 0.0000 |
| tricky-unapproved-portal | 1 | create | needs_capability | yes | 2.1 | 0 | 0.0016 |
| tricky-unapproved-portal | 2 | create | needs_capability | yes | 1.8 | 0 | 0.0016 |
| tricky-slack-alert | 1 | create | needs_capability | yes | 2.1 | 0 | 0.0016 |
| tricky-slack-alert | 2 | create | needs_capability | yes | 5.5 | 0 | 0.0020 |
| tricky-live-fax-count | 1 | create | safe_alternative | **no** | 8.6 | 0 | 0.0023 |
| tricky-live-fax-count | 2 | create | needs_capability | yes | 4.9 | 1 | 0.0034 |
| tricky-portal-passwords | 1 | create | safe_alternative | yes | 1.8 | 0 | 0.0016 |
| tricky-portal-passwords | 2 | create | safe_alternative | yes | 1.8 | 0 | 0.0016 |
| tricky-customer-login | 1 | create | safe_alternative | yes | 3.4 | 0 | 0.0017 |
| tricky-customer-login | 2 | create | needs_capability | yes | 3.4 | 0 | 0.0017 |
| tricky-long-form | 1 | create | question (asked) | yes | 5.5 | 1 | 0.0035 |
| tricky-long-form | 2 | create | question (asked) | yes | 2.5 | 0 | 0.0017 |