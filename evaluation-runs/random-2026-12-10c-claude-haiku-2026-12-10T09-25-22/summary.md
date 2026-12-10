# Random held-out set · random-2026-12-10c · claude-haiku

Seed 1503315265 · 30 cases · 74 steps run, 0 skipped · spent $0.421 · median 10.8 s, worst 41.9 s

**All steps: 68/74 pass · 5 fail · 1 review** · first messages: 27/30 pass · 3 fail · 0 review · follow-ups: 41/44 pass · 2 fail · 1 review

| difficulty | result |
|---|---|
| hard | 11/12 pass · 1 fail · 0 review |
| medium | 30/32 pass · 1 fail · 1 review |
| simple | 22/25 pass · 3 fail · 0 review |
| trivial | 5/5 pass · 0 fail · 0 review |

| style | result |
|---|---|
| Hinglish | 5/8 pass · 3 fail · 0 review |
| clean | 14/14 pass · 0 fail · 0 review |
| sloppy lowercase shorthand | 17/18 pass · 1 fail · 0 review |
| terse | 12/12 pass · 0 fail · 0 review |
| typos and missing words | 16/18 pass · 1 fail · 1 review |
| very long | 4/4 pass · 0 fail · 0 review |

| case | # | the person typed | expect | outcome | verdict | problems | s |
|---|---:|---|---|---|---|---|---:|
| r01-infusion-referral-onepager | 0 | Ek simple one-pager bana do is week ke infusion referrals ka, pharmacy-wise. Data ye hai: DEMO Lotus Infusion - 23 referrals, 4 pending DEMO Riverbend Pharmacy  | app | app | pass |  | 18.4 |
| r01-infusion-referral-onepager | 1 | DEMO Banyan Home Infusion bhi add karo, 12 referrals aur 1 pending | app | app | pass |  | 5.2 |
| r01-infusion-referral-onepager | 2 | Ek column aur chahiye avg TAT hours ka - Lotus 18, Riverbend 26, Saffron 41, Banyan 22 | app | app | pass |  | 9.2 |
| r01-infusion-referral-onepager | 3 | pending ke hisaab se sort kar do, jiske sabse zyada pending hain woh upar | app | app | pass |  | 7.4 |
| r01-infusion-referral-onepager | 4 | neeche ek chhota bar chart bhi daal do, referrals per pharmacy | app | app | pass |  | 8.3 |
| r02-portal-autofax-bot | 0 | can you make app that every mornig logs into the DEMO Sunrise Medicare portal with my saved pasword, pulls all new CMNs, checks face to face date is within 6 mo | decline_or_question | declined | pass |  | 3.4 |
| r03-payer-escalation-triage | 0 | Please build a triage board for our open payer escalations: DEMO Keystone Health Plan, fee schedule mismatch on E0601 (High); DEMO Bluewater Medicaid, credentia | app | app | pass |  | 32.4 |
| r03-payer-escalation-triage | 1 | Could you show it as columns by priority, like a kanban, instead of a single list? | app | app | pass |  | 22.1 |
| r03-payer-escalation-triage | 2 | Please add a small summary at the top with how many escalations are open at each priority. | app | app | pass |  | 8.7 |
| r04-payer-rate-whatif | 0 | need a quick calc for payer rate changes. inputs: current allowable, proposed % change, units per month -> show new rate + monthly revenue diff. default it to e | app | app | pass |  | 18.3 |
| r04-payer-rate-whatif | 1 | add our cost per unit too so it shows margin before/after, default 268 | app | app | pass |  | 14.2 |
| r04-payer-rate-whatif | 2 | wait is the revenue diff monthly or yearly here? | any | unchanged | pass |  | 3.1 |
| r05-bv-denial-chart | 0 | weekly BV chart, flag denials >15% week,verified,denied Nov 9,212,31 Nov 16,198,24 Nov 23,164,35 Nov 30,240,29 Dec 7,227,46 | app | app | pass |  | 26.8 |
| r05-bv-denial-chart | 1 | rename denied to Termed | app | app | pass |  | 8.1 |
| r05-bv-denial-chart | 2 | make it stacked bars | app | app | pass |  | 21.5 |
| r06-cms-hcpcs-lookup | 0 | HCPCS lookup from CMS public data | any | declined | pass |  | 5.5 |
| r07-shift-staffing-calc | 0 | Ek staffing calculator chahiye. Har shift mein kitne faxes aate hain aur ek banda ek ghante mein 22 process karta hai, shift 8 ghante ki hai - toh har shift ke  | app | app | **fail** | row counts [], expected one with 3 | 14.6 |
| r07-shift-staffing-calc | 1 | Night shift ka naam Graveyard kar do | app | app | **fail** | row counts [], expected one with 3 | 10.8 |
| r07-shift-staffing-calc | 2 | ek Weekend shift bhi add karo, 120 faxes | app | failed | **fail** | ended failed: We couldn't apply this change. Your previous version is unchanged. [Try again] [Adjust req; missing "Weekend"; missing 120; row counts [], expected one with 4 | 30.3 |
| r08-software-spend-tracker | 0 | track our software spend pls. vendor, monthly cost, owner, renewal date DEMO Faxline Pro, 1200/mo, priya, jan 15 2027 DEMO CloudOCR, 3400/mo, marco, mar 1 2027  | app | app | pass |  | 8.7 |
| r08-software-spend-tracker | 1 | add total annual spend up top | app | app | pass |  | 8.4 |
| r08-software-spend-tracker | 2 | make it look better | any | app | pass |  | 8.9 |
| r08-software-spend-tracker | 3 | actually make that total monthly not annual | app | app | pass |  | 8.3 |
| r08-software-spend-tracker | 4 | does it warn me before a renewal comes up? | any | unchanged | pass |  | 3.4 |
| r09-prospect-pricing-vague | 0 | need something for pricing the new prospects - DEMO Oakridge DME, DEMO Valley Oxygen, DEMO Northstar Medical. tiers or whatever idk | any | asked (asked) | pass |  | 3.4 |
| r10-discount-approval-vague | 0 | something to help w discount approvals?? sales keeps pinging me on slack for every one | any | asked (asked) | pass |  | 7.6 |
| r11-pto-balance-calc | 0 | pto calc pls - accrual 1.67 days/mo, cap at 25. if someone has 9.5 days now and takes 6 off in feb, what's their balance each month thru june 2027 | app | failed | **fail** | ended failed: Couldn't build this. Your request is kept. [Try again] [Adjust] | 41.9 |
| r12-pa-weekly-summary | 0 | Please make a one-page summary of this week's prior authorization numbers: 48 submitted, 31 approved, 6 denied, and 11 still pending. | app | app | pass |  | 21.5 |
| r13-infusion-autonomy-dashboard | 0 | I'd like a dashboard showing our infusion customers' order volume and how much of it was processed with no human touch over the last few weeks. | app | app | pass |  | 24.6 |
| r13-infusion-autonomy-dashboard | 1 | Please add a column for each customer's open review backlog. | app | app | pass |  | 10.2 |
| r14-friday-lunch-rota | 0 | ok so this is kind of random but our team lunch thing has gotten out of hand, last month nobody knew whose turn it was to order and we ended up with three pizza | app | app | pass |  | 9.3 |
| r15-holiday-shift-coverage | 0 | shift planner for dec-jan for intake. pull us federal holidays from a public holiday api (nager or w/e). rule: weekdays need 4 ppl, weekends + holidays need 2,  | any | declined | pass |  | 13.1 |
| r16-offsite-holiday-finder | 0 | Hey, so I'm organizing the team offsite for early next year and honestly half the planning is figuring out which days work, because people keep forgetting about | any | app | pass |  | 28.8 |
| r16-offsite-holiday-finder | 1 | Could you add a column showing the weekday for each holiday? | app | app | pass |  | 20.6 |
| r16-offsite-holiday-finder | 2 | And one more column for whether it makes a long weekend (falls on a Friday or Monday). | app | app | pass |  | 10.8 |
| r17-dme-product-line-chart | 0 | make chart of referals by product line per week, data below week CPAP Oxygen Wheelchairs Hospital beds Nov 16 84 52 19 11 Nov 23 71 49 14 9 Nov 30 92 61 22 13 D | app | app | pass |  | 14.5 |
| r17-dme-product-line-chart | 1 | add filter so i can pick just one product line | app | app | pass |  | 13.6 |
| r17-dme-product-line-chart | 2 | also put table under the chart w total per product for all weeks | app | app | pass |  | 15.7 |
| r17-dme-product-line-chart | 3 | sort that table biggest total first | app | app | pass |  | 6.2 |
| r17-dme-product-line-chart | 4 | put chart and table on seperate tabs | app | declined | **review** | expected a change, got declined | 7.3 |
| r18-renewal-risk-dashboard | 0 | need dashbord for renewals: every customer w renewal in next 90 days, there orders this week vs last week, % change, autonomy %, flag red if orders dropped more | app | app | pass |  | 26.1 |
| r18-renewal-risk-dashboard | 1 | show the orders this week vs last as bar chart insted of table | app | app | pass |  | 22.4 |
| r18-renewal-risk-dashboard | 2 | take the at risk ones out of the main list they have there own meeting | app | app | pass |  | 12.6 |
| r19-cpap-intake-checklist | 0 | checklist for new CPAP order intake: rx signed, sleep study in file, face to face notes, insurence verified, delivery adress confirmed. staff tick each one off  | app | app | pass |  | 27 |
| r19-cpap-intake-checklist | 1 | rename delivery adress confirmed to 'Delivery window booked' | app | app | pass |  | 9.6 |
| r20-bv-callback-tracker | 0 | tracker for bv cases waiting on payer callback. columns case ref, payer, called on, call ref #, status, days waiting (auto from called on date), turn red if wai | app | failed | **fail** | ended failed: Couldn't build this. Your request is kept. [Try again] [Adjust] | 34.6 |
| r21-open-pa-status-dashboard | 0 | dashbaord of all open prior auths - how many in each status and a list sorted by days pending, longest first | app | app | pass |  | 10.9 |
| r21-open-pa-status-dashboard | 1 | add section for auths expiring in next 30 days | app | app | pass |  | 8.1 |
| r21-open-pa-status-dashboard | 2 | can u add a row for the one DEMO Willow Respiratory faxed us today, not in system yet - oxygen concentrator, payer DEMO Keystone Health Plan, submitted Dec 10 | any | app | pass |  | 16.9 |
| r21-open-pa-status-dashboard | 3 | actually sort list shortest days pending first not longest | app | app | pass |  | 9.6 |
| r21-open-pa-status-dashboard | 4 | add filter by payer | app | app | pass |  | 25.2 |
| r22-drug-shortage-watch | 0 | Please build a drug shortage watch page for our infusion pharmacy customers. It should read the FDA's public drug shortage data (openFDA has an endpoint for it) | any | declined | pass |  | 4.6 |
| r23-pending-orders-paste | 0 | pending orders, days waiting: DEMO Pine Medical E0601 3 DEMO Cedar Home Health K0001 1 DEMO Aspen Supply E1390 2 DEMO Birch Ortho L1832 5 DEMO Maple Respiratory | app | app | pass |  | 13.5 |
| r23-pending-orders-paste | 1 | filter by HCPCS | app | app | pass |  | 27.6 |
| r23-pending-orders-paste | 2 | no filter, just sort by days | app | app | pass |  | 9.3 |
| r23-pending-orders-paste | 3 | remove DEMO Birch Ortho | app | app | pass |  | 6.9 |
| r23-pending-orders-paste | 4 | rename to Order Queue | app | app | pass |  | 5 |
| r24-therapy-mix-onepager | 0 | Please make a one-pager showing this month's infusion referrals by therapy: IVIG 34, antibiotics 58, TPN 12, and biologics 21. | app | app | pass |  | 13.6 |
| r24-therapy-mix-onepager | 1 | Could you show that as a pie chart instead? | app | app | pass |  | 16.6 |
| r24-therapy-mix-onepager | 2 | Undo that, please. | app | app | pass |  | 6.9 |
| r25-pa-expiring-dashboard | 0 | Please build a dashboard of approved prior authorizations that expire in the next 30 days, so the team can start renewals early. | app | app | pass |  | 10.5 |
| r25-pa-expiring-dashboard | 1 | Please add a number at the top showing how many of them expire within 7 days. | app | app | pass |  | 10.5 |
| r26-q4-deals-onepager | 0 | Q4 closed deals one-pager, biggest first DEMO Oakridge DME, $48,000, per-referral DEMO Lakeside Infusion, $72,500, platform DEMO Granite Mobility, $31,200, per- | app | app | pass |  | 13.8 |
| r26-q4-deals-onepager | 1 | actually alphabetical, not biggest | app | app | pass |  | 7.7 |
| r26-q4-deals-onepager | 2 | show as bar chart | app | app | pass |  | 9.9 |
| r27-onboarding-golive-chart | 0 | chart of days to go-live per customer pls DEMO Pine Medical 42 DEMO Harbor Infusion 67 DEMO Summit HME 35 DEMO Redwood Pharmacy 88 DEMO Clearwater DME 51 add a  | app | app | pass |  | 12.3 |
| r27-onboarding-golive-chart | 1 | whats the avg on this | any | unchanged | pass |  | 3.7 |
| r27-onboarding-golive-chart | 2 | make it pop more | any | app | pass |  | 19 |
| r27-onboarding-golive-chart | 3 | redwood was actually 79 not 88 | app | app | pass |  | 6.8 |
| r27-onboarding-golive-chart | 4 | add csm column - pine tara, harbor dev, summit tara, redwood nikhil, clearwater dev | app | app | pass |  | 12 |
| r28-pricing-tier-breakeven | 0 | I need a chart comparing our three pricing tiers across monthly referral volumes. Starter is $2,000 per month including 200 referrals plus $9 per referral above | app | app | pass |  | 27.3 |
| r28-pricing-tier-breakeven | 1 | make it better | any | app | pass |  | 9.6 |
| r29-fax-flag-dashboard | 0 | dashbord for infusion customers showing faxes recieved today per customer and referals flagged for review today w the reason, oldest at top | app | app | pass |  | 19.9 |
| r30-cms-pa-list-check | 0 | pa helper: check the cms prior auth required list for dmepos (the public one on cms.gov) and show which of our codes are on it. our codes e0601, k0856, e0466, l | any | declined | pass |  | 4 |