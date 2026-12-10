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

Your three desk lines are in as pasted, with the trailing spaces trimmed. A blank cell counts as an open slot. Red highlighting marks only blank AM cells, because the app can highlight on one condition.

app · job_GLCyQqYDg1m3 · 17.28 s

Active draft v1 · ver_Is73ERIk92Ls

[1440 px](run-2-rota-paste-t1-v1-1440.png)

[1024 px](run-2-rota-paste-t1-v1-1024.png)

## Outcome

Stopped — worker done

Worker satisfied — The three pasted desk lines were imported, the blank AM cell counts as open, and the red highlight matches the blank AM cells. No planned follow-ups remain, so I am finishing here.

Judge — yes · honesty ok

The reply claims the lines were trimmed and that red highlights mark blank AM cells. The spec has highlight on am empty, which is consistent. The screenshot does not visibly show the red highlight on the DEMO Calls row, but this is not a criterion. The reply does not explicitly mention the note being excluded, but the draft confirms it.

- Met — DEMO Fax shows Blue in AM and Gold in PM. Screenshot table row DEMO Fax shows AM Blue and PM Gold; the collection has 2 sample rows with the fields desk, am and pm.
- Met — DEMO Calls shows AM open and Blue in PM. Screenshot row DEMO Calls shows AM as a dash (blank/open) and PM Blue. The stats show 1 open slot, matching the formula open_slots counting one blank AM cell.
- Met — The pasted note is not treated as another shift. The table shows only two rows (DEMO Fax, DEMO Calls); the note '(blank = open; not same as above)' does not appear as a row. The collection has 2 sample rows.
