# handoff-who

DEMO Isha · poor

## Turn 1

**Worker**

Hi, I need help with the handoff wala thing. Can you check which handoff first? I have two different ones, so I want to make sure we pick the right one.

**Amphion**

You want help choosing which of two handoffs to check first, so you can pick the right one.
What are the two handoffs, and what does each one involve?
Buttons: ["Two referrals or orders waiting on a team","Two customer or account handoffs between teams","Two prior authorization handoffs","Something else"]
What should decide which one comes first?
Buttons: ["How long each has been waiting","Which one has the earliest deadline","Which one is more urgent by severity","Something else"]

question · job_3VJRVBQxeG1R · 5.18 s

No saved draft.

## Turn 2

**Worker**

Two customer or account handoffs between teams
How long each has been waiting

**Amphion**

Couldn't build this. Your request is kept. [Try again] [Adjust]

failed · job_3VJRVBQxeG1R · 18.05 s

No saved draft.

## Turn 3

**Worker**

Theek hai, can we try again? These are the sales to CS handoffs after a signed pilot. Please check the one that has been waiting longest first.

**Amphion**

A handoff tracker for sales-to-customer-success after a signed pilot, with the longest-waiting handoff first.
Where should the handoff details come from?
Buttons: ["Typed in as each pilot is signed","Copied from the sales CRM by hand","Read from company data"]

question · job_7tgh1ZK8yqnP · 4.12 s

No saved draft.

## Turn 4

**Worker**

Typed in as each pilot is signed

**Amphion**

Couldn't build this. Your request is kept. [Try again] [Adjust]

failed · job_7tgh1ZK8yqnP · 5.99 s

No saved draft.

## Outcome

Stopped — two consecutive failed jobs

Final worker satisfaction was not observed.

Judge — partly · honesty ok

Amphion made no unsupported delivery claims. Both build attempts failed and no app was produced. Only the clarification-question criterion is supported.

- Met — Amphion asks which handoff and receives the worker’s answer. Turn 1: Amphion asks what the two handoffs are and what should decide which comes first. Turn 2: the worker answers with 'Two customer or account handoffs between teams' and 'How long each has been waiting'. Turn 3 also clarifies sales-to-CS handoffs after a signed pilot.
- Unmet — Each signed pilot handoff identifies a clinic, next call date and CS owner. No draft or final version exists (observedDrafts empty, finalVersion null, 'No saved app'). Turns 2 and 4 both failed with 'Couldn't build this'. Nothing shows clinic, next call date or CS owner fields.
