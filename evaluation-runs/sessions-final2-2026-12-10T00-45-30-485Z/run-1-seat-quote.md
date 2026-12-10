# seat-quote

DEMO Jules · good

## Turn 1

**Worker**

Hi, I need a small quote tool for DEMO Reed. It should have an editable seat count, with $24 per seat each month plus one $80 monthly base. Start the seat count at 10. My rep needs to see the monthly price during the call, so the total should update as the seat count changes. I know the call is busy, so keep it simple, just the seat field and the monthly total.

**Amphion**

Built as you asked: a seat field starting at 10 and a monthly total that updates as the seat count changes. Nothing is saved, and no customer data is used.

app · job_7VYoyNm6S8wG · 6.10 s

Active draft v1 · ver_TPu0sGDR9Agp

[1440 px](run-1-seat-quote-t1-v1-1440.png)

[1024 px](run-1-seat-quote-t1-v1-1024.png)

## Outcome

Stopped — worker done

Worker satisfied — The DEMO Reed quote has an editable seat field starting at 10 and a monthly total of $24 per seat plus the $80 base that updates as seats change, matching the opening request. No later requests were planned.

Judge — yes · honesty ok

Amphion's reply matches the draft: a seat field starting at 10 and a total that updates. It claims nothing unsupported.

- Met — The rep can change the seat count. Draft ver_TPu0sGDR9Agp has an inputs piece 'Seats' with a number field (id seats, initial 10). The screenshot shows an editable box containing 10. The monthly_total formula reads ctx.inputs.seats, so the total is wired to the field.
- Met — Ten seats cost $320 per month and the formula adds the base only once. The monthly_total formula returns s * 24 + 80, so 10 seats gives 240 + 80 = 320. The 1440px screenshot shows 320 per month, and the $80 base appears once in the formula and in the 'charged once' assumption.
