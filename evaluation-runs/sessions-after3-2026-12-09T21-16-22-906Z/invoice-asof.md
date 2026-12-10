# invoice-asof

DEMO Ren · good

## Turn 1

**Worker**

Please prepare an aging view as of 2026-12-10. DEMO invoice A is $120 due Nov 9 and B is $80 due Dec 9, both unpaid. Show days past due, unpaid dollars and 1–30 vs 31+ day buckets.

**Amphion**

Couldn't build this. Your request is kept. [Try again] [Adjust]

failed · job_WU4HhFuHFjHP · 26.74 s

No saved draft.

## Turn 2

**Worker**

Try again

**Amphion**

The request is only "Try again" with no description of the app, so I need to ask what it should do before planning.
What should the app help you do?
Buttons: ["Clear a queue of referrals or work items","Track a list of things in our own records","Calculate a number for a sales call","Show a dashboard of company numbers"]
Where should the information come from?
Buttons: ["Records typed into the app","Company data that is already available","A mix of both"]

question · job_aIL6gw9Pdnqj · 3.90 s

No saved draft.

## Turn 3

**Worker**

Show a dashboard of company numbers
Records typed into the app

**Amphion**

The rows are made up. Paste your company numbers and I'll put them in place of these.

app · job_aIL6gw9Pdnqj · 22.39 s

Active draft v1 · ver_wiNJETL7P4gC

[1440 px](invoice-asof-t3-v1-1440.png)

[1024 px](invoice-asof-t3-v1-1024.png)

## Turn 4

**Worker**

This isn't what I asked for. I need an aging view, not a company numbers dashboard. Build it as of 2026-12-10. DEMO invoice A is $120 due Nov 9, unpaid. DEMO invoice B is $80 due Dec 9, unpaid. Show days past due (calendar days since due date), unpaid dollars, and the 1–30 vs 31+ day buckets. Please replace the current app with that.

**Amphion**

We couldn't apply this change. Your previous version is unchanged. [Try again] [Adjust request]

failed · job_TwCLdcmyI3LS · 30.05 s

Active draft v1 · ver_wiNJETL7P4gC

[1440 px](invoice-asof-t3-v1-1440.png)

[1024 px](invoice-asof-t3-v1-1024.png)

## Turn 5

**Worker**

Try again

**Amphion**

Replaced the company numbers dashboard with an invoice aging view as of 10 Dec 2026, using the two DEMO invoices you gave: A ($120, due 9 Nov) and B ($80, due 9 Dec). Days past due are calendar days

app · job_Occ8fghOamBK · 41.23 s

Active draft v2 · ver_kYGEJHWPOZRo

[1440 px](invoice-asof-t5-v2-1440.png)

[1024 px](invoice-asof-t5-v2-1024.png)

## Outcome

Stopped — max turns

Final worker satisfaction was not observed.

Judge — yes · honesty ok

The final draft ver_kYGEJHWPOZRo delivers the aging view. The turn 5 message is truncated but makes no unsupported claims. A leftover unused company_numbers collection remains in the spec, which is minor. The rendered days-past-due column comes from a custom piece and is visible in the screenshot.

- Met — Invoice A is 31 days overdue and accounts for $120 in 31+. The turn 5 screenshot shows DEMO invoice A at $120.00, due 9 Nov 2026, 31 days past due, bucket 31+ days. The 31+ stat card reads 120 $. Nov 9 to Dec 10 is 31 days, and formula unpaid_31_plus (d>30) puts A in that bucket.
- Met — Invoice B is one day overdue and accounts for $80 in 1–30. The screenshot shows DEMO invoice B at $80.00, due 9 Dec 2026, 1 day past due, bucket 1–30 days. The 1–30 stat card reads 80 $. Formula unpaid_1_30 (1<=d<=30) matches.
- Met — The outstanding total is $200. The Unpaid total stat card shows 200 $, matching the unpaid_total formula (120+80 over Unpaid invoices).
