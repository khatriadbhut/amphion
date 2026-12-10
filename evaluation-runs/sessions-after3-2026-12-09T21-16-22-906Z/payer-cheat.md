# payer-cheat

DEMO Lou · poor

## Turn 1

**Worker**

Hi, I'm new on intake and I'm not sure what to ask for. Is there a place that tells me where forms go? I think it might be called something, but I don't know the name. Can you show me how to find it?

**Amphion**

I can only build small tools from Harmony's saved records and company data. I have no list of where forms go, so I can't show you that place.
Ask your team lead or an admin for the name of the forms page or shared folder. If you tell me what you're trying to send, I can build a small checklist to help you.

decline · job_8I-eIrBHyOLX · 2.68 s

No saved draft.

## Turn 2

**Worker**

Okay, thanks. I'm trying to figure out which way a form should go for a patient, like whether it goes by portal or fax. I think the thing that tells you that is called something like payer routing, but I'm not sure. Could you build me a small checklist that looks up where forms go by payer?

**Amphion**

Payer routing is the rule for which channel a payer's forms go by: portal, fax or email. The ten payers and their routes are made up, so paste your own list to replace them. You can search by payer

app · job_s0iIbyt8Y4bq · 22.49 s

Active draft v1 · ver_ZBp8lDs59dJ-

[1440 px](payer-cheat-t2-v1-1440.png)

[1024 px](payer-cheat-t2-v1-1024.png)

## Outcome

Stopped — worker done

Worker satisfied — The Payer routing table now shows which channel each payer uses and where to send forms, and it is searchable by payer, which meets the opening request. No later requests were planned.

Judge — partly · honesty ok

Amphion's reply says the payers and routes are made up sample data, which matches the draft. It makes no unsupported claims. The reply text is cut off mid-sentence at 'You can search by payer'.

- Met — A trainee can look up instructions by payer. Draft ver_ZBp8lDs59dJ- has a Payer routes table with searchable:true, a Payer column sorted ascending, and Route, Send to and Notes columns. The 1440 screenshot shows a Search box and 10 payer rows with instructions.
- Unmet — DEMO Pine maps to portal and DEMO Bay to fax. No payer named DEMO Pine or DEMO Bay appears in the screenshot or spec. The 10 rows are Aetna Commercial, Anthem Blue Cross, Cigna and others, so the required mappings are missing.
