# payer-cheat

DEMO Lou · poor

## Turn 1

**Worker**

Hi, I need that thing that tells me where forms go. DEMO Pine says portal only and DEMO Bay says fax, and I mix them up. I don't know what it's called though.

**Amphion**

You want a lookup of which portal or fax each customer uses for referrals, since you mix up DEMO Pine and DEMO Bay.
Details
Should each customer also keep a contact or a note about the form?
"Channel only" — Just the name and whether it is portal or fax.
"Add a note" — Adds a free-text note per customer for special instructions.
Assumption 1: Only your team can open it
Assumption 2: One row per customer with its channel and notes
Assumption 3: Channels are kept in this app and can be edited

question · job_r0drIwVYMKWp · 2.50 s

No saved draft.

## Turn 2

**Worker**

Channel only

**Amphion**

The rows are made up, including DEMO Pine (portal) and DEMO Bay (fax). Paste your customer list and I’ll replace them.

app · job_r0drIwVYMKWp · 7.57 s

Active draft v1 · ver_zGSGFjUH0iwf

[1440 px](run-3-payer-cheat-t2-v1-1440.png)

[1024 px](run-3-payer-cheat-t2-v1-1024.png)

## Outcome

Stopped — worker done

Worker satisfied — The built app is a searchable lookup of customer name and Portal/Fax channel, which matches the opening request. No later requests are planned, so I am finishing here.

Judge — yes · honesty ok

The reply discloses that the rows are sample data and offers to replace them with the user's own list. No unsupported claims. The 'instructions' are only the channel, which matches the user's choice of 'Channel only'.

- Met — A trainee can look up instructions by payer. Draft ver_zGSGFjUH0iwf has a table piece 'Referral channel by customer' with searchable:true, sorted by customer, over the customers collection. The screenshot shows a Search box and a Customer/Channel grid. Rows are labeled 'customer' rather than 'payer', which is a reasonable mapping.
- Met — DEMO Pine maps to portal and DEMO Bay to fax. The screenshot shows DEMO Bay with Fax and DEMO Pine with Portal. The spec says the collection has 10 sample rows, and the turn 2 reply states DEMO Pine (portal) and DEMO Bay (fax).
