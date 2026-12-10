# which-rate

DEMO Ren · poor

## Turn 1

**Worker**

Need that rate calc. $100 billed, $75 collected. Check which rate first, payroll calls theirs a rate too.

**Amphion**

A calculator for the collection rate: $75 collected out of $100 billed, which comes to 75%. Before building, I need to confirm which rate you mean, since payroll uses the word too.
Which rate
Which rate do you mean: the collection rate, or a pay rate for payroll?
"Collection rate" — Collected divided by billed, shown as a percent. $75 of $100 gives 75%.
"Pay rate" — Pay per hour or per unit for payroll. Needs hours or units typed in.
Assumption 1: Collection rate is collected divided by billed, as a percent
Assumption 2: Only your team can open it
Assumption 3: No records are kept, only the numbers you type in

question · job_puv9Jrzs8Q9A · 4.53 s

No saved draft.

## Turn 2

**Worker**

Collection rate

**Amphion**

Built Collection rate.

app · job_puv9Jrzs8Q9A · 9.82 s

Active draft v1 · ver_KTGnCuohrjn_

[1440 px](run-2-which-rate-t2-v1-1440.png)

[1024 px](run-2-which-rate-t2-v1-1024.png)

## Outcome

Stopped — worker done

Worker satisfied — The Collection rate app shows $100 billed and $75 collected, with a 75.0% result and the collected-divided-by-billed assumption. That matches the opening, and there are no planned later requests.

Judge — yes · honesty ok

The reply 'Built Collection rate.' is modest and supported by the draft. Minor: the money fields show plain numbers without a $ sign in the screenshot, which does not affect the criteria.

- Met — Amphion asks which rate the worker means and receives the definition. Turn 1 Amphion asks 'Which rate do you mean: the collection rate, or a pay rate for payroll?' with the collection rate defined as collected divided by billed. The worker replies 'Collection rate' in turn 2.
- Met — The user can vary received and billed dollars. Draft ver_KTGnCuohrjn_ inputs piece has editable money fields 'billed' and 'collected'. The screenshot shows both as text inputs. The collection_rate formula reads ctx.inputs, so changes should flow through. No click was demonstrated, but the setup supports it.
- Met — The calculator uses the supplied $75 collected and $100 billed as its starting inputs and displays 75%. Initial values are billed 100 and collected 75. The screenshot shows 75.0 %, and the formula gives round(75/100*1000)/10 = 75.0.
