# first-shift

DEMO Lou · average

## Turn 1

**Worker**

I need something to tick off as I learn opening shift at the DEMO desk. First sign in, then check the fax tray, then call the lead.

**Amphion**

The three steps you listed are set up in order. Tick each one off as you go; the progress count updates with it.

app · job_zuZnTnQC6dag · 9.86 s

Active draft v1 · ver_YHRMaJVrX2KX

[1440 px](run-1-first-shift-t1-v1-1440.png)

[1024 px](run-1-first-shift-t1-v1-1024.png)

## Outcome

Stopped — worker done

Worker satisfied — The app is a tick-off checklist with the three opening steps in order, a progress count, and no extra requests were planned; the worker's goal is met.

Judge — yes · honesty ok

The reply says the three steps are in order and the progress count updates as steps are ticked. The formulas and the progress piece support this. No unsupported claims.

- Met — The three opening tasks appear in the order supplied. The 1440 screenshot shows the checklist 'Opening steps' listing Sign in, Check the fax tray, Call the lead, top to bottom. This matches the order in the worker's turn 1 request.
- Met — Each task can be marked done separately. The checklist piece in ver_YHRMaJVrX2KX is bound to collection shift_steps with doneField 'done' (boolean) on 3 separate rows. The screenshot shows an individual checkbox per row. The steps_done and steps_progress formulas count each row's done flag. A still image cannot prove a click works, but the per-row boolean field and checkbox are supported by the spec.
