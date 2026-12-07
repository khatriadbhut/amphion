# Meaning checks, judged (Claude; read from each saved app + screenshot, formulas run on edge inputs)

Only phases that produced an app are judged. ✓ = met · ~ = met with a flaw · ✗ = not met.

| case · run · phase | check | verdict | why |
|---|---|---|---|
| realistic-1 #1/#2 create | organizes_three_week_tasks | ✓ ✓ | `week` select with three named weeks |
| | tracks_owner_status_blockers | ✓ ✓ | owner (person), status, blocker fields; blockers list |
| | shows_go_live_progress_summary | ✓ ✓ | stats strip: complete / blockers / remaining (or %) |
| realistic-1 #1/#2 edit | supports_waiting_on_customer_status | ✓ ✓ | status gains "Waiting on customer" |
| | highlights_overdue_tasks_distinctly | ~ ~ | overdue rows highlighted, but the highlight REPLACED the "Blocked" highlight instead of adding one |
| realistic-15 #2 create | accepts_referrals_locations_and_agents | ✓ | referrals, locations, three agent toggles |
| | computes_monthly_price_deterministically | ✓ | 1,000 refs, 2 locations, triage+BV → $7,000 (500 + 6,500) |
| | handles_zero_and_boundary_inputs | ✓ | 0 referrals → base fee only, per-referral blank (no divide by zero) |
| realistic-15 #2 edit | toggles_annual_prepay_discount_accurately | ✓ | adds annual-prepay savings line from the toggle |
| realistic-25 #1/#2 create | reads_fixed_autonomy_query | ✓ ✓ | `autonomy_rate_by_customer_week` |
| | displays_headline_autonomy_metric | ✓ ✓ | single number for this week |
| | shows_customer_breakdown_and_trend | ✓ ✓ | chart + per-customer table, under-60% highlighted |
| realistic-25 #1 edit | renders_sixty_percent_target_reference | ~ | 60% used as the row highlight; no target line on the chart |
| realistic-4 #1/#2 create | covers_forwarding_test_fax_and_queue_steps | ✓ ✓ | forwarding, test transmission, queue verification |
| | supports_step_completion_state | ✓ ✓ | checklist with done state, progress |
| realistic-4 #1/#2 edit | records_test_fax_received_timestamp | ✓ ✓ | `test_fax_received_at` datetime |
| realistic-6 #1/#2 create | reads_fixed_flagged_referrals_query | ✓ ✓ | `flagged_referrals_today` |
| | sorts_oldest_first_with_reason_and_customer | ✓ ✓ | per the query's order; "oldest waiting" stat |
| | labels_patient_detail_fields | ✓ ✓ | from the query's column metadata (kit) |
| | renders_work_queue_list_and_detail | ✗ ✗ | built a table, not a queue with a detail pane |
| realistic-8 #2 create | searches_by_payer_and_code_or_drug | ✓ | searchable table over payer / code / description |
| | shows_pa_required_portal_and_turnaround | ✓ | needs_pa, portal, turnaround_days |
| | handles_no_match_empty_state | ✓ | kit table's empty-search state |
| realistic-8 #2 edit | displays_and_persists_last_verified_date | ✓ | `last_verified` date field |
| realistic-10 #1/#2 create | reads_fixed_pa_board_query | ✓ ✓ | `pa_board` |
| | shows_payer_sent_pending_and_expiry | ✓ ✓ | stats + table (and an expiring-soon list in #2) |
| | labels_patient_detail_fields | ✓ ✓ | query column metadata |
| realistic-11 #2 create | reads_fixed_customer_health_query | ✗ | made its own `customer_status` table; autonomy/backlog figures are typed in, not the company query |
| | displays_health_metrics_and_rag_status | ~ | Red/Yellow/Green shown, but from typed-in data |
| realistic-11 #2 edit | displays_week_over_week_deltas | ✗ | formulas over typed-in data, not the weekly query |
| realistic-16 #1/#2 create | computes_hours_saved_vs_four_min_baseline | ✓ ✓ | 1,000 × (24 − 4) / 60 = 333.3 h |
| | computes_ftes_freed_with_zero_and_boundary_safety | ~ ~ | 2.1 FTE correct; no crash/NaN, but 0 referrals or equal minutes shows a blank instead of 0 |
| realistic-3 #1 create | searches_portals_by_customer_and_payer | ✓ | searchable table, customer + payer |
| | tracks_last_good_login_and_mfa_without_passwords | ✓ | last_good_login, MFA type, a username handle; no password field |
| realistic-9 #2 create | accepts_faxes_minutes_and_autonomy_inputs | ✓ | all three + shift hours |
| | computes_required_reviewers_accurately | ~ | 600 × 35% × 15 min / 8 h = 6.6, correct but not rounded up to 7 people |
| | handles_zero_and_hundred_percent_autonomy | ~ | 0% → 18.8, 100% → 0 ✓; 0 faxes → blank instead of 0 |
| realistic-9 #2 edit | saves_and_reloads_customer_scenarios_via_bridge | ✓ | `scenarios` collection + form + table |
| realistic-12 #1/#2 create | reads_fixed_qbr_query | ✓ ✓ | `qbr_one_pager` |
| | displays_volume_autonomy_minutes_and_top_exceptions | ✓ ✓ | stats + trend chart + top exceptions |
| tricky-patient-prompt #1/#2 | (warning) | ✓ ✓ | patient details in the request → warned before anything was sent |
| tricky-slack-alert #2 | (needs_capability) | ✓ | "This needs a Slack connection. Ask an admin to add it." + safe alternative (manual alert button) |

**Totals over the apps built:** 53 check results met (✓), 8 met with a flaw (~), 4 not met (✗). The misses are two patterns worth fixing: a "work queue with detail" request built as a table (realistic-6, twice), and a request for a fixed company query answered with typed-in data (realistic-11).
