# Treadmill Runs

![The exercise card on the Diary](/screenshots/diary/cards/exercise.png)

An indoor run has no GPS route, so its distance comes from your steps, your watch, or the number on the machine. This page covers each one and how to make them agree.

## Where the distance comes from

| How you recorded it | The distance is | Corrected? |
| --- | --- | --- |
| Indoor on the phone, left as filled in | Steps times your stride | No |
| Indoor on the phone, typed from the display | What you typed | Yes, if the correction is on |
| Indoor on the watch, keeping the watch distance | The watch's own estimate | No |
| Indoor on the watch, typed on the wrist | What you typed | Yes, if the correction is on |
| Synced from Garmin | The watch's estimate, or your belt pace if you set one | See [Garmin treadmill runs](#garmin-treadmill-runs) |
| Summary screen, **Treadmill distance** | What you typed | Yes, if the correction is on |

A correction applies once, when a figure is read from the display. It never stacks on a distance from steps or from the watch. The app and the Apple Watch only; the web app does not record runs.

## Your stride

1. Open **Settings → Workout → Treadmill & stride**.
2. Find your row under **Treadmill & stride**.

Each row says where the stride stands: **typical**, **learned from N distances**, or **set by you**. Every saved distance teaches it, and newer ones move it less, so one odd treadmill does not undo it.

Tap a stride to change it. **Save** refuses a step under 0.3 m or over 2.5 m. **Measure it on a track** takes the steps you took and the real distance, with at least 150 steps and 100 m, and sets the stride. **Reset** goes back to the typical stride.

## Is your treadmill accurate?

This fixes every figure you type in from a machine whose display is off, on the phone and on the watch. It never learns by itself and never touches a distance from steps.

**Treadmill display** starts at **About right**. Choose **More** or **Less** and enter how far off, up to 25%. The correction divides the display figure by one plus the percent, so a display 4% long that shows 5.20 km saves 5.00 km, and the pace follows the saved figure.

**Not sure? Work it out from your steps** takes the steps and what the treadmill showed; **Check my treadmill** says how far off it is and offers **Use this correction**. Nothing changes until you press it.

## The watch's own estimate

A watch guesses distance from arm swing, and the guess can be off by a steady amount. Each time you enter the treadmill's figure after a watch run, the app works out the gap and the watch applies it to its next treadmill run. Walks and runs are learned apart.

**Watch's own estimate** shows the raise or drop, such as "Raised by 9.6%", and how many runs it learned from. **Reset** forgets it. Saved runs never change.

## Garmin treadmill runs

A Garmin watch guesses treadmill distance from arm swing, so the lap paces can be well off. Set the pace you run at on the belt and new treadmill runs from Garmin use it.

| Where | What to do |
| --- | --- |
| Web: **Settings** > **Developer & Integrations** > **Food & Exercise Data Providers**, on your Garmin Connect account | Enter **Treadmill belt pace** and press **Save** |
| App: **Settings → Workout → Treadmill & stride**, under **Garmin treadmill runs** (shown while Garmin is linked) | Enter **Belt pace** and press **Save** |

Type minutes and seconds, such as 9:30, per kilometre or mile as in your settings. Empty the field and save to turn it off.

- Running laps get their time at that pace. Warm-up, recovery, rest and cool-down laps are treated as walking.
- If you used **Calibrate & Save** on the watch, that total is kept and the walking laps share what the running did not cover. If the total does not fit the pace, the run is left as Garmin sent it.
- It applies to runs that sync for the first time after you save. Runs already in your diary keep their distances, also when you change the pace later. To correct older runs, use **Fix past treadmill runs** below.
- A run whose laps carry no labels is left as Garmin sent it.
- For a run at another pace, edit its distance in the diary; later syncs keep your figure. If your program mixes speeds, leave the pace empty.

**Fix past treadmill runs** shows under the saved pace when older Garmin treadmill runs would change, with how many.

| Control | What it does |
| --- | --- |
| **Fix past treadmill runs** | Lists each run with its running pace and distance now and after the fix. Nothing changes yet |
| Tick box (web) or switch (app) | Leaves out a run you did at another belt pace |
| **Fix runs** | Saves the chosen runs. A run fixed this way is not offered again |
| **Cancel** | Closes the list and changes nothing |

If the belt was at another pace that day, open the run and change **Belt pace of this run**. On the web it is under the run's statistics, in the app under its laps. Only that run changes, and later syncs keep it. Leave the field empty to go back to the watch's own laps. A pace that would need more running than the distance of a calibrated run is refused.

## Cadence and stride on a watch run

A watch run is saved as soon as it reaches the phone, which can be before the watch's steps reach Apple Health. When that happens the run is saved without cadence and stride, and the app measures it again every 15 minutes while it is open, for up to three days, until the steps arrive. It then adds them to the run you already have and teaches your stride if you entered the treadmill's distance. The app also looks back over the last three days for runs and walks saved without cadence, and measures those too.

## While you record

At Finish, the distance field is filled in from your steps. Leave it and nothing is learned. Change it and you are reading the treadmill: the corrected figure is saved, and the stride learns from that true distance, not from the display.

The summary screen's **Treadmill distance** card works the same way. When a correction applies, it shows what the machine showed next to what was saved, for example "Treadmill showed 5.20 km. Saved as 5.00 km with your +4% correction." A distance typed on the watch is corrected once, when the phone files the run.

The stride comes from this phone's step counter, so it is only right for this phone. The correction describes one machine, and you may use a different treadmill at home and at the gym, or change phones. Neither needs a server setting (only the Garmin belt pace is kept on the server), and the saved distance is already the corrected one. The cost is that a new phone starts with the typical stride and no correction.

## If it does not work

The saved distance equals what the machine showed. Check **Treadmill display** is not on **About right**, and that you typed the figure rather than leaving the step-count distance; a correction only ever applies to a typed figure.

See also [GPS Activity Recording](/features/exercises/gps-activity-recording) and [Shoe Inventory](/features/exercises/shoe-inventory).

Next step: [Exercise Diary](/features/diary/exercise) to carry on from here.
