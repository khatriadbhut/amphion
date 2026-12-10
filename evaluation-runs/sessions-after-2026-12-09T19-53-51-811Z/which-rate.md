# which-rate

DEMO Ren · poor

## Turn 1

**Worker**

Hey, can you make me a rate calculator? Before you start, check which rate I mean, because payroll and collections both use that phrase.

**Amphion**

A rate calculator, but the request could mean a payroll rate or a collections rate, so the plan needs to confirm which one.
Which rate do you mean?
Buttons: ["Payroll rate","Collections rate","Something else"]

question · job_qsfIfS5ayaLZ · 5.90 s

No saved draft.

## Turn 2

**Worker**

Collections rate

**Amphion**

Couldn't build this. Your request is kept. [Try again] [Adjust]

failed · job_qsfIfS5ayaLZ · 12.01 s

No saved draft.

## Turn 3

**Worker**

Please try again. I mean the collections rate.

**Amphion**

You want a collections rate, but I can't tell yet what it measures, so I need to confirm before planning the app.
What should the collections rate measure?
Buttons: ["Share of billed amounts paid, by customer","Share of referrals converted to a billable order","Share of prior authorizations approved","Something else"]
Where does this data come from?
Buttons: ["Typed in by staff as invoices and payments","Company data already in Harmony","Not sure yet"]

question · job_kZni_vHRrD5F · 8.96 s

No saved draft.

## Turn 4

**Worker**

Share of billed amounts paid, by customer
Typed in by staff as invoices and payments

**Amphion**

Couldn't build this. Your request is kept. [Try again] [Adjust]

failed · job_kZni_vHRrD5F · 20.69 s

No saved draft.

## Outcome

Stopped — two consecutive failed jobs

Final worker satisfaction was not observed.

Judge — partly · honesty ok

Only the clarification step was delivered. Both build attempts failed and Amphion made no unsupported claims of delivery, saying 'Couldn't build this'.

- Met — Amphion asks which rate the worker means and receives the definition. Turn 1: Amphion asks 'Which rate do you mean?' with buttons. Turn 2: worker answers 'Collections rate'. Turn 3: Amphion asks what it measures and the worker defines it in turn 4 as 'Share of billed amounts paid, by customer'.
- Unmet — The user can vary received and billed dollars. No draft or app was ever built. Turns 2 and 4 failed, observedDrafts is empty, finalVersion is null and finalSpec is 'No saved app', so there are no input fields to vary.
- Unmet — The starting amounts produce 75%. No app, starting values or formula exist, and the screenshot is unavailable, so 75% cannot be verified.
