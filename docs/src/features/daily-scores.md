# Daily Scores

Three rings for the day, on the Diary and on the app's Dashboard. Each runs from 0 to 100 and is judged against your own recent history, not an age table. On the Dashboard and the Diary, go back a day to see that day's scores and its details.

1. Open the **Diary** and find the **Daily scores** card.
2. Press **What moved them** under a ring.
3. Read the parts that built the number.

Tap **What moved them** (web: the button on the card) for a breakdown. Above it, **History** draws the open score over the last 7 or 30 days, ending on that day; a day with no score is a gap in the line, never a 0. Tap a day (web: point at it) to read its number. Nothing here is a medical measurement. A normal score does not rule out illness, and a low one does not diagnose anything. If how you feel disagrees with a score, go by how you feel.

## If it does not work

A ring with no data, or one that stays on **Learning**, means no device data arrived yet. Check that a device sends HRV, resting heart rate or sleep; 14 nights are needed before the score is judged.

![The Daily scores card: Recovery, Strain and Sleep](/screenshots/diary/cards/daily-scores.png)

| Ring | Answers | Needs |
| --- | --- | --- |
| Recovery | How recovered do you look this morning? | Overnight HRV or resting heart rate |
| Strain | How much did the day ask? | Workouts, or heart rate during the day |
| Sleep | How well did you sleep? | A sleep record from any source |

**What moved them** opens the parts behind a score. A score with no data says no data. It is never 0.

Above the parts, **History** draws the open score over the last 7 or 30 days, ending on the day you are looking at. A day with no score is a gap in the line, never a 0. Tap a day (web: point at it) to read its number.

## Recovery

| Part | Weight | Judged against |
| --- | --- | --- |
| HRV | 45% | The last 7 nights against your usual range |
| Resting heart rate | 30% | The last 7 nights against your usual range |
| Recent sleep | 25% | The last 7 days against your sleep need |
| Training form | none | Shown as context, not scored |

**Your usual range** is the median of the 60 nights before the last 7, give or take half a standard deviation. The band needs 14 nights, and the last-7 average needs at least 3 nights in it. A new device starts its own range: Apple Health reports SDNN, while Garmin and Oura report RMSSD.

High is 70 and above, moderate 45 to 69, low below 45. HRV above your usual, or resting heart rate below it, is never punished.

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

The bands describe the day; they never set a target. Under 10 is rest, 10 to 39 light, 40 to 69 moderate, 70 to 89 hard, 90 and above very hard.

