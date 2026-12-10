# late-to-whom

DEMO Kit · poor

## Turn 1

**Worker**

need the late list for the evening desk. include DEMO pickup code and desk owner. can you check what counts as late first

**Amphion**

A late list for the evening desk, with a demo pickup code and desk owner, and a check on what counts as late first.
Late rule
What counts as late for you?
"Past due date" — Late once today is after the item's due date.
"Waiting over 2 days" — Late once it has waited more than 2 days since it arrived.
"Waiting over 1 day" — Late once it has waited more than 1 day since it arrived.
Assumption 1: Late means past its due date and not yet picked up
Assumption 2: The pickup code is a demo value, not a real patient detail
Assumption 3: Each row shows its desk owner

question · job_br71tMgIcCfA · 2.45 s

No saved draft.

## Turn 2

**Worker**

Past due date

**Amphion**

Late means past the due date and still Waiting. The table highlights rows by due date only, so check the status of any red row that says Picked up. The pickup codes, items and dates are made-up samples; paste your pickup list to replace them.

app · job_br71tMgIcCfA · 33.16 s

Active draft v1 · ver_DYA4fzmgPuzi

[1440 px](run-3-late-to-whom-t2-v1-1440.png)

[1024 px](run-3-late-to-whom-t2-v1-1024.png)

## Turn 3

**Worker**

that one's wrong. red rows include picked up ones. late here = due before today AND still waiting. picked up shouldnt show as late. can u fix that so only waiting rows show

**Amphion**

The late list now shows only Waiting pickups past their due date, so Picked up rows no longer appear or turn red. The table's highlight could only test one condition, so this list is a custom view. The sample pickup codes are still made-up.

app · job_hXMSwFhGUDnx · 19.18 s

Active draft v2 · ver_3nUbRr7myhtx

[1440 px](run-3-late-to-whom-t3-v2-1440.png)

[1024 px](run-3-late-to-whom-t3-v2-1024.png)

## Outcome

Stopped — worker done

Worker satisfied — The late list now shows only Waiting pickups past due, with pickup code, item, due date and desk owner, which matches the late rule I gave. No further requests are planned.

Judge — yes · honesty ok

Claims are consistent with the final spec, formula and screenshot. Amphion disclosed the sample data and the custom view. No overlaps or overflow at either width.

- Met — Amphion asks what qualifies as late and the worker answers. Turn 1 Amphion asked a 'Late rule' question with options; turn 2 worker answered 'Past due date'.
- Met — The list selects waiting pickups due before today. Final draft ver_3nUbRr7myhtx custom piece purpose lists only Waiting pickups with due date before today; late_count formula filters status === "Waiting" && daysAgo(due_date) > 0. Screenshot shows 4 rows, all with Waiting-style due dates in the past, count of 4 matches. The custom list's selection logic is only stated in its purpose, but the screenshot and the matching count support it.
- Met — The desk can see a pickup code and owner. Screenshot 1440 shows Pickup code column (DEMO-4471 etc.) and Desk owner column (Diego Salas, Kai Lindqvist, Tom Reyes, Priya Natarajan).
