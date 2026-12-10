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

Built from your pasted schedule: two desks, with blank cells as open slots. The note line and the header row were not added as rows, and the stray spaces around Gold and DEMO Fax were removed.

app · job_1lJQ6H9igpmh · 16.41 s

Active draft v1 · ver_ylsYLyOENapv

[1440 px](run-1-rota-paste-t1-v1-1440.png)

[1024 px](run-1-rota-paste-t1-v1-1024.png)

## Outcome

Stopped — worker done

Worker satisfied — The shift plan matches the pasted rows: DEMO Fax has Blue AM and Gold PM, DEMO Calls has an open AM slot and Blue PM, and the header and note were not added as rows. No planned follow-ups remain.

Judge — yes · honesty ok

The reply's claims match the draft and screenshot. The header row and note were excluded, and the stripped spaces are not visible in the screenshot but are plausible. The reply says 'two desks', which is accurate.

- Met — DEMO Fax shows Blue in AM and Gold in PM. The 1440px screenshot shows the DEMO Fax row with Blue under AM and Gold under PM. Draft ver_ylsYLyOENapv has a Shift plan collection with 2 sample rows and Blue/Gold select fields.
- Met — DEMO Calls shows AM open and Blue in PM. The screenshot shows the DEMO Calls row with a dash (empty) under AM and Blue under PM. The open_slots formula counts 1 open slot, and the stat card shows 1.
- Met — The pasted note is not treated as another shift. The table has only 2 rows (DEMO Fax, DEMO Calls). The note line '(blank = open; not same as above)' does not appear as a row. The spec says 2 sample rows.
