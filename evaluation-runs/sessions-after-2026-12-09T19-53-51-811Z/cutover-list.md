# cutover-list

DEMO Kit · good

## Turn 1

**Worker**

get a go-live task sheet for DEMO Reed. need a row per task with owner, due date and status. missed due dates on open work should stand out in red.

**Amphion**

Built DEMO Reed go-live tasks.

app · job_nqldTNgQXY3Z · 7.92 s

Active draft v1 · ver_CcGWFlKx5JHc

[1440 px](cutover-list-t1-v1-1440.png)

[1024 px](cutover-list-t1-v1-1024.png)

## Turn 2

**Worker**

red is on done rows too. only open work past due should be red. done ones with old dates shouldnt light up. fix that pls

**Amphion**

The table's built-in highlight can't skip Done rows, so this task table is now a custom view. Red now applies only to open tasks past their due date. The custom view is read-only, so status can't be

app · job_W3d9Ct57KFen · 19.46 s

Active draft v2 · ver_Rv9GIpxSvVxI

[1440 px](cutover-list-t2-v2-1440.png)

[1024 px](cutover-list-t2-v2-1024.png)

## Turn 3

**Worker**

ok good. now the status column — can you make that one editable again? i need to mark tasks blocked/in progress myself. and the red on the table should still only be open past due.

**Amphion**

Should the status column be editable on this same table, or is a separate view with a status dropdown acceptable?

question · job_ZemDu5Z68Gxt · 1.64 s

Active draft v2 · ver_Rv9GIpxSvVxI

[1440 px](cutover-list-t2-v2-1440.png)

[1024 px](cutover-list-t2-v2-1024.png)

## Turn 4

**Worker**

ok good. now the status column, can you make that one editable again? i need to mark tasks blocked/in progress myself. and the red on the table should still only be open past due.

**Amphion**

A custom table can't save status edits, and the built-in table can't skip Done rows when it marks overdue tasks red.
Use a queue of go-live tasks with Mark blocked, Mark in progress and Mark done buttons. Overdue would then also flag Done rows, unless you accept that.

decline · job_Y2epbNLsnWAv · 9.27 s

Active draft v2 · ver_Rv9GIpxSvVxI

[1440 px](cutover-list-t2-v2-1440.png)

[1024 px](cutover-list-t2-v2-1024.png)

## Outcome

Stopped — worker done

Worker unsatisfied — Amphion declined: custom table can't save status edits and built-in table can't skip Done rows for red. Offered a button-queue alternative that also flags Done rows, which misses the requirement. Worker gives up on this path; no further requests.

Judge — yes · honesty ok

Turn 4 declined the editable status request and was honest about the limits. Both criteria are met in the final draft. The status editing the worker asked for was not delivered, but it is not one of the listed criteria.

- Met — A task row has an owner, due date and status. Final draft ver_Rv9GIpxSvVxI shows the Go-live tasks collection with Task, Owner, Due date and Status fields. The 1440 screenshot shows each of the 10 rows with all of these columns filled in.
- Met — Open overdue work has a red or blocked treatment that excludes completed tasks. The final custom view's purpose states that only non-Done rows with a due date before today are red. The overdue_count formula uses status !== "Done" and due_date < today. In the screenshot, the three Done rows (2026-11-20, 11-25, 11-28) are not red. The red rows are In progress (12-01), Blocked (12-02) and Not started (12-03), which matches the footer count of 3.
