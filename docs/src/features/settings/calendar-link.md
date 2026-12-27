# Calendar Link

See your planned runs and lifts next to everything else in Google, Apple or Outlook calendar. You add one private link once, and new or moved workouts follow by themselves.

![The Calendar link section with a new link](/screenshots/settings/cards/calendar-link.png)

Open **Settings → Developer & Integrations → Calendar link** on the website, or **Settings → Calendar link** in the mobile app. It is off until you press **Create link**.

| Control | What it does |
| --- | --- |
| **Create link** | Makes your link and shows it once |
| **Copy** | Copies the link, for Outlook or any other calendar that takes an address |
| **Add to Google** | Opens Google Calendar, which asks to add it. Hidden when your server has a home network address |
| **Add to Apple Calendar** | Opens the subscribe prompt of your Mac, iPhone or iPad. The Android app leaves this button out |
| **Show in the calendar** | **Runs and lifts**, **Runs only** or **Lifts only**. Runs include walking, cycling and other cardio |
| **Hide details** | Every event says only "Workout", with no steps or exercises |
| **Last read** | Which calendar read the link last, and when |
| **Replace link** | Makes a new link. The old one stops at once |
| **Remove link** | Turns the link off at once |

**What you see.** Each planned workout is an all-day event, from 14 days back to 56 days ahead, with its steps or exercises in the notes. A finished workout gets a check mark. Event text is in English.

**One way only.** Moving or deleting an event in your calendar does not change your plan. Meals and medications are never in the link, and SparkyFitness does not read your appointments.

**How fast it updates.** Your calendar decides when to read the link again. Google can take a day or more, so do not rely on it for a change made this morning.

**Keep the link private.** Anyone who has it can see these workouts without signing in. If it gets out, press **Replace link**. Someone acting on your behalf cannot see or change it.

## Servers at home

Google and Outlook on the web read the link from their own computers, not from your phone. If your server can only be reached on your home network, they can never read it. Apple Calendar reads it from your own device, so it works while that device is on the same network, or connected to it by VPN. Choose the device itself, not iCloud, as the place for the subscription.

![The Calendar link section on a home server](/screenshots/settings/cards/calendar-link-home-server.png)

Events missing? See [Troubleshooting](/features/troubleshooting#workouts-do-not-show-in-my-calendar).
