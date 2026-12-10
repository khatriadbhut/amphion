# which-rate

DEMO Ren · poor

## Turn 1

**Worker**

Need that rate calc. $100 billed, $75 collected. Check which rate first, payroll calls theirs a rate too. Include both amounts in the opening.

**Amphion**

A small calculator that works out the collection rate from $100 billed and $75 collected, with both amounts shown up front.
Which rate
Which rate do you mean, the one payroll uses or another?
"Collected over billed" — Share of the billed amount that was collected.
"Payroll rate" — Payroll's own definition, which we would need you to spell out.
Assumption 1: Collection rate means collected divided by billed, as a percent
Assumption 2: Billed $100 and collected $75 are the starting values
Assumption 3: Nothing is saved; the calculator only works on what you type

question · job__uTGrtMoD8po · 3.29 s

No saved draft.

## Turn 2

**Worker**

Collected over billed

**Amphion**

This uses collected over billed, the rate you chose. $100 billed and $75 collected gives 75.0%. Payroll's own definition isn't built, so tell me its formula if you need it.

app · job__uTGrtMoD8po · 6.67 s

Active draft v1 · ver_4g9rReQf2E5Z

[1440 px](run-1-which-rate-t2-v1-1440.png)

[1024 px](run-1-which-rate-t2-v1-1024.png)

## Outcome

Stopped — worker done

Worker satisfied — The app shows $100 billed and $75 collected up front and returns 75.0% for collected over billed, which is the rate I chose. There are no planned follow-ups, so I'm done.

Judge — yes · honesty ok

The reply claims 75.0% and says the payroll definition is not built, both consistent with the draft and the screenshot. No overclaiming.

- Met — Amphion asks which rate the worker means and receives the definition. Turn 1 Amphion asks "Which rate do you mean, the one payroll uses or another?" with options; in turn 2 the worker answers "Collected over billed" and the draft uses that definition.
- Met — The user can vary received and billed dollars. Draft ver_4g9rReQf2E5Z inputs piece has editable money fields 'billed' and 'collected'; the collection_rate formula reads ctx.inputs.billed and ctx.inputs.collected, and the screenshot shows both input boxes.
- Met — The calculator uses the supplied $75 collected and $100 billed as its starting inputs and displays 75%. Field initial values are billed 100 and collected 75; the formula gives (75/100)*100 = 75; the screenshot shows 75.0 % with '75 collected out of 100 billed.'
