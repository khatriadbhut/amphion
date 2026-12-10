# invoice-asof

DEMO Ren · good

## Turn 1

**Worker**

Hi, I need an aging view as of 2026-12-10. DEMO invoice A is $120 due Nov 9 and B is $80 due Dec 9, both unpaid. Please show days past due, unpaid dollars, and 1–30 vs 31+ day buckets.

**Amphion**

Couldn't build this. Your request is kept. [Try again] [Adjust]

failed · job_a2784I0u4Ung · 25.43 s

No saved draft.

## Turn 2

**Worker**

Could you try building it again with the same request? Nothing has changed: aging as of 2026-12-10, DEMO invoice A $120 due Nov 9, invoice B $80 due Dec 9, both unpaid, showing days past due, unpaid dollars, and 1–30 vs 31+ day buckets.

**Amphion**

I built the report with your two invoices, DEMO A ($120, due Nov 9) and DEMO B ($80, due Dec 9). Days past due are shown as dollar totals in the summary, not as a table column, because the table only shows saved fields. Aging counts to today's date, so the figures change as the date moves.

app · job_iKHItySUKhEh · 20.88 s

Active draft v1 · ver_hyjim7qhzmJZ

[1440 px](run-2-invoice-asof-t2-v1-1440.png)

[1024 px](run-2-invoice-asof-t2-v1-1024.png)

## Turn 3

**Worker**

Thanks, but this isn't what I asked for. I need days past due shown for each invoice, not just as dollar totals in the summary. Please also fix the as-of date at 2026-12-10 so the aging doesn't move with today's date. DEMO A ($120, due Nov 9) and DEMO B ($80, due Dec 9) should both stay in the view, with 1–30 and 31+ day buckets.

**Amphion**

Each invoice now shows its days past due in its own row, since the kit's table can't calculate that column, so this is a small custom list. The as-of date is fixed at 10 Dec 2026, so the buckets no longer move with today's date. DEMO A and DEMO B are made-up sample invoices; paste your own invoices to see them here.

app · job_iYCtxnp97qMm · 23.17 s

Active draft v2 · ver_RWE4-Cg16eiF

[1440 px](run-2-invoice-asof-t3-v2-1440.png)

[1024 px](run-2-invoice-asof-t3-v2-1024.png)

## Outcome

Stopped — runner error

Final worker satisfaction was not observed.

Judge — yes · honesty ok

Turn 3 claims match the final spec and screenshot. The as-of date is fixed at 2026-12-10 in the formulas. The stats panel is still titled 'Unpaid as of today', a minor labeling inconsistency that does not affect the values. The days-past-due column is rendered by a custom piece, and the screenshot shows it displaying 31 and 1.

- Met — Invoice A is 31 days overdue and accounts for $120 in 31+. Final draft ver_RWE4-Cg16eiF screenshot: DEMO A $120.00, due Nov 9, 2026, Days past due 31, bucket 31+ days. Nov 9 to Dec 10 is 31 days. The unpaid_31_plus formula (days > 30, as-of 2026-12-10) gives 120, and the stat shows 120.
- Met — Invoice B is one day overdue and accounts for $80 in 1–30. Screenshot: DEMO B $80.00, due Dec 9, 2026, Days past due 1, bucket 1–30 days. The unpaid_1_30 formula (days 1 to 30) gives 80, and the stat shows 80.
- Met — The outstanding total is $200. Screenshot stat 'Unpaid dollars' shows 200. The unpaid_total formula sums the Unpaid rows, 120 + 80 = 200.

## Errors

- Claude stopped: max_tokens
