# which-rate

DEMO Ren · poor

## Turn 1

**Worker**

hey, I need a rate calculator for the sheet. before you start, check which rate I mean, because payroll and collections both use that same phrase and I don't want you building the wrong one.

**Amphion**

A rate calculator for a spreadsheet, but the request could mean a payroll rate or a collections rate, so the app's purpose needs confirming first.
Which rate do you mean?
Buttons: ["Payroll rate","Collections rate","Something else"]

question · job_PgcRjwi-IVYj · 2.26 s

No saved draft.

## Turn 2

**Worker**

Collections rate

**Amphion**

Built Collections rate.

app · job_PgcRjwi-IVYj · 10.64 s

Active draft v1 · ver_6xbVux2Q1q7X

[1440 px](which-rate-t2-v1-1440.png)

[1024 px](which-rate-t2-v1-1024.png)

## Outcome

Stopped — worker done

Worker satisfied — The app is a collections rate calculator (amount collected divided by amount billed, shown as a percentage), which matches the opening request. There are no later requests planned, so the conversation is finished.

Judge — partly · honesty ok

The reply 'Built Collections rate.' makes no unsupported claims. The starting amounts give 85%, so the 75% criterion fails.

- Met — Amphion asks which rate the worker means and receives the definition. Turn 1 Amphion asked 'Which rate do you mean?' with buttons; in turn 2 the worker answered 'Collections rate' and the app was built as Collections rate.
- Met — The user can vary received and billed dollars. Draft ver_6xbVux2Q1q7X has an inputs piece with editable money fields 'billed' and 'collected'; the screenshot shows both as input boxes, and collections_rate reads both from ctx.inputs.
- Unmet — The starting amounts produce 75%. Initial values are billed 10000 and collected 8500; the formula gives 85.0, and the screenshot shows 85.0%, not 75%.
