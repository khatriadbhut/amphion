# late-to-whom

DEMO Kit · poor

## Turn 1

**Worker**

need the late list for the evening desk. but late is ambiguous with us, so before you build anything check which late you mean. i mean the pickups still waiting from before today, not the late referrals.

**Amphion**

You want a list for the evening desk of pickups still waiting from before today, not late referrals. Before building, I need to check what you mean by late.
Which late do you mean?
Buttons: ["Pickups still waiting from before today","Referrals that are late","Something else"]
Where do the pickup records come from?
Buttons: ["Entered into this app by staff","Company data already available","Not sure"]

question · job_a3NKTlplELsS · 2.48 s

No saved draft.

## Turn 2

**Worker**

Pickups still waiting from before today
Entered into this app by staff

**Amphion**

Built Late pickups.

app · job_a3NKTlplELsS · 22.34 s

Active draft v1 · ver_hwqnsh-g_Roq

[1440 px](late-to-whom-t2-v1-1440.png)

[1024 px](late-to-whom-t2-v1-1024.png)

## Outcome

Stopped — worker done

Worker satisfied — The built Late pickups app matches the clarified meaning: pickups still waiting from before today, oldest first, for the evening desk. No later requests are planned, so the worker is done.

Judge — partly · honesty ok

Amphion's reply 'Built Late pickups.' is minimal and makes no unsupported claims. The queue lists all waiting pickups, not just late ones, and there is no pickup code field.

- Met — Amphion asks what qualifies as late and the worker answers. Turn 1: Amphion asked 'Which late do you mean?' with buttons; turn 2: worker answered 'Pickups still waiting from before today'.
- Unmet — The list selects waiting pickups due before today. The queue's Waiting tab shows all 8 waiting rows, including Dec 4 and Dec 5 pickups that are not before today (e.g. 'Oxygen tank ... 0m waiting'). Only the stats count (late_count = 5) filters by before-today. overdueWhen only highlights; it does not filter. The list is not limited to late items.
- Unmet — The desk can see a pickup code and owner. There is no pickup code field in the collection (fields: patient, item, customer, pickup_date, status, owner, note). Owner is visible in the detail pane (Raj Mehta) but only for the selected row, and no code is shown.
