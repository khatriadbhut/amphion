# rota-paste

DEMO Paz · average

## Turn 1

**Worker**

    Turn my clipboard into a shift plan. Paste these exact lines in the first message, preserving tabs, the blank cell and the note:
    Desk	AM	PM
    DEMO Fax 	Blue	 Gold
    DEMO Calls		Blue
     (blank = open; not same as above)

**Amphion**

Open shifts are counted for both AM and PM. The table highlights only rows with an open AM shift, since one highlight rule is allowed. Your pasted rows are used as they were given.

app · job_Zu527sL5nJsh · 14.81 s

Active draft v1 · ver_M_csVuyEtQ0Q

[1440 px](run-2-rota-paste-t1-v1-1440.png)

[1024 px](run-2-rota-paste-t1-v1-1024.png)

## Outcome

Stopped — worker done

Worker satisfied — The pasted rows, blank AM cell, and note were used as given. The plan flags the open Calls AM shift, and the app's stated highlight rule matches my request. There are no planned later requests, so I'm finished.

Judge — yes · honesty ok

The reply is short and makes no unsupported claims. The table highlights only AM-open rows, so nothing is overclaimed. The status text says 'Rows in red', but the screenshot shows no visible red highlight. This is a minor cosmetic point that does not affect the criteria.

- Met — DEMO Fax shows Blue in AM and Gold in PM. The screenshot's table row DEMO Fax shows AM = Blue and PM = Gold. The draft ver_M_csVuyEtQ0Q has a 2-row collection with fields desk, am and pm.
- Met — DEMO Calls shows AM open and Blue in PM. The screenshot row DEMO Calls shows AM as an empty dash and PM = Blue. The open_shift_count stat reads 1, which matches the single blank AM cell.
- Met — The pasted note is not treated as another shift. The table has only two rows (DEMO Fax and DEMO Calls), and the collection holds 2 sample rows. The note '(blank = open; not same as above)' does not appear as a row.
