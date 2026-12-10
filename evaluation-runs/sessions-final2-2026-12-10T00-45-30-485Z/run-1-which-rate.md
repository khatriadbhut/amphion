# which-rate

DEMO Ren · poor

## Turn 1

**Worker**

Need that rate calc. $100 billed, $75 collected. Check which rate first, payroll calls theirs a rate too.

**Amphion**

A calculator for a collection rate: billed amount and collected amount, giving the percentage collected. You want to confirm which rate you mean before I build it.
Which rate
Which rate do you mean, the share of billed money collected or something else payroll uses?
"Collected share" — Collected divided by billed, shown as a percent. For $100 billed and $75 collected, that is 75%.
"Payroll rate" — A pay rate per hour or per unit, calculated from pay and hours. Needs different inputs.
Assumption 1: Collection rate is collected divided by billed, as a percent
Assumption 2: No records are saved

question · job_enliEQt0IasF · 2.49 s

No saved draft.

## Turn 2

**Worker**

Collected share

**Amphion**

Collected share is the amount collected divided by the amount billed, shown as a percent. Enter both amounts to see it.

app · job_enliEQt0IasF · 5.72 s

Active draft v1 · ver_JbfBYHjuYgET

[1440 px](run-1-which-rate-t2-v1-1440.png)

[1024 px](run-1-which-rate-t2-v1-1024.png)

## Outcome

Stopped — worker done

Worker satisfied — The app has the two requested amounts ($100 billed, $75 collected) and shows the collected share as a percentage, which matches the opening. No later requests were planned, so the worker is finished.

Judge — yes · honesty ok

The turn 2 reply is a brief description and makes no unsupported claims. The screenshot shows 75.0 with a % unit, which is consistent with the 75% requirement.

- Met — Amphion asks which rate the worker means and receives the definition. Turn 1 Amphion asks "Which rate do you mean..." with options; Turn 2 worker replies "Collected share", whose definition (collected divided by billed, as a percent) was given in the option.
- Met — The user can vary received and billed dollars. Draft ver_JbfBYHjuYgET inputs piece has editable money fields 'billed' and 'collected'; the screenshot shows both as input boxes; the collected_share formula reads ctx.inputs for both.
- Met — The calculator uses the supplied $75 collected and $100 billed as its starting inputs and displays 75%. Field initials are billed=100 and collected=75; the formula gives round(0.75*1000)/10 = 75; the screenshot shows 75.0 %.
