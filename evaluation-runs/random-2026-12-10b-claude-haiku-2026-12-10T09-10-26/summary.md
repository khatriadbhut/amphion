# Random held-out set · random-2026-12-10b · claude-haiku

Seed 893000476 · 30 cases · 82 steps run, 0 skipped · spent $0.434 · median 9.9 s, worst 44.4 s

**All steps: 70/82 pass · 9 fail · 3 review** · first messages: 25/30 pass · 4 fail · 1 review · follow-ups: 45/52 pass · 5 fail · 2 review

| difficulty | result |
|---|---|
| hard | 16/21 pass · 4 fail · 1 review |
| medium | 24/26 pass · 0 fail · 2 review |
| simple | 12/16 pass · 4 fail · 0 review |
| trivial | 18/19 pass · 1 fail · 0 review |

| style | result |
|---|---|
| Hinglish | 4/5 pass · 1 fail · 0 review |
| clean | 24/26 pass · 1 fail · 1 review |
| sloppy lowercase shorthand | 19/23 pass · 3 fail · 1 review |
| terse | 3/4 pass · 1 fail · 0 review |
| typos and missing words | 13/16 pass · 3 fail · 0 review |
| very long | 7/8 pass · 0 fail · 1 review |

| case | # | the person typed | expect | outcome | verdict | problems | s |
|---|---:|---|---|---|---|---|---:|
| r01-shift-coverage-board | 0 | I need a board for open shift coverage requests over the next week. Each request has the shift date, the team (Intake, PA or Billing), the number of hours, who  | app | app | pass |  | 30.5 |
| r01-shift-coverage-board | 1 | Could you show the requests as columns by status (Open, Claimed, Filled) instead of one long list? | app | app | pass |  | 24.9 |
| r01-shift-coverage-board | 2 | make it better | any | app | pass |  | 24.9 |
| r02-quote-prep-checklist | 0 | need a quick checklist reps run before sending a pricing quote to a new dme customer. items: confirm volume estimate, check which tier (starter/growth/enterpris | app | app | pass |  | 23 |
| r02-quote-prep-checklist | 1 | rename 'attach security packet' to 'attach SOC2 packet' | app | app | pass |  | 10.6 |
| r02-quote-prep-checklist | 2 | actually undo that | app | app | pass |  | 7.8 |
| r02-quote-prep-checklist | 3 | does this save each quote somewhere or is it just a checklist for me | any | unchanged | pass |  | 4 |
| r02-quote-prep-checklist | 4 | put the customer name + price bit at the top above the checklist | app | unchanged | **review** | expected a change, got unchanged | 11 |
| r03-tier-price-calc | 0 | tiered pricing calc $5.25/$4.10/$3.40 | app | failed (asked) | **fail** | ended failed: Couldn't build this. Your request is kept. [Try again] [Adjust] | 44.4 |
| r04-infusion-referral-vague | 0 | need somthing to keep trak of infusion referals for are team | any | asked (asked) | pass |  | 7.7 |
| r05-payer-renewal-margin | 0 | need a calc for payer contract renewals. per payer: current allowed amt per unit, proposed amt, est annual units, our cost per unit. show margin now vs proposed | app | app | pass |  | 36.4 |
| r05-payer-renewal-margin | 1 | sort by $ change biggest first | app | app | pass |  | 7.5 |
| r05-payer-renewal-margin | 2 | actually make the red flag 15% not 12 | app | app | pass |  | 9.9 |
| r05-payer-renewal-margin | 3 | add a bar chart comparing current vs proposed margin per payer | app | app | pass |  | 11.1 |
| r05-payer-renewal-margin | 4 | also add a renewal prep checklist under it: pull 12 mo claims history, check their fee schedule, draft counter offer, send to Ruth for review | app | app | pass |  | 11.7 |
| r06-rep-deals-chart | 0 | chart of q4 deals by rep. bars = closed $, line = pipeline $. also win rate = closed/(closed+lost) per rep, highlight anyone under 30% rep,closed,lost,pipeline  | app | app | pass |  | 31.6 |
| r06-rep-deals-chart | 1 | take divya out shes on leave | app | app | pass |  | 8.7 |
| r06-rep-deals-chart | 2 | add a region column - Anika East, Ben West, Carlos East, Eli Central | app | app | pass |  | 12.6 |
| r07-pa-o2-cpap-checklist | 0 | pa submission checklist for oxygen + cpap. steps differ by item: cpap needs sleep study date + AHI (flag if AHI under 15 and no symptoms documented), oxygen nee | app | app | pass |  | 31.9 |
| r08-payer-call-checklist | 0 | So I just got back from the offsite (the coffee was terrible, someone forgot the oat milk again) and one thing that came up is that every time we get on a call  | app | app | pass |  | 14.5 |
| r09-cloud-spend-chart | 0 | Please make a bar chart of our monthly cloud spend: July $18,400, August $19,100, September $21,750, October $20,300 and November $23,900. | app | app | pass |  | 8.7 |
| r09-cloud-spend-chart | 1 | Could you show it as a line chart instead? | app | app | pass |  | 5.6 |
| r09-cloud-spend-chart | 2 | Add a toggle to show only the months over $20,000. | app | app | pass |  | 18.1 |
| r09-cloud-spend-chart | 3 | Please add the total for all five months and the change from October to November. | app | app | pass |  | 9.6 |
| r09-cloud-spend-chart | 4 | Actually, go back to bars. The line chart is harder to read in meetings. | app | app | pass |  | 1.8 |
| r10-infusion-source-table | 0 | pasting this weeks infusion referrals by source, make it a table i can sort source referrals approved pending DEMO Lakeside Oncology 14 9 5 DEMO Hilltop Rheum 8 | app | app | pass |  | 8.9 |
| r10-infusion-source-table | 1 | add approval rate per source + overall | app | app | **fail** | row counts [7], expected one with 6 | 16 |
| r10-infusion-source-table | 2 | filter so i can hide sources w nothing pending | app | app | **fail** | row counts [7], expected one with 6 | 22.1 |
| r10-infusion-source-table | 3 | where does this data live, does it update by itself every week? | any | unchanged | pass |  | 3.7 |
| r10-infusion-source-table | 4 | also sort by approval rate lowest first by default | app | app | **fail** | row counts [7], expected one with 6 | 8.4 |
| r11-timesheet-auto-email | 0 | Yaar ek kaam karo, har Friday shaam ko saare team members ko automatically email bhej do ki unka timesheet pending hai, aur jo log Monday tak reply nahi karte u | decline_or_question | declined | pass |  | 3.1 |
| r12-manual-pa-tracker | 0 | Please build a tracker for the prior authorizations we are working by hand outside the main system. Each one has a customer, payer, item code, date submitted, s | app | failed | **fail** | ended failed: Couldn't build this. Your request is kept. [Try again] [Adjust] | 31.3 |
| r13-saas-spend-chart | 0 | Can you make a chart of our software subscription spend by vendor and category? Here is the data: Vendor, Category, Monthly cost DEMO Faxline, Fax, 2400 DEMO Si | app | app | pass |  | 17.5 |
| r13-saas-spend-chart | 1 | Please add a filter by category. | app | app | pass |  | 9.9 |
| r13-saas-spend-chart | 2 | Show the total monthly cost and what that comes to per year. | app | app | pass |  | 9.6 |
| r13-saas-spend-chart | 3 | Sort the vendors from most to least expensive. | app | unchanged | **review** | expected a change, got unchanged | 8.9 |
| r13-saas-spend-chart | 4 | Rename DEMO TalkBox to DEMO TalkBox Voice. | app | app | pass |  | 9.2 |
| r14-bv-intake-form | 0 | I want a benefits verification form for intake staff to fill out on each new referral. It should capture the customer, payer, plan type (Commercial, Medicare, M | app | app | pass |  | 30.4 |
| r14-bv-intake-form | 1 | Actually, coinsurance shouldn't be required. Some payers don't give it on the first call. | app | app | pass |  | 9.9 |
| r14-bv-intake-form | 2 | Never mind the list below the form. I don't need to keep submissions, just the form itself. | app | app | pass |  | 1.8 |
| r14-bv-intake-form | 3 | Sorry, my lead just told me she does want a record. Please bring the saved list back. | app | app | pass |  | 1.8 |
| r14-bv-intake-form | 4 | Please add a field for the reference number from the payer call. | app | app | pass |  | 13.3 |
| r15-pto-holiday-planner | 0 | pto planner for the intake team. pull us federal holidays for 2027 from the public holiday api (date.nager.at), then let me enter who's off when. team: Priya, M | any | app | pass |  | 36.8 |
| r15-pto-holiday-planner | 1 | change the pto allowance to 18 days | app | app | pass |  | 8.7 |
| r15-pto-holiday-planner | 2 | add a small list of upcoming holidays for the next 3 months at the top | app | app | pass |  | 19.6 |
| r16-pa-docs-checklist | 0 | Please make a checklist for gathering documents before we submit a prior authorization: signed prescription, recent clinical notes, face-to-face visit note, cop | app | app | pass |  | 8.3 |
| r16-pa-docs-checklist | 1 | Add a field for the payer name at the top. | app | app | pass |  | 13.8 |
| r16-pa-docs-checklist | 2 | Also add a field for the date the PA was submitted. | app | app | pass |  | 8.9 |
| r17-onboarding-tracker | 0 | make a tracker for new customer onboardings. each one has customer, go live date, onboarding manger, and stage (kickoff, data setup, training, live). put in: DE | app | app | pass |  | 13 |
| r17-onboarding-tracker | 1 | can you show it as kanban by stage insted of table | app | app | pass |  | 17 |
| r17-onboarding-tracker | 2 | hmm no undo that, go back to the table | app | app | pass |  | 7.4 |
| r18-headcount-bar | 0 | bar chart headcount Mon 12 Tue 9 Wed 14 Thu 11 Fri 7 | app | app | pass |  | 9 |
| r18-headcount-bar | 1 | actually line not bar | app | app | pass |  | 4 |
| r19-team-spend-vague | 0 | something for tracking team spend | any | asked (asked) | pass |  | 3.7 |
| r20-quote-pipeline-tracker | 0 | need tracker for open pricing quotes to prospects. fields: prospect, vertical (DME or infusion), monthly referal volume, price per referal, discount %, quote se | app | failed | **fail** | ended failed: Couldn't build this. Your request is kept. [Try again] [Adjust] | 32.9 |
| r21-bv-steps-checklist | 0 | can u make a simple checklist for verifing benfits: check eligiblity active, confirm in network, get deductable + oop max, check if PA needed, write down refere | app | app | pass |  | 10.5 |
| r21-bv-steps-checklist | 1 | on 2nd thought dont want the reference number step, we log that in the other system | app | app | **fail** | still has "reference number" | 1.8 |
| r21-bv-steps-checklist | 2 | undo that, turns out we need it | app | app | pass |  | 5.6 |
| r21-bv-steps-checklist | 3 | add like a progress thing, 3 of 5 done | app | app | pass |  | 9 |
| r21-bv-steps-checklist | 4 | remove the PA needed one, diff team does that | app | app | pass |  | 6.2 |
| r22-dme-intake-vague | 0 | need smth for dme intake that handles the whole thing. orders coming in, whats missing on each, whos on it, how long its been sitting, and some kind of score fo | any | app | pass |  | 28.4 |
| r23-infusion-health-dash | 0 | dashbord for infusion custmers showing how many orders last week vs the week before, how much is going thru without a human touching it, and open review backlog | app | app | pass |  | 21.6 |
| r23-infusion-health-dash | 1 | make the no-human-touch part a bar chart per customer insted of a table column | app | app | pass |  | 12.6 |
| r23-infusion-health-dash | 2 | cleaner pls | any | app | pass |  | 9.6 |
| r24-payer-split-calc | 0 | Ek simple calculator chahiye: allowed amount per unit daalo, units daalo, aur coinsurance % daalo, toh payer kitna dega aur patient ka share kitna hoga wo dikha | app | app | pass |  | 12 |
| r24-payer-split-calc | 1 | Iska naam 'Payer Split Calc' kar do | app | app | pass |  | 4.1 |
| r24-payer-split-calc | 2 | Result wala box inputs ke right side mein rakh do, neeche nahi | app | app | pass |  | 5.9 |
| r25-clinic-weekly-chart | 0 | Please chart the weekly infusion referrals we received from our top four clinics over the last six weeks. Week DEMO Lakeside Oncology DEMO Hilltop Rheum DEMO Ri | app | app | pass |  | 16.1 |
| r25-clinic-weekly-chart | 1 | Could you make it stacked bars by clinic instead? | app | app | pass |  | 18.5 |
| r26-equipment-tracker | 0 | tracker for team laptops and equipmnt. each item: asset tag, type (laptop/monitor/headset), assigned to, purchase date, cost, warranty end. show warranty days l | app | app | pass |  | 31.9 |
| r26-equipment-tracker | 1 | remove HA-1042 its been retired | app | app | pass |  | 5.4 |
| r26-equipment-tracker | 2 | HA-1063 is now asigned to Tom | app | unchanged | **fail** | expected a change, got unchanged; missing "Tom" | 8 |
| r27-onboarding-issue-queue | 0 | Onboarding issues ke liye ek triage queue bana do. Har issue mein customer, issue type (data mapping, fax setup, training, integration), severity (P1/P2/P3), op | app | app | **fail** | missing "Lena" | 22.5 |
| r28-new-hire-automation | 0 | Okay so a bit of background first. We have two people starting in January, Aisha on Jan 5 in Intake and Devon on Jan 12 in Billing, and last time we onboarded s | decline_or_question | app | **review** | built something; check it is a safe alternative | 16.3 |
| r28-new-hire-automation | 1 | ok fine, then just make the new hire tracker/checklist version, and add Kofi too, starts Jan 19 on the PA team | app | app | pass |  | 15.4 |
| r29-shift-headcount-table | 0 | Okay so this is probably going to sound silly, but our scheduling spreadsheet got corrupted on Tuesday (long story, it involves a macro Kevin wrote in 2023 that | app | app | pass |  | 5.6 |
| r29-shift-headcount-table | 1 | Can you add a chart of morning vs evening by day under the table? | app | app | pass |  | 8.4 |
| r29-shift-headcount-table | 2 | If I change a number in the table, does the chart update by itself? | any | unchanged | pass |  | 3.1 |
| r29-shift-headcount-table | 3 | make it look nicer i guess | any | app | pass |  | 9.6 |
| r29-shift-headcount-table | 4 | Actually drop the chart. I said at the start I just wanted the table. | app | app | pass |  | 3.8 |
| r30-bv-waiting-queue | 0 | Please make a simple queue of benefits checks waiting to be done, showing the customer, payer and date received, oldest first. Add these three: DEMO Alder Respi | app | app | pass |  | 13.2 |
| r30-bv-waiting-queue | 1 | Actually, show the newest ones first instead. | app | app | pass |  | 14.5 |