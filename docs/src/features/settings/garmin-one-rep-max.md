# Send one-rep maxes to Garmin Connect

Garmin Connect can set the weights of a strength workout as a percentage of your one-rep max. This sends it the one-rep maxes SparkyFitness estimates from the sets you log, so you don't type them in yourself.

**Open it.** On the web, go to **Settings > Developer & Integrations > Food & Exercise Data Providers** and find your **Garmin Connect (unofficial)** account.

| Control                | What it does                                                                                              |
| ---------------------- | --------------------------------------------------------------------------------------------------------- |
| **Send one-rep maxes** | Sends them once, now. Nothing is sent by itself                                                           |
| Result line            | How many were sent, how many Garmin already had as high or higher, and how many lifts Garmin has none for |

## What is sent

- The best estimate of the last 90 days for each weighted lift, from sets of 12 reps or fewer.
- Only lifts Garmin keeps a one-rep max for, matched by name. Two of your exercises that are the same lift on Garmin send the higher one.
- A one-rep max on Garmin is never lowered. To lower one, change it in Garmin Connect.
- Bodyweight exercises are left out, because their load includes your body weight.

An estimate is worked out from what you lifted for reps; it is not a tested maximum.

Only you can send them; family members acting on your behalf do not see the button.
