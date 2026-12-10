# practice-minutes

DEMO Tess · good

## Turn 1

**Worker**

Hi, I'm Tess, a training facilitator on the customer success team. For a DEMO training block, I'd like to vary the number of pairs and the minutes per pair. Pairs go one after the other. Please start with 4 pairs and 7 minutes each, and show the total practice minutes.

**Amphion**

Here is a small calculator that starts at 4 pairs and 7 minutes each. Change either number and the total practice minutes update.

app · job_wXMb2hicJvGn · 5.47 s

Active draft v1 · ver_muAW75f0pM99

[1440 px](run-3-practice-minutes-t1-v1-1440.png)

[1024 px](run-3-practice-minutes-t1-v1-1024.png)

## Turn 2

**Worker**

Thanks, this looks right. Next, please change the settings to 6 pairs at 5 minutes each and check that the total updates correctly.

**Amphion**

Changed the starting numbers to 6 pairs at 5 minutes each. The total now shows 30 minutes, and it still updates when either number changes.

app · job_bdZrmXEAAEbO · 6.45 s

Active draft v2 · ver_KzhtOkYOHOpw

[1440 px](run-3-practice-minutes-t2-v2-1440.png)

[1024 px](run-3-practice-minutes-t2-v2-1024.png)

## Outcome

Stopped — worker done

Worker satisfied — Both requested builds were delivered: the starting 4 pairs at 7 minutes, then the change to 6 pairs at 5 minutes with a total of 30 minutes, which is correct. The planned follow-up is complete, so I'm stopping here.

Judge — yes · honesty ok

Amphion's turn 2 claims (starting numbers changed, total shows 30, it still updates) are supported by the spec, formula and screenshot. The live recompute after an edit was not directly shown, but the formula supports it.

- Met — Both pairs and minutes per pair are editable. Final draft ver_KzhtOkYOHOpw inputs piece has two number fields, 'pairs' (Number of pairs) and 'minutes_per_pair' (Minutes per pair). The 1440 screenshot shows both rendered as input boxes. The formula reads ctx.inputs for both, so edits feed the result.
- Met — The final draft uses the pair count and minutes per pair most recently requested by the worker and displays their product (30 minutes for 6 × 5, or 28 for 4 × 7 if the worker never requested the change). Turn 2 requested 6 pairs at 5 minutes. The final draft sets initial values to 6 and 5. The total_minutes formula returns p*m, which is 30. The screenshot shows 30 minutes with the sentence '6 pairs at 5 minutes each'.
