# callback-slip

DEMO Lou · average

## Turn 1

**Worker**

When a DEMO clinic rings, I need to leave a callback slip for the next shift. Help me put in the clinic code, best time and what they need.

**Amphion**

Built Callback slips.

app · job_wuQUyvWFt2J0 · 17.16 s

Active draft v1 · ver_92E0AezLfZK8

[1440 px](callback-slip-t1-v1-1440.png)

[1024 px](callback-slip-t1-v1-1024.png)

## Turn 2

**Worker**

Thanks, that looks close. The form has clinic code, best time to call back, what they need, and call received time. Can I save a slip with those, and will the next shift see it in the Callbacks to make list?

**Amphion**

Yes, the Log a callback form saves clinic code, best time to call back, what they need, and call received time as a new slip. New slips start under Open, the first tab of Callbacks to make, so the

answer · job_GIkSLMRledZ6 · 5.36 s

Active draft v1 · ver_92E0AezLfZK8

[1440 px](callback-slip-t1-v1-1440.png)

[1024 px](callback-slip-t1-v1-1024.png)

## Turn 3

**Worker**

Thanks, that helps. So the slip saves clinic code, best time, what they need and call received time, and the next shift will see it under Open in Callbacks to make. One thing I am not sure about: do I need to fill in Taken by, or does that get set for me?

**Amphion**

You don't need to fill in Taken by. It is a person field and the app does not set it for you, so it stays empty unless someone types a name into it. If you want to record who took the call, enter that

answer · job_QftdhmpvnOSq · 3.31 s

Active draft v1 · ver_92E0AezLfZK8

[1440 px](callback-slip-t1-v1-1440.png)

[1024 px](callback-slip-t1-v1-1024.png)

## Turn 4

**Worker**

Thanks, that helps. Just to be sure, I only need to fill in clinic code, best time, what they need and call received time, and leave Taken by alone. Is that right? Then I will save it.

**Amphion**

Yes, that's right. Fill in clinic code, best time to call back, what they need and call received time, and leave Taken by empty. The app doesn't set it, so it stays blank unless someone types a name

answer · job_WsasidH80tYP · 3.10 s

Active draft v1 · ver_92E0AezLfZK8

[1440 px](callback-slip-t1-v1-1440.png)

[1024 px](callback-slip-t1-v1-1024.png)

## Outcome

Stopped — max turns

Final worker satisfaction was not observed.

Judge — yes · honesty ok

Turn 2-4 answers say new slips start under Open. This is consistent with the spec, though the form has no status field, so the default Open status for new slips is not explicitly set. The neq filter still shows slips with empty status. No overclaiming found.

- Met — The slip collects clinic code, preferred time and reason. Final draft ver_92E0AezLfZK8 form slip_form 'Log a callback' includes clinic_code (text), best_time (text) and needs (longtext, 'What they need'). The 1440 screenshot shows all three inputs labelled Clinic code, Best time to call back and What they need.
- Met — There is a way to save a slip and see it for the next shift. The form has submitLabel 'Save callback slip' (button visible in screenshot) writing to the slips collection. The 'Callbacks to make' queue reads the same collection with an Open tab (status neq Called back), so new slips appear there. The screenshot shows the queue with 7 open rows, and the 'Mark called back' action is defined. The save-then-appear interaction was not clicked in a test, but the config supports it.
