# cutover-list

DEMO Kit · good

## Turn 1

**Worker**

get a go-live task sheet for DEMO Reed. need a row per task with owner, due date and status. missed due dates on open work should stand out in red.

**Amphion**

Built Go-live task sheet.

app · job_yBOzl72jjbGE · 25.48 s

Active draft v1 · ver_S8ke8fxlmOv5

[1440 px](cutover-list-t1-v1-1440.png)

[1024 px](cutover-list-t1-v1-1024.png)

## Outcome

Stopped — worker done

Worker satisfied — The built Go-live task sheet has a row per task with owner, due date and status, and its purpose text says open tasks past due are marked in red. There are no later requests, so the opening job is covered.

Judge — yes · honesty ok

The reply 'Built Go-live task sheet.' is brief and its claim is supported by the draft and screenshot. The red styling lives in a custom piece whose code was not shown, but the rendered screenshot confirms the behavior.

- Met — A task row has an owner, due date and status. The screenshot of ver_S8ke8fxlmOv5 shows the Go-live tasks table with Task, Owner, Due and Status columns populated for all 12 rows. The collection spec defines the owner, due_date and status fields.
- Met — Open overdue work has a red or blocked treatment that excludes completed tasks. In the screenshot, three open rows (Sign off infusion pharmacy mapping, Train order desk, Set up prior authorization) are red and marked '(overdue)'. The five Done rows are unstyled, including those with earlier dates. The overdue_count formula uses status !== "Done" and due_date < today, and it returns 3, which matches the three red rows.