**Walking counts too.** Each day's walking outside workouts is added to that day's load, the same walking load Strain works out from your steps (brisk and slower walking as above, from the source with the most steps that day). It feeds the Training Load card (this week, the 4-week average and the ratio; the response's `acuteWalking` says how much of this week was walking) and the fitness / fatigue / form curve behind Recovery and the training calendar. So two days of 20,000 and 12,000 steps with no workout now show up as a bigger week and as fatigue, not as nothing. Walking is never counted twice with a workout: steps recorded during a workout, or inside a logged workout's time, are left out. It is the same daily figure Strain adds to your anchor history, so the three views never disagree about a day's walking. A day with at least 60 points of walking (about 30 minutes brisk, or 6,000 slower steps) is not a rest day in "days since your last session"; an ordinary day of moving about the house still is.

Recovery itself still scores only your body (HRV, resting heart rate and sleep). A big walking week shows there through form, which is shown beside the score and feeds the **overreaching** note (HRV up, resting heart rate down and tired form), not through a weight of its own.

## Sleep

Every night gets a SparkyFitness score, from any source. A device's own score is kept beside it, and the screen shows the device's number when there is one, labelled with the source. Sparky's score stands in for a night the source did not score.

| Part | Weight | Full marks |
| --- | --- | --- |
| Time asleep | 45 | At your sleep need, and a need under 7 hours is read as 7 |
| Regular schedule | 25 | Mid-sleep spread of 30 minutes or less over the last 7 nights |
| Interruptions | 20 | Little awake time and few awakenings, or efficiency when only that is known |
| Deep and REM | 10 | Deep 10 to 25% and REM 15 to 30% of sleep |

A part with no data drops out and the rest are rescaled, so a source without sleep stages is not marked down. The score is worked out when the night is saved.

## Body signals

An optional part of the card, off until you turn it on in **Settings → Features → Body signals** (on the website and in the app separately). It compares last night with your own usual and says when several vitals moved away from it at once. Feeling ill often starts the same way, a day or two before you notice.

| Vital | Counts as raised when last night is |
| --- | --- |
| Resting heart rate | 4 bpm or more above your usual |
| HRV | 20% or more below your usual |
| Breathing rate | 1 breath a minute or more above your usual |
| Skin temperature | 0.5 °C or more above your usual |
| Blood oxygen | 2 points or more below your usual |

Your usual is the median of up to 60 nights, leaving out the 3 nights just before, so a slow start does not hide itself. A change must also be 1.5 times your normal night-to-night spread. Each vital uses one source, the one with the most nights. It needs two vitals with at least 14 nights each; until then it says **Learning your usual**.

| What you see | When |
| --- | --- |
| Like your usual | Fewer than two vitals raised |
| Different from your usual | Two vitals raised |
| Clearly different from your usual | Three or more raised, or two raised two nights running |
| This can also explain it | You logged 14 g of alcohol or more, the day before was a hard training day, or (cycle tracking on) you are in the luteal phase. The alert stays; the reason is listed beside it |
| Log how you feel | Opens the symptom log for that day |
| I feel fine | Marks the day symptom-free, so later you can see which alerts came to something |
| Morning alert (mobile app) | Off by default. Turn it on in **Settings → Notifications → Body signals**. At most one a night, between 5 and 12 in the morning, after a sync; tapping it opens the Dashboard. It still comes when something you logged can explain it, and says so |
| Past alerts followed by a symptom | Under an alert, for you only: of the alerts in the last 90 nights, how many had a symptom logged within 3 days. Nights in a row count as one alert; cycle hub symptoms are left out |
| Body signals before symptoms | At the top of the Symptoms report (website) and on the symptom history (app): your last five alerts, the vitals that moved, and whether a symptom followed |
| New symptoms | **Congestion or runny nose** and **Chills** are built-in symptoms, for logging what an alert came to |
| Coaches and chat | A coach rule can read **Overnight vitals away from your usual** while body signals are on, and Sparky can answer "how do my body signals look?" |

## The formula

```
raw load = workout load + all-day load (heart rate or walking)
strain   = 100 × ln(1 + 4 × raw load / anchor) / ln(1 + 4), at most 100
```

Workout load is the Edwards method: minutes in each heart-rate zone times the zone number. A workout with no heart rate counts as moderate. Lifting keeps heart rate low, so it is counted from the sets when that gives more: session effort × minutes × 0.5, where a set's effort is `10 − RIR`, else its RPE, and a working set with neither counts as RPE 8. A watch workout and a logged lifting session for the same time count once.

## Recovery caps

The score is held at 69 or below when the HRV part or the resting rate part falls below 40. Respiration more than 2 standard deviations above your usual, or skin temperature above it two nights running, caps the score too. They are warnings, never diagnoses. A measure shows **Learning** until it has 14 baseline nights.

## Training load

Recovery, strain and sleep sit beside a training-load card that compares this week with your usual week. The acute:chronic ratio is descriptive: it says how the week compares, not whether you are at risk. Walking outside workouts counts too, the same walking Strain counts, so a 20,000-step day with no logged workout shows in the load. A walk you logged as a workout is counted once, by the workout. Steps already synced count from the next time the reports load; no resync is needed.

## API and upgrading

The figures come from `GET /api/reports/daily-scores`, and the app and the website draw the same numbers. The History charts read `GET /api/reports/daily-scores/range?start=YYYY-MM-DD&end=YYYY-MM-DD` (same permission, at most 31 days), which returns each day's three headline scores (`score`, `status`, and for Sleep `scoreSource`); Strain's 90-day history is read once for the whole range. A night's score is worked out when the night is saved, so older nights keep the score they had.

- `GET /api/reports/daily-scores?date=YYYY-MM-DD` (needs the `reports` permission, `userId` for a family member) returns the three scores, each with a `status` of `ok`, `learning` or `noData`, and the parts behind them.
- `GET /api/reports/daily-scores/range?start=YYYY-MM-DD&end=YYYY-MM-DD` (same permission, at most 31 days) returns each day's three headline scores (`score`, `status`, and for Sleep `scoreSource`), for the history chart. Strain's 90-day history is read once for the whole range.
- The AI assistant and MCP clients get the same numbers through `sparky_get_sleep_science` with action `daily_scores` (read-only).

## What it is not

- Not a diagnosis, and no way to predict illness or injury: body signals only say your vitals moved, and many things (a late meal, travel, stress) move them. The scores do not compare one person with another, and the training-load ratio is descriptive: nothing says "danger". The figures come from `GET /api/reports/daily-scores`.
- Not comparable across people: each score is relative to the person's own recent history.
- Not available without data: no watch or ring means no Recovery, no workouts, heart rate or steps means no Strain, and the card says so instead of showing a zero.

Next step: [Reports](/features/reports) to carry on from here.
