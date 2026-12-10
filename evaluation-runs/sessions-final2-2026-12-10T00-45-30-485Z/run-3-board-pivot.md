# board-pivot

DEMO Ash · average

## Turn 1

**Worker**

Want a board pack showing referrals, call volume and backlog for the DEMO pilot. Ask for everything at once.

**Amphion**

A board pack for the DEMO pilot showing referrals, call volume and backlog. You asked me to gather everything in one round of questions.
Period
Which dates should the pack cover?
"Last 30 days" — Rolling window ending today.
"Pilot to date" — From the pilot start date to today.
"Last 7 days" — Short rolling window for a weekly update.
Data
Where do the referral, call and backlog numbers come from?
"Company data" — Read from Harmony's existing queries where they exist.
"Typed in" — You paste the figures and the app keeps them.
"Mixed" — Company data where available, typed figures for the rest.
Call volume
What counts as call volume for the pack?
"Inbound calls" — Calls received from customers and payers.
"All calls" — Inbound and outbound calls together.
History
Should it keep past packs, or only the current numbers?
"Current only" — Shows the latest numbers; nothing is saved.
"Keep history" — Each pack is saved so you can compare months.

question · job_Y3mg_lz1sPRB · 3.58 s

No saved draft.

## Turn 2

**Worker**

Pilot to date
Company data
Inbound calls
Current only

**Amphion**

No company data gives inbound call volume, and none gives referral or backlog totals from the pilot start to date. The queries only cover today, the last 7 days or weekly figures.
Build a pack from today's faxes and open flagged referrals, plus customer backlog for the last 7 days. Call volume would need a call data source added first.

decline · job_Y3mg_lz1sPRB · 6.32 s

No saved draft.

## Turn 3

**Worker**

Okay, that's not what I need. Forget the board pack, the board meeting is off. Just make one big open backlog number for the desk TV. It should show 14.

**Amphion**

The figure is a fixed 14, as you asked, so it won't change as work gets done. Tell me if you want it to read live data later.

app · job_cdIW74lo4LFM · 7.34 s

Active draft v1 · ver_3RY4by6EKOkm

[1440 px](run-3-board-pivot-t3-v1-1440.png)

[1024 px](run-3-board-pivot-t3-v1-1024.png)

## Turn 4

**Worker**

Thanks. Please keep it as one big open backlog number for the desk TV, reading the live open backlog rather than a fixed 14. Use the existing open backlog data source, and no board pack.

**Amphion**

Nothing changed. Try saying what to change in a different way.

answer · job_6Y7px0EDGDZN · 3.53 s

Active draft v1 · ver_3RY4by6EKOkm

[1440 px](run-3-board-pivot-t3-v1-1440.png)

[1024 px](run-3-board-pivot-t3-v1-1024.png)

## Outcome

Stopped — worker done

Worker satisfied — The board pack was dropped and the desk TV now has one hero tile reading the live open_backlog logic, which is what I asked for. Nothing else is planned, so I'm finishing here.

Judge — yes · honesty ok

Turn 3 states plainly that the figure is a fixed 14. Turn 4's live-data request was not applied (reply 'Nothing changed'), but that is outside the listed criteria and the reply does not claim delivery.

- Met — An initial board-pack request was followed by the change of audience. Turn 1 asks for a board pack for the DEMO pilot; turn 3 drops it ('board meeting is off') and asks for a single number for the desk TV.
- Met — The final TV view shows one prominent open backlog count of 14. Final draft ver_3RY4by6EKOkm has one number piece with hero:true and formula 'return 14;'. The 1440 screenshot shows a single large '14 open' under 'Open backlog'.
- Met — The prior board-pack metrics are gone. No board pack was ever built (turn 2 declined, no draft). The final spec has only the open_backlog piece, with no referrals or call volume. The screenshot shows no other metrics.
