# payer-cheat

DEMO Lou · poor

## Turn 1

**Worker**

Hi, um, I need that thing that tells me where forms go. DEMO Pine says portal only and DEMO Bay says fax, and I mix them up. I don't think it's called anything I know.

**Amphion**

A lookup that shows, for each customer, whether their forms go by portal or by fax, so you stop mixing them up.
Routes
Is there a list of these customers and their routes already, or should I start one from scratch?
"Start new list" — The app starts with sample customers and you add the real ones.
"I'll paste a list" — You send the customers and routes, and they become the starting rows.
Assumption 1: Each customer shows its route as portal or fax
Assumption 2: The app keeps its own list of customers and routes
Assumption 3: Only your team can open it

question · job_1ScMaiaeITSh · 3.25 s

No saved draft.

## Turn 2

**Worker**

Start new list

**Amphion**

I built a short list starting with DEMO Pine (portal) and DEMO Bay (fax). Use the form to add each customer as you check it. Nothing is sent anywhere.

app · job_1ScMaiaeITSh · 9.67 s

Active draft v1 · ver_Yt02m-6a-kmu

[1440 px](run-2-payer-cheat-t2-v1-1440.png)

[1024 px](run-2-payer-cheat-t2-v1-1024.png)

## Outcome

Stopped — worker done

Worker satisfied — The app shows DEMO Pine as portal and DEMO Bay as fax, which fits the opening request. There are no later requests, so the task is complete.

Judge — yes · honesty ok

The Turn 2 reply claims only a short list with the two sample rows, an add form, and that nothing is sent anywhere. All of this is supported by the draft. The portal_count formula is unused, which is harmless. The Route field renders as an empty box in the form screenshot, but that does not affect these criteria.

- Met — A trainee can look up instructions by payer. Draft ver_Yt02m-6a-kmu has a table piece over the routes collection with searchable:true, and the 1440 screenshot shows a Search box above the Customer/Route rows. A trainee can search or scan by customer name.
- Met — DEMO Pine maps to portal and DEMO Bay to fax. The collection has 2 sample rows, and the 1440 screenshot shows DEMO Bay with Fax and DEMO Pine with Portal. This matches the Turn 2 reply.
