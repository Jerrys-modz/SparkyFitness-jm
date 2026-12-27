# Troubleshooting

![The Diary](/screenshots/diary/diary-overview.png)

The five cases people meet most, with the fix for each.

1. Find the symptom you see.
2. Do the one fix under it.
3. If it still fails, open the dialog's **Troubleshooting** section and copy the detail into a bug report.

## A provider saves but never syncs

**Symptom:** the provider card is there, and no data arrives.

**Fix:** open the card and check two things. **Activate this provider** must be on, and **Sync Frequency** must be what you want; it starts at **Manual**, which waits for your press. Press **Sync**.

## A button stays grey

**Symptom:** a button is pale and does nothing.

**Fix:** each one waits for its input. **Apply** in **Set time for entries** needs a ticked entry and a time. **Add to Meal** needs a **Quantity**. **Save Entry** is grey while the entry saves.

## An entry is missing after an import

**Symptom:** a workout or a weight did not arrive.

**Fix:** open the provider card and press **Sync**. For an older date, open **Sync {{provider}} Data** and pick a range, such as **Last 30 Days**, or set **Start Date** and **End Date**. The card's **Last Sync** tells you when it last ran.

## A barcode finds nothing

**Symptom:** the scan returns no food.

**Fix:** press **Other sources** to compare the other providers, or type the name in the search. If the product is new, press **Add New Food** and type the label. A provider must be set in **Settings → Developer & Integrations → Food & Exercise Data Providers** before it can answer.

## A sync failed

**Symptom:** the import stops and the card shows an error.

**Fix:** press **Sync** to try again. A large first import can time out; use **Sync {{provider}} Data** and a shorter range, then a second range for the rest. The dialog's **Troubleshooting** section holds the detail to send with a bug report.

## Workouts do not show in my calendar

**Symptom:** you added the [calendar link](/features/settings/calendar-link), but the calendar stays empty or old.

**Fix:** look at **Last read** under **Settings → Developer & Integrations → Calendar link**.

- **No calendar has read this link yet:** the calendar cannot reach your server. Google and Outlook on the web need a server that is reachable from the internet; a home server without a public address never works with them. Use Apple Calendar on a device in the same network instead. Opening a home server to the internet is a security decision, not a quick fix, so do not do it only for this.
- **Read a while ago:** the calendar has not looked again yet. Google can take a day or more, and SparkyFitness cannot speed it up.
- **Read just now, but nothing shows:** check that a training program or workout plan is on, and that **Show in the calendar** includes that kind of workout.
- **The link answers with a 404 error:** it was replaced or removed. Remove the old calendar and add the new link.

Next step: [External Providers](/features/settings/external-providers) for the provider list and what each one brings.
