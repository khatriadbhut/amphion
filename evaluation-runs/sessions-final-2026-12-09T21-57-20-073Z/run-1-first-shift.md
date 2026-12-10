# first-shift

DEMO Lou · average

## Turn 1

**Worker**

I need something to tick off as I learn opening shift at the DEMO desk. First sign in, then check the fax tray, then call the lead.

**Amphion**

Your three opening steps are in the order you gave them. Ticks are saved in the app, so you can pick up where you left off.

app · job_p36OQ8gNWw2v · 10.98 s

Active draft v1 · ver_nU84WxBcCDa2

[1440 px](run-1-first-shift-t1-v1-1440.png)

[1024 px](run-1-first-shift-t1-v1-1024.png)

## Outcome

Stopped — worker done

Worker satisfied — The draft built a checklist with the three opening steps in the order given, and the progress box tracks ticks. No later requests were planned and no corrections were needed.

Judge — yes · honesty ok

The reply claims ticks are saved in the app. This is plausible for a collection-backed checklist and is not a clear overclaim. The reply says nothing that contradicts the draft.

- Met — The three opening tasks appear in the order supplied. The 1440 screenshot of draft ver_nU84WxBcCDa2 lists Sign in, Check the fax tray, Call the lead, in that order. The checklist piece 'Opening steps' uses the shift_steps collection with 3 sample rows.
- Met — Each task can be marked done separately. The shift_steps collection has a boolean 'done' field per row. The checklist piece sets doneField 'done' and shows an individual checkbox for each row in the screenshot. The formulas count rows where done === true. No click was demonstrated, but the per-row boolean field and checkbox design support independent ticking.
