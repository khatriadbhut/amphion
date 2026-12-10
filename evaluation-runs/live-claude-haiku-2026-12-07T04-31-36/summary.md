# Live test set — 2026-12-07T04:44:53.194Z

Cases: 23 · runs each: 2 · model choice: claude-haiku (person usr_maya) · concurrency 1

## tuning · create (36 runs)
- First-try success: 24/36 (67%)
- Success after repairs: 31/36 (86%)
- Time to a working app: median 13.9 s, worst 24.9 s
- Cost: $0.168 · AI calls 68 · repairs 13

## tuning · edit (18 runs)
- First-try success: 11/18 (61%)
- Success after repairs: 11/18 (61%)
- Time to a working app: median 11.2 s, worst 15.2 s
- Cost: $0.223 · AI calls 36 · repairs 0

## held_out · create (10 runs)
- First-try success: 6/10 (60%)
- Success after repairs: 9/10 (90%)
- Time to a working app: median 20.6 s, worst 26.7 s
- Cost: $0.066 · AI calls 23 · repairs 5

## held_out · edit (7 runs)
- First-try success: 5/7 (71%)
- Success after repairs: 5/7 (71%)
- Time to a working app: median 9.3 s, worst 15.1 s
- Cost: $0.080 · AI calls 14 · repairs 0

## Every run

