# Health age

![The Health age card](/screenshots/reports/cards/health-age.png)

One number in years that compares your habits and readings with typical people. It is not a measure of ageing, it does not predict how long you will live, and it is not a medical result.

1. Open **Reports → Measurements**. In the app, open **Reports → Health age**.
2. The card shows the number, how far it is above or below your age, and every part that went into it.

You need a date of birth, steps, exercise minutes, VO2 max and resting heart rate. Until then there is no number, and the card lists what is missing.

## What the card shows

| On the card              | What it means                                                                |
| ------------------------ | ---------------------------------------------------------------------------- |
| The number               | Your age plus the years from every part below, to one decimal                |
| "… years below your age" | The total of the parts                                                       |
| Week ending              | The last finished week. The number changes once a week                       |
| Each part                | Your average, what it is compared with, and the years it adds or takes off   |
| Not counted              | No data, too few days, or a unit that is not recognised. It counts as 0      |
| Next step                | The one change in steps, exercise or sleep with the most to gain             |
| Chart                    | The same figure for earlier weeks, worked out again from your data each time |

## How each part counts

Your value is placed between these points. Past either end, the end value is used.

| Part                               | Value: years                                                                     | Data read               |
| ---------------------------------- | -------------------------------------------------------------------------------- | ----------------------- |
| Steps a day                        | 2000: +4, 3000: +2.3, 4000: +1.25, 6000: 0, 8000: −0.7, 10000: −1.1, 13000: −1.5 | 60 days, at least 7     |
| Exercise minutes a day             | 5: +2, 10: +1.1, 20: 0, 30: −0.6, 50: −1.3, 60: −1.5, 90: −2                     | 60 days, at least 7     |
| VO2 max minus typical              | −13: +4, 0: 0, +13: −4                                                           | 30 days, at least 1     |
| Resting heart rate minus typical   | −10: −1, 0: 0, +5: +0.7, +10: +1.7, +16: +3                                      | 60 days, at least 7     |
| Overnight HRV (SDNN) minus typical | −9: +2, 0: 0, +5: −0.55, +10: −0.75, +20: −1                                     | 60 days, at least 7     |
| Sleep score                        | 60: +2.5, 80: 0, 95: −1.5                                                        | 60 days, at least 7     |
| HbA1c %                            | 5: −1, 5.6: 0, 6.5: +1.5, 10: +3.5                                               | Latest result in a year |
| LDL mg/dL                          | 70: −2, 100: 0, 190: +2.5                                                        | Latest result in a year |

## Typical values

Straight lines between ages. With no sex on your profile, the two are averaged.

| Age                        | 20   | 30   | 40   | 50   | 60   | 70   | 80   |
| -------------------------- | ---- | ---- | ---- | ---- | ---- | ---- | ---- |
| VO2 max, male              | 39.5 | 37.1 | 34.7 | 32.4 | 30.0 | 27.7 | 25.3 |
| VO2 max, female            | 29.8 | 28.7 | 27.7 | 26.7 | 25.6 | 24.6 | 23.6 |
| Resting heart rate, male   | 64   | 64   | 64.5 | 64   | 62   | 58.5 | 58   |
| Resting heart rate, female | 68   | 67.5 | 67.5 | 66.5 | 64   | 62.3 | 61   |
| HRV, male                  | 50   | 43   | 37   | 32   | 28.5 | 27.3 | 28   |
| HRV, female                | 43.5 | 39.3 | 34   | 30   | 27.5 | 25   | 24   |

## Where this comes from, and what is approximate

The method follows Apple's published [Development of Health Age](https://www.apple.com/health/pdf/Development_of_Health_Age_DEC_2026.pdf). The end points and zero points are Apple's tables; the points between them and the typical values were read off Apple's charts, so they are approximate. This is SparkyFitness's own estimate, not Apple's number.

- Exercise minutes come from your device's intensity minutes or Apple's exercise time, and from logged workouts when no device reports either.
- HRV is counted only from Apple Health, because other devices measure it differently.
- The typical VO2 max values are from watches, so they are lower than the lab norms behind the fitness age on the [VO2 max](/features/vo2-max) card.

## Good to know

- Health age is hidden under 18, over 80, during pregnancy and for 12 weeks after it.
- Only you can see it. Nobody with family access can.
- Turn it off in **Settings → Features**. If you use a wheelchair, the step comparison will not fit you, so turning it off is reasonable.
