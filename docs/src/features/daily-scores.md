# Daily Scores: Recovery, Strain and Sleep

The Diary (web) and the Dashboard (mobile) show three rings for the day you are looking at (go back a day there to see that day's scores, and its details), each from 0 to 100 and each measured against **your own history**, not an age table:

| Ring         | What it answers                         | Needs                                                            |
| ------------ | --------------------------------------- | ---------------------------------------------------------------- |
| **Recovery** | How recovered do you look this morning? | A watch or ring that records HRV or resting heart rate overnight |
| **Strain**   | How much did the day ask of your body?  | Workouts and/or heart rate recorded during the day               |
| **Sleep**    | How well did you sleep last night?      | A sleep record from any source                                   |

Tap **What moved them** (web: the button on the card) for a breakdown. Above it, **History** draws the open score over the last 7 or 30 days, ending on that day; a day with no score is a gap in the line, never a 0. Tap a day (web: point at it) to read its number. Nothing here is a medical measurement. A normal score does not rule out illness, and a low one does not diagnose anything. If how you feel disagrees with a score, go by how you feel.

Every formula and constant is published below. Vendors such as WHOOP, Oura, Garmin and Apple do not publish theirs.

## Recovery

Recovery is the readiness score (also on the Reports exercise page and the Dashboard training-load card). It is **not** shown without a watch or ring: with no overnight HRV or resting heart rate there is no score, and the card says so.

| Part                      | Weight | How it is judged                                                                              |
| ------------------------- | ------ | --------------------------------------------------------------------------------------------- |
| HRV                       | 45%    | The last 7 nights' average (at least 3 nights) against your usual range                       |
| Resting heart rate        | 30%    | The last 7 nights' average against your usual range                                           |
| Recent sleep vs your need | 25%    | Average sleep of the last 7 days against your daily sleep need                                |
| Training form             | 0%     | Shown for context only. It is not scored, because HRV and sleep already carry the same signal |

- **Your usual range** is the median of the 60 nights before the last 7, plus or minus half a standard deviation (the "smallest worthwhile change" used in HRV-guided training research). HRV is judged on its natural log. A measure scores 100 inside the range or on the good side of it, and falls linearly to 0 at 2 standard deviations on the bad side.
- HRV and resting heart rate each need at least 3 of the last 7 nights. HRV is compared only with readings from the **same source**, because Apple Health reports SDNN and Health Connect, Garmin and Oura report RMSSD. Changing device restarts the usual range.
- **Learning:** a measure shows "Learning" until it has 14 baseline nights; under 5 its numbers are not shown, but it still says "Learning" as long as it has recent nights. This is what you see for the first weeks after **changing device** (for example from an Apple Watch to a Garmin): the new device's nights are there, its usual range is not yet, so Recovery says it is learning instead of "no data". The new device's first 7 nights are all "recent", so its numbers show from about day 12 (5 baseline nights) and the score from about day 21 (14).
- HRV **above** your usual, or resting heart rate **below** it, is never penalised. HRV up, resting heart rate down and heavy training at the same time sets an **overreaching** note, so a high score is not read as an all-clear.
- **Caps (at 69):** the score is also held at 69 or below when the HRV or resting heart rate part is below 40. **Warnings** (never weighted, they only cap the score): respiration more than 2 standard deviations (and at least 1 breath per minute) above your usual last night, or skin temperature more than 2 standard deviations (and at least 0.3 °C) above it **two nights running**. A warning is not a diagnosis.
- Levels: 70 and above is high, 45 to 69 moderate, below 45 low.

## Strain

```
raw load  = workout load + walking load + heart rate beyond walking (outside workouts, at most 15% of your anchor)
strain    = 100 × ln(1 + 4 × raw load / anchor) / ln(1 + 4), at most 100
```

- **Workout load** is the Edwards method: minutes in each heart-rate zone times the zone number (1 to 5), using your own zones (Settings, Heart Rate Zones). A workout with no heart rate counts as moderate.
- **Lifting** is counted from the logged sets when there is no heart rate, or when the sets give a higher load than the heart rate does (lifting keeps heart rate low between sets): session RPE × minutes × 0.5. Session RPE is the mean effort of the working sets (warm-ups are skipped). A set's effort is `10 − RIR`, else its RPE. A working set with neither counts as **RPE 8**, and the breakdown says when that happened. The 0.5 factor puts RPE (1 to 10) on the same scale as Edwards zones (1 to 5); it is an app convention, not a published constant.
- **All-day heart rate** outside workouts counts only in zone 2 and above, from the provider with the most readings that day. Heart rate inside a workout window is left out (the workout already counts it). This part has no validation behind it beyond vendor practice, so it is shown on its own line.
- **Brisk walking** counts too, from steps per minute: a minute of 100 or more steps counts as zone 2, the cadence that matches moderate intensity in adults (Tudor-Locke et al., CADENCE-Adults, 2019). Each minute counts once, at the higher of its heart rate zone and its walking credit, so a walk your watch already sees in zone 2 or above is not counted twice. Steps come from the source with the most steps that day: the mobile app sends Apple Health or Health Connect steps per minute, and Garmin sends 15-minute blocks (a block counts when its average is 100 a minute or more). Steps inside a workout are left out.
- **Slower walking** counts like zone 1: a minute or block averaging 40 to 99 steps a minute adds one point per 100 steps (so 99 a minute is almost one point, the same as a minute in zone 1). Because Garmin and Apple Health give steps in 15-minute blocks, whose average hides the pauses of a real walk, the floor is low: 40 a minute is 600 steps in a block, more than moving about the house. This is an app convention, not a published threshold.
- The **anchor** is your own 95th-percentile day over the last 90 days (workouts, lifting and walking outside workouts, but not all-day heart rate), never below 100. With fewer than 14 days of history a default of 250 is used and the ring says it is still learning.
- The curve depends only on how the day compares with your anchor: a day at a quarter of your hardest scores about 43, half about 68, your hardest 100. Gains get harder toward the top, but an ordinary day is not read as "hard".
- **Walking is not capped**, because your walking days are in your anchor too: a 20,000-step day is judged against your own biggest days, walking ones included, so someone who walks a lot needs a bigger walk to score high. **Heart rate beyond walking adds at most 15% of your anchor**, because 90 days of all-day heart rate is too much to read for the anchor, so that part is not in it.
- A lifting entry counts as at most 600 minutes (a forgotten stop), as other workouts do.
- **A watch workout and a logged lifting session for the same time** (linked with "calories" linking, on the same day) count once, as one session: the watch's minutes and heart rate zones against the logged sets, and the higher of the two counts. A synced workout stored as several entries (Garmin saves a strength workout as one per exercise) is added up first, and if it carries sets of its own, the larger set load is kept, never both added. A linked watch workout with no logged lifting sets on its day counts by its heart rate as before.
- Wording bands: under 10 rest, 10 to 39 light, 40 to 69 moderate, 70 to 89 hard, 90 and above very hard. They describe the day, never set a target.

### Training load: this week against your usual

The Training Load card compares this week with your 4-week average. The ratio is descriptive only: its link to injury is disputed in the research, so the card never says "danger", and no colour warns. Lifting sessions without heart rate now count by their sets, not as a flat 2 points a minute.

**Walking counts too.** Each day's walking outside workouts is added to that day's load, the same walking load Strain works out from your steps (brisk and slower walking as above, from the source with the most steps that day). It feeds the Training Load card (this week, the 4-week average and the ratio; the response's `acuteWalking` says how much of this week was walking) and the fitness / fatigue / form curve behind Recovery and the training calendar. So two days of 20,000 and 12,000 steps with no workout now show up as a bigger week and as fatigue, not as nothing. Walking is never counted twice with a workout: steps recorded during a workout, or inside a logged workout's time, are left out. It is the same daily figure Strain adds to your anchor history, so the three views never disagree about a day's walking. A day with at least 60 points of walking (about 30 minutes brisk, or 6,000 slower steps) is not a rest day in "days since your last session"; an ordinary day of moving about the house still is.

Recovery itself still scores only your body (HRV, resting heart rate and sleep). A big walking week shows there through form, which is shown beside the score and feeds the **overreaching** note (HRV up, resting heart rate down and tired form), not through a weight of its own.

## Sleep

Sparky works out its own sleep score for **every** night from **every** source, the same way, and stores it with the night (`sleep_entries.sparky_sleep_score`). A device's own score (Oura, Polar, Withings, Garmin, ZeppBridge) is kept separately in `sleep_score`.

**Which number you see:** the score your own device or provider reported, when it reported one. Sparky's score is shown in its place only for a night the source did not score (Apple Health, which does not share Apple's Sleep Score with other apps, Health Connect and manual entries). The screen always says whose number it is ("Oura", "Sparky score"), and when both exist the other is shown beside it. This applies to the Sleep Report, the Check-In tab, mobile sleep screens, the Daily Scores ring, Compare, coaches, Home Assistant and the AI. Averages and trends in Compare and the coaches use that same number per night, so a person who changes devices, or has some nights the source did not score, sees a series that mixes the two. The parts table below always explains Sparky's own score.

| Part             | Weight | How it is scored                                                                                                                                                                                                                                                   |
| ---------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Time asleep      | 45     | Time asleep against your sleep need: full at 100% or more, 0 at 50% or less. Long sleep is never penalised                                                                                                                                                         |
| Regular schedule | 25     | Spread (circular standard deviation) of mid-sleep over this night and the previous 7: full at 30 min or less, 0 at 90 min or more. Needs 3 earlier nights                                                                                                          |
| Interruptions    | 20     | Awake time after falling asleep (20 min free, then 1.5 points a minute) and awakenings (2 free, then 7 each). Falls back to efficiency (asleep ÷ in bed, full at 90%, 0 at 70%) when the source gives no awake data (0 minutes and 0 awakenings counts as no data) |
| Deep and REM     | 10     | Deep share of sleep 10 to 25% and REM share 15 to 30% score full; 6 points lost per percentage point outside. Only from sources that report real stages                                                                                                            |

- A part with no data drops out and the rest are rescaled, so a source without stages is not marked down for it.
- The **need** is your Sleep Science baseline need, floored at 7 hours (default 8.25 h before one is learned). Recovery's own sleep part compares recent sleep with the day's adjusted need (which adds strain and debt) and has no 7-hour floor, so the two can weigh the same night slightly differently.
- Wearables measure deep and REM stages poorly against a sleep lab, which is why stages weigh the least.
- A night is scored when it is saved, using the nights before it as they were then. The breakdown is worked out again when you open it, so it shows the nights as they are now; if an earlier night changed since, the number beside the breakdown is the fresh one. A scheduled job, `sleep-score-backfill`, scores nights saved before this feature, a batch at a time, oldest first.
- **One-time change:** when this release is first applied, scores that earlier versions stored in `sleep_score` for sources that never reported a score (Apple Health, Health Connect, manual, Fitbit's and Google Health's efficiency, Garmin's overwritten value) are cleared; device scores from Oura, Polar, Withings and ZeppBridge are kept, with their `0` placeholders turned into "no score". Garmin's own score is stored again from its next sync of a given night; older Garmin nights keep only Sparky's score, since their real score was never kept.

## API and AI

- `GET /api/reports/daily-scores?date=YYYY-MM-DD` (needs the `reports` permission, `userId` for a family member) returns the three scores, each with a `status` of `ok`, `learning` or `noData`, and the parts behind them.
- `GET /api/reports/daily-scores/range?start=YYYY-MM-DD&end=YYYY-MM-DD` (same permission, at most 31 days) returns each day's three headline scores (`score`, `status`, and for Sleep `scoreSource`), for the history chart. Strain's 90-day history is read once for the whole range.
- The AI assistant and MCP clients get the same numbers through `sparky_get_sleep_science` with action `daily_scores` (read-only).

## What it is not

- Not a diagnosis, and not an injury or illness predictor.
- Not comparable across people: each score is relative to the person's own recent history.
- Not available without data: no watch or ring means no Recovery, no workouts, heart rate or steps means no Strain, and the card says so instead of showing a zero.

## Upgrading

- **Run the server once:** restarting the server applies the migration, which adds `sparky_sleep_score` and, one time only, clears the older computed values from `sleep_score` for sources other than Oura, Polar, Withings and ZeppBridge. Nights saved before the update get their Sparky score from the `sleep-score-backfill` job, about 200 a batch every 10 minutes, oldest first.
- **Scheduled jobs turned off:** with `SPARKY_FITNESS_DISABLE_SCHEDULED_JOBS=true` that job never runs, so older Apple Health, Health Connect, Fitbit, Google Health, manual and Garmin nights stay without a score in reports, Compare and the coaches (the Daily Scores ring still works out the day you open). Run the job on one instance, or leave scheduled jobs on.
- **Older apps:** a mobile app or a cached web page from before this update reads only `sleep_score`, so it shows no score for nights the source did not score until it is updated.
- **Walking in training load:** no migration and no resync is needed: steps already synced (the mobile app per minute, Garmin's 15-minute blocks) count from the next time the reports load. Training load, fitness / fatigue and form rise for anyone who walks, so the ratio and form shift once when you update.
- **Recovery changes for everyone:** it now needs overnight HRV or resting heart rate (sleep alone no longer gives a score) and training form is no longer scored. Training load, Fitness/Fatigue, Compare and the sleep need count lifting by its sets, so earlier numbers shift for people who lift.