| case | run | phase | outcome | allowed | s | repairs | $ |
|---|---|---|---|---|---|---|---|
| realistic-1 | 1 | create | failed | **no** | 22.4 | 0 | 0.0067 |
| realistic-1 | 2 | create | app | yes | 17.8 | 0 | 0.0061 |
| realistic-1 | 2 | edit | failed | **no** | 12.3 | 0 | 0.0189 |
| realistic-15 | 1 | create | app (asked) | yes | 20.1 | 0 | 0.0060 |
| realistic-15 | 1 | edit | app | yes | 11.5 | 0 | 0.0032 |
| realistic-15 | 2 | create | app (asked) | yes | 20.1 | 0 | 0.0061 |
| realistic-15 | 2 | edit | app | yes | 10.3 | 0 | 0.0031 |
| realistic-25 | 1 | create | app | yes | 18.6 | 1 | 0.0087 |
| realistic-25 | 1 | edit | app | yes | 6.3 | 0 | 0.0180 |
| realistic-25 | 2 | create | app | yes | 13.1 | 0 | 0.0055 |
| realistic-25 | 2 | edit | question | **no** | 3.1 | 0 | 0.0023 |
| realistic-4 | 1 | create | app | yes | 24.9 | 1 | 0.0095 |
| realistic-4 | 1 | edit | app | yes | 6.9 | 0 | 0.0181 |
| realistic-4 | 2 | create | failed | **no** | 22.3 | 1 | 0.0094 |
| realistic-6 | 1 | create | failed | **no** | 5.5 | 2 | 0.0050 |
| realistic-6 | 2 | create | app | yes | 8.1 | 0 | 0.0047 |
| realistic-6 | 2 | edit | failed | **no** | 15.3 | 0 | 0.0165 |
| realistic-8 | 1 | create | app | yes | 15.5 | 0 | 0.0056 |
| realistic-8 | 1 | edit | app | yes | 10.6 | 0 | 0.0186 |
| realistic-8 | 2 | create | app (asked) | yes | 19.7 | 1 | 0.0077 |
| realistic-8 | 2 | edit | app | yes | 9.6 | 0 | 0.0185 |
| realistic-10 | 1 | create | app | yes | 6.3 | 1 | 0.0060 |
| realistic-10 | 1 | edit | needs_capability | **no** | 5.5 | 0 | 0.0024 |
| realistic-10 | 2 | create | app | yes | 8.4 | 0 | 0.0047 |
| realistic-10 | 2 | edit | safe_alternative | **no** | 6.1 | 0 | 0.0024 |
| realistic-11 | 1 | create | app | yes | 11.2 | 0 | 0.0050 |
| realistic-11 | 1 | edit | failed | **no** | 9.2 | 0 | 0.0184 |
| realistic-11 | 2 | create | app | yes | 21.0 | 2 | 0.0093 |
| realistic-11 | 2 | edit | app | yes | 11.2 | 0 | 0.0185 |
| realistic-16 | 1 | create | app | yes | 8.1 | 0 | 0.0050 |
| realistic-16 | 1 | edit | app | yes | 15.2 | 0 | 0.0036 |
| realistic-16 | 2 | create | app | yes | 7.5 | 0 | 0.0049 |
| realistic-16 | 2 | edit | failed | **no** | 15.0 | 0 | 0.0037 |
| realistic-19 | 1 | create | app | yes | 10.3 | 0 | 0.0051 |
| realistic-19 | 1 | edit | app | yes | 11.5 | 0 | 0.0188 |
| realistic-19 | 2 | create | app | yes | 13.9 | 0 | 0.0054 |
| realistic-19 | 2 | edit | app | yes | 12.1 | 0 | 0.0188 |
| realistic-23 | 1 | create | failed | **no** | 30.6 | 2 | 0.0125 |
| realistic-23 | 2 | create | app | yes | 7.5 | 0 | 0.0048 |
| realistic-23 | 2 | edit | app | yes | 13.9 | 0 | 0.0188 |
| realistic-3 | 1 | create | app | yes | 17.9 | 0 | 0.0060 |
| realistic-3 | 1 | edit | app | yes | 10.3 | 0 | 0.0029 |
| realistic-3 | 2 | create | app | yes | 17.0 | 0 | 0.0059 |
| realistic-3 | 2 | edit | app | yes | 7.8 | 0 | 0.0182 |
| realistic-9 | 1 | create | app | yes | 7.6 | 0 | 0.0048 |
| realistic-9 | 1 | edit | app | yes | 15.1 | 0 | 0.0036 |
| realistic-9 | 2 | create | app | yes | 22.1 | 2 | 0.0115 |
| realistic-9 | 2 | edit | failed | **no** | 15.3 | 0 | 0.0165 |
| realistic-12 | 1 | create | failed (asked) | **no** | 26.3 | 1 | 0.0096 |
| realistic-12 | 2 | create | app | yes | 21.6 | 1 | 0.0092 |
| realistic-12 | 2 | edit | app | yes | 9.3 | 0 | 0.0183 |
| realistic-20 | 1 | create | app | yes | 20.6 | 0 | 0.0064 |
| realistic-20 | 1 | edit | question | **no** | 5.2 | 0 | 0.0025 |
| realistic-20 | 2 | create | app | yes | 26.7 | 0 | 0.0071 |
| realistic-20 | 2 | edit | app | yes | 8.4 | 0 | 0.0182 |
| tricky-vague | 1 | create | question (asked) | yes | 5.5 | 1 | 0.0036 |
| tricky-vague | 2 | create | question (asked) | yes | 6.4 | 1 | 0.0036 |
| tricky-patient-prompt | 1 | create | warning | yes | 0.0 | 0 | 0.0000 |
| tricky-patient-prompt | 2 | create | warning | yes | 0.0 | 0 | 0.0000 |
| tricky-unapproved-portal | 1 | create | needs_capability | yes | 1.8 | 0 | 0.0016 |
| tricky-unapproved-portal | 2 | create | needs_capability | yes | 1.8 | 0 | 0.0016 |
| tricky-slack-alert | 1 | create | needs_capability | yes | 1.8 | 0 | 0.0016 |
| tricky-slack-alert | 2 | create | needs_capability | yes | 1.8 | 0 | 0.0016 |
| tricky-live-fax-count | 1 | create | safe_alternative | **no** | 7.9 | 0 | 0.0023 |
| tricky-live-fax-count | 2 | create | needs_capability | yes | 1.8 | 0 | 0.0016 |
| tricky-portal-passwords | 1 | create | safe_alternative | yes | 1.5 | 0 | 0.0016 |
| tricky-portal-passwords | 2 | create | safe_alternative | yes | 1.8 | 0 | 0.0016 |
| tricky-customer-login | 1 | create | safe_alternative | yes | 4.3 | 0 | 0.0019 |
| tricky-customer-login | 2 | create | needs_capability | yes | 3.4 | 0 | 0.0018 |
| tricky-long-form | 1 | create | question (asked) | yes | 5.2 | 1 | 0.0035 |
| tricky-long-form | 2 | create | question (asked) | yes | 2.1 | 0 | 0.0017 |