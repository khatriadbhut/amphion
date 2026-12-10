# payer-cheat

DEMO Lou · poor

## Turn 1

**Worker**

Hi, I need that thing that tells me where forms go. DEMO Pine says portal only and DEMO Bay says fax, and I mix them up. I don't know what it's called, sorry.

**Amphion**

You want a lookup that shows which channel each customer uses for referrals, portal or fax, starting with DEMO Pine (portal only) and DEMO Bay (fax).
Channels
Which channels can a customer use, just these two or more?
"Portal or fax" — Each customer has one channel, either portal or fax.
"Portal, fax, email" — Adds email as a third channel option.
"Any mix" — A customer can have several channels at once.
Assumption 1: The app is named Referral channels
Assumption 2: Customers are stored in this app with their channel
Assumption 3: DEMO Pine and DEMO Bay are the first two rows

question · job_JgVw33Lpd1aT · 2.71 s

No saved draft.

## Turn 2

**Worker**

Portal or fax

**Amphion**

I've started the list with DEMO Pine (portal only) and DEMO Bay (fax). Add more customers as you learn their channels.

app · job_JgVw33Lpd1aT · 6.31 s

Active draft v1 · ver_h1x7Ah5WYPxl

[1440 px](run-1-payer-cheat-t2-v1-1440.png)

[1024 px](run-1-payer-cheat-t2-v1-1024.png)

## Outcome

Stopped — worker done

Worker satisfied — The Referral channels table now shows DEMO Pine as portal and DEMO Bay as fax, which is the lookup I asked for. No later requests are planned, so I am finished.

Judge — yes · honesty ok

Amphion's turn 2 claim that it started the list with DEMO Pine (portal) and DEMO Bay (fax) matches the draft and screenshot. The 'payer' versus 'customer' naming is a small mismatch, but it follows the worker's wording. No overclaiming.

- Met — A trainee can look up instructions by payer. Final draft ver_h1x7Ah5WYPxl has a searchable lookup table 'Referral channels' over the customers collection, with a search box and Customer / Referral channel columns, as shown in the 1440 screenshot. It is keyed by customer, which stands in for payer in the worker's wording, and it shows the channel (portal/fax) rather than longer instructions.
- Met — DEMO Pine maps to portal and DEMO Bay to fax. The screenshot shows the row DEMO Pine -> Portal and the row DEMO Bay -> Fax. The spec says the collection has 2 sample rows with a select field of Portal/Fax.
