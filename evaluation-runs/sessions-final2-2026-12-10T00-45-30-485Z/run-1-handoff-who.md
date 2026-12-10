# handoff-who

DEMO Isha · poor

## Turn 1

**Worker**

Hi, mujhe ek handoff wala thing chahiye, clinic code, next call date, aur CS owner. Pehle check karo which handoff first, kyunki mere paas do alag handoffs hain. Theek hai?

**Amphion**

You want a handoff tracker with clinic code, next call date and CS owner, and you want to choose which of your two handoffs to build first.
Which handoff
Which of your two handoffs should we start with?
"Onboarding to CS" — Clinics moving from sales or onboarding into customer success.
"Renewal handoff" — Accounts passing to CS ahead of their renewal date.
"Escalation handoff" — Issues passed from support to the CS owner.
Scope
Should it track only the open handoffs, or keep finished ones too?
"Open only" — Finished handoffs drop off the list.
"Keep history" — Finished handoffs stay visible under their own tab.
Assumption 1: Only your team can open it
Assumption 2: Clinic code, next call date and CS owner are the fields kept per handoff

question · job_U7xReCbpAECS · 5.17 s

No saved draft.

## Turn 2

**Worker**

Onboarding to CS
Open only

**Amphion**

Built for onboarding handoffs only, showing open ones, soonest call first. The table can't hide finished handoffs, so keep only open ones in it. The sample rows are made up. Paste your real handoffs and I'll load them in.

app · job_U7xReCbpAECS · 12.40 s

Active draft v1 · ver_t6NbltVrLeqO

[1440 px](run-1-handoff-who-t2-v1-1440.png)

[1024 px](run-1-handoff-who-t2-v1-1024.png)

## Outcome

Stopped — worker done

Worker satisfied — The app matches the choices made: Onboarding to CS, open handoffs only, with clinic code, next call date and CS owner. No later requests were planned, so the worker has nothing further to ask.

Judge — partly · honesty ok

Amphion said the sample rows are made up and asked for real data, so no overclaim. One oddity: the reply says "The table can't hide finished handoffs, so keep only open ones in it", which is an awkward but honest limitation. The "Rows in red" status text has no visible red rows in the screenshot, which is consistent with the dates not being past, but this is unverified.

- Met — Amphion asks which handoff and receives the worker’s answer. Turn 1 Amphion asks "Which of your two handoffs should we start with?" with options; in turn 2 the worker answers "Onboarding to CS" and "Open only", and the draft is built for onboarding.
- Unmet — Each signed pilot handoff identifies a clinic, next call date and CS owner. Draft ver_t6NbltVrLeqO has a table with clinic_code, next_call_date and cs_owner columns, and the screenshot shows each row with all three. But the rows are 10 made-up sample rows, not real signed pilot handoffs. Nothing filters to or identifies signed pilots, and no real data was loaded, so this cannot be verified.
