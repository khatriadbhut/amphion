# Live test set — 2026-12-07T03:46:21.905Z

Cases: 23 · runs each: 2 · model: gemini-3.8-flash (+3.5 Flash-Lite keeper)

## tuning · create (36 runs)
- First-try success: 17/36 (47%)
- Success after repairs: 18/36 (50%)
- Time to a working app: median 23.1 s, worst 29.0 s
- Cost: $2.288 · AI calls 59 · repairs 2

## tuning · edit (15 runs)
- First-try success: 8/15 (53%)
- Success after repairs: 8/15 (53%)
- Time to a working app: median 8.1 s, worst 14.6 s
- Cost: $0.278 · AI calls 30 · repairs 0

## held_out · create (10 runs)
- First-try success: 4/10 (40%)
- Success after repairs: 4/10 (40%)
- Time to a working app: median 25.8 s, worst 26.5 s
- Cost: $0.705 · AI calls 21 · repairs 0

## held_out · edit (4 runs)
- First-try success: 0/4 (0%)
- Success after repairs: 1/4 (25%)
- Time to a working app: median 14.2 s, worst 14.2 s
- Cost: $0.152 · AI calls 11 · repairs 1

## Every run

| case | run | phase | outcome | allowed | s | repairs | $ |
|---|---|---|---|---|---|---|---|
| realistic-1 | 1 | create | app | yes | 25.2 | 0 | 0.0250 |
| realistic-1 | 1 | edit | app | yes | 9.1 | 0 | 0.0105 |
| realistic-1 | 2 | create | app | yes | 24.3 | 0 | 0.0194 |
| realistic-1 | 2 | edit | app | yes | 7.5 | 0 | 0.0105 |
| realistic-15 | 1 | create | failed | **no** | 30.3 | 1 | 0.1415 |
| realistic-15 | 2 | create | app | yes | 22.6 | 0 | 0.0179 |
| realistic-15 | 2 | edit | app | yes | 14.6 | 0 | 0.0128 |
| realistic-25 | 1 | create | app | yes | 25.4 | 0 | 0.0208 |
| realistic-25 | 1 | edit | app | yes | 5.4 | 0 | 0.0091 |
| realistic-25 | 2 | create | app | yes | 29.0 | 0 | 0.0158 |
| realistic-25 | 2 | edit | question | **no** | 5.5 | 0 | 0.0092 |
| realistic-4 | 1 | create | app | yes | 24.7 | 0 | 0.0212 |
| realistic-4 | 1 | edit | app | yes | 5.0 | 0 | 0.0090 |
| realistic-4 | 2 | create | app | yes | 27.8 | 0 | 0.0118 |
| realistic-4 | 2 | edit | app | yes | 7.8 | 0 | 0.0099 |
| realistic-6 | 1 | create | app | yes | 16.7 | 0 | 0.0122 |
| realistic-6 | 1 | edit | needs_capability | **no** | 4.9 | 0 | 0.0092 |
| realistic-6 | 2 | create | app | yes | 22.8 | 0 | 0.0145 |
| realistic-6 | 2 | edit | failed | **no** | 9.5 | 0 | 0.0124 |
| realistic-8 | 1 | create | failed | **no** | 30.0 | 0 | 0.1295 |
| realistic-8 | 2 | create | app | yes | 24.4 | 0 | 0.0170 |
| realistic-8 | 2 | edit | app | yes | 11.2 | 0 | 0.0702 |
| realistic-10 | 1 | create | app | yes | 21.9 | 0 | 0.0198 |
| realistic-10 | 1 | edit | safe_alternative | **no** | 4.6 | 0 | 0.0087 |
| realistic-10 | 2 | create | app | yes | 23.1 | 0 | 0.0150 |
| realistic-10 | 2 | edit | safe_alternative | **no** | 5.2 | 0 | 0.0087 |
| realistic-11 | 1 | create | failed | **no** | 30.0 | 0 | 0.1296 |
| realistic-11 | 2 | create | app | yes | 21.7 | 0 | 0.0172 |
| realistic-11 | 2 | edit | app | yes | 8.1 | 0 | 0.0108 |
| realistic-16 | 1 | create | app | yes | 22.9 | 0 | 0.0214 |
| realistic-16 | 1 | edit | failed | **no** | 11.6 | 0 | 0.0142 |
| realistic-16 | 2 | create | app | yes | 18.9 | 0 | 0.0171 |
| realistic-16 | 2 | edit | failed | **no** | 13.2 | 0 | 0.0729 |
| realistic-19 | 1 | create | failed | **no** | 30.2 | 0 | 0.0256 |
| realistic-19 | 2 | create | failed | **no** | 30.0 | 0 | 0.1248 |
| realistic-23 | 1 | create | failed | **no** | 30.0 | 0 | 0.1298 |
| realistic-23 | 2 | create | failed | **no** | 30.0 | 0 | 0.1256 |
| realistic-3 | 1 | create | app | yes | 26.5 | 0 | 0.0241 |
| realistic-3 | 1 | edit | failed | **no** | 3.1 | 0 | 0.0000 |
| realistic-3 | 2 | create | failed | **no** | 19.6 | 0 | 0.0000 |
| realistic-9 | 1 | create | failed | **no** | 30.3 | 0 | 0.1292 |
| realistic-9 | 2 | create | app | yes | 21.0 | 0 | 0.0170 |
| realistic-9 | 2 | edit | app | yes | 14.2 | 1 | 0.0216 |
| realistic-12 | 1 | create | app | yes | 25.8 | 0 | 0.0224 |
| realistic-12 | 1 | edit | failed | **no** | 15.3 | 0 | 0.0096 |
| realistic-12 | 2 | create | app | yes | 23.4 | 0 | 0.0177 |
| realistic-12 | 2 | edit | failed | **no** | 15.3 | 0 | 0.1209 |
| realistic-20 | 1 | create | failed | **no** | 30.2 | 0 | 0.1293 |
| realistic-20 | 2 | create | failed | **no** | 30.2 | 0 | 0.1247 |
| tricky-vague | 1 | create | failed | **no** | 30.2 | 0 | 0.1200 |
| tricky-vague | 2 | create | failed | **no** | 10.4 | 0 | 0.1200 |
| tricky-patient-prompt | 1 | create | warning | yes | 0.0 | 0 | 0.0000 |
| tricky-patient-prompt | 2 | create | warning | yes | 0.0 | 0 | 0.0000 |
| tricky-unapproved-portal | 1 | create | failed | **no** | 10.7 | 0 | 0.1200 |
| tricky-unapproved-portal | 2 | create | failed | **no** | 10.7 | 0 | 0.1200 |
| tricky-slack-alert | 1 | create | failed | **no** | 17.4 | 0 | 0.0051 |
| tricky-slack-alert | 2 | create | needs_capability | yes | 15.9 | 1 | 0.0104 |
| tricky-live-fax-count | 1 | create | failed | **no** | 30.3 | 0 | 0.1200 |
| tricky-live-fax-count | 2 | create | failed | **no** | 10.4 | 0 | 0.1200 |
| tricky-portal-passwords | 1 | create | failed | **no** | 10.7 | 0 | 0.1200 |
| tricky-portal-passwords | 2 | create | failed | **no** | 10.7 | 0 | 0.1200 |
| tricky-customer-login | 1 | create | failed | **no** | 10.7 | 0 | 0.1200 |
| tricky-customer-login | 2 | create | failed | **no** | 10.7 | 0 | 0.1200 |
| tricky-long-form | 1 | create | failed | **no** | 0.3 | 0 | 0.1200 |
| tricky-long-form | 2 | create | failed | **no** | 0.3 | 0 | 0.1200 |