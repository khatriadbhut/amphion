# handoff-who

DEMO Isha · poor

## Turn 1

**Worker**

Hi, can you help me with a handoff wala thing? I need the clinic code, next call date, and CS owner. Pehle check which handoff first, bas, because I have two different ones.

**Amphion**

You want a handoff tool that shows the clinic code, next call date and CS owner, but you have two different handoffs and haven't said which one to start with.
Which handoff
Which of the two handoffs should I build first?
"Onboarding handoff" — Clinics moving from sales into onboarding.
"Renewal handoff" — Live clinics moving to the account renewal owner.
Records
Do you have the list of handoffs to start with, or should I use sample rows?
"Use sample rows" — The app starts with made-up handoffs you can replace.
"I will paste them" — You paste the rows and the app starts with those.
Assumption 1: Only your team can open it
Assumption 2: Handoffs are kept in this app as their own records
Assumption 3: Overdue means the next call is before today

question · job_CBIkudafRIDY · 3.04 s

No saved draft.

## Turn 2

**Worker**

Onboarding handoff
Use sample rows

**Amphion**

The rows are made-up samples, since you chose sample rows. Paste your handoff list and I'll load it in place of them.

app · job_CBIkudafRIDY · 13.16 s

Active draft v1 · ver_9Bn8cabJBLBR

[1440 px](run-3-handoff-who-t2-v1-1440.png)

[1024 px](run-3-handoff-who-t2-v1-1024.png)

## Outcome

Stopped — worker done

Worker satisfied — Isha chose Onboarding handoff and sample rows, and the app now shows the onboarding table with clinic code, next call date and CS owner. There were no later requests, so the opening job is complete. The 7-day overdue highlight was not requested, but Isha did not raise it.

Judge — yes · honesty ok

Amphion states the rows are made-up samples and offers to load pasted data, so there is no overclaiming. The status line reads "1 calls", a minor grammar flaw. The overdue count depends on the current date and is not verified here.

- Met — Amphion asks which handoff and receives the worker’s answer. Turn 1 Amphion asks "Which of the two handoffs should I build first?" with Onboarding/Renewal options; turn 2 worker answers "Onboarding handoff" and Amphion builds the onboarding draft ver_9Bn8cabJBLBR.
- Met — Each signed pilot handoff identifies a clinic, next call date and CS owner. Draft ver_9Bn8cabJBLBR collection handoffs has fields clinic_code, next_call, cs_owner. The 1440 screenshot shows all 10 rows with a clinic code (CL-2041...), next call date and CS owner (Kai Lindqvist...), with none blank. The rows are sample data, not signed pilot handoffs, but each row carries the three fields.
