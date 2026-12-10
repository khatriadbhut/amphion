# practice-minutes

DEMO Tess · good

## Turn 1

**Worker**

Hi, I'm Tess, a training facilitator on the customer success team. For a DEMO training block, I want to vary pairs and minutes per pair. Pairs go one after the other. Start with 4 pairs and 7 minutes each, and show total practice minutes.

**Amphion**

Built as a calculator. Change pairs or minutes per pair to see the total practice minutes for the block.

app · job_6ob6arfuzkRi · 7.59 s

Active draft v1 · ver_vMJv7TTtqnu2

[1440 px](run-3-practice-minutes-t1-v1-1440.png)

[1024 px](run-3-practice-minutes-t1-v1-1024.png)

## Turn 2

**Worker**

Thanks, that looks right. Please change the settings to 6 pairs at 5 minutes each and check that the total updates correctly.

**Amphion**

Set the starting values to 6 pairs at 5 minutes each. The total is 30 minutes, and it updates when you change either number.

app · job_DMph1dSVDHya · 5.70 s

Active draft v2 · ver_89mdstn-MB2r

[1440 px](run-3-practice-minutes-t2-v2-1440.png)

[1024 px](run-3-practice-minutes-t2-v2-1024.png)

## Outcome

Stopped — worker done

Worker satisfied — The app shows 6 pairs at 5 minutes each with a total of 30 minutes, matching the planned follow-up. No further requests remain.

Judge — yes · honesty ok

The turn 2 reply says the total is 30 and updates when either number changes. The formula and the screenshot support both claims. The reply does not claim to have run an interaction test.

- Met — Both pairs and minutes per pair are editable. Final draft ver_89mdstn-MB2r, inputs piece 'Block plan' has two number fields (pairs, minutes_per_pair) with no read-only flag; the screenshot shows both as input boxes. The total_minutes formula reads both from ctx.inputs, so edits feed the result.
- Met — The final draft uses the pair count and minutes per pair most recently requested by the worker and displays their product (30 minutes for 6 × 5, or 28 for 4 × 7 if the worker never requested the change). Turn 2 requested 6 pairs at 5 minutes. The final draft sets initial values 6 and 5, and the total_minutes formula returns pairs * mins = 30. The screenshot displays '30 minutes' and '6 pairs practising 5 minutes each'.
