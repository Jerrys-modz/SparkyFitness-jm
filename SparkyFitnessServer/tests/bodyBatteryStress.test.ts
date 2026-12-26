import { describe, expect, it } from 'vitest';
import {
  bodyBatteryLevel,
  buildBodyBatteryStressDay,
  dayToUtcRange,
  stressBand,
  type DailyHealthMetrics,
  type HealthMetricSamples,
} from '@workspace/shared';

const DAY = '2026-12-25';
const windowOf = (day: string, tz = 'America/New_York') => {
  const { start, end } = dayToUtcRange(day, tz);
  return { day, startMs: start.getTime(), endMs: end.getTime() };
};
const WINDOW = windowOf(DAY);
const at = (minutes: number) =>
  new Date(WINDOW.startMs + minutes * 60_000).toISOString();

const row = (
  metric: 'body_battery' | 'stress',
  samples: [number, number][],
  source = 'garmin',
  day = DAY
) =>
  ({
    metric,
    entry_date: day,
    source_provider: source,
    samples: samples.map(([minutes, level]) => ({ t: at(minutes), level })),
  }) as unknown as HealthMetricSamples;

const daily = (values: Partial<DailyHealthMetrics>) =>
  ({
    entry_date: DAY,
    source_provider: 'garmin',
    ...values,
  }) as unknown as DailyHealthMetrics;

describe('levels and bands', () => {
  it('puts each edge in the lower group', () => {
    expect([0, 25, 26, 50, 51, 75, 76, 100].map(bodyBatteryLevel)).toEqual([
      'low',
      'low',
      'moderate',
      'moderate',
      'good',
      'good',
      'excellent',
      'excellent',
    ]);
    expect([25, 26, 50, 51, 75, 76].map(stressBand)).toEqual([
      'rest',
      'low',
      'low',
      'medium',
      'medium',
      'high',
    ]);
  });
});

describe('buildBodyBatteryStressDay', () => {
  it('is null without either measure, on another day, or for an empty shell', () => {
    const none = { bodyBatteryRows: [], stressRows: undefined, metrics: [] };
    expect(buildBodyBatteryStressDay(none, WINDOW)).toBeNull();
    expect(
      buildBodyBatteryStressDay(
        {
          ...none,
          stressRows: [row('stress', [[0, 20]], 'garmin', '2026-12-24')],
          metrics: [daily({ body_battery_highest: null })],
        },
        WINDOW
      )
    ).toBeNull();
  });

  it('reads the latest level and prefers the device totals', () => {
    const result = buildBodyBatteryStressDay(
      {
        bodyBatteryRows: [
          row('body_battery', [
            [600, 30],
            [0, 10],
            [5, 20],
          ]),
        ],
        stressRows: [row('stress', [[0, 40]])],
        metrics: [
          daily({
            body_battery_highest: 39,
            body_battery_lowest: 5,
            body_battery_charged: 34,
            body_battery_drained: 26,
            avg_stress_level: 46,
            max_stress_level: 95,
          }),
        ],
      },
      WINDOW
    );
    expect(result?.bodyBattery).toEqual({
      source: 'garmin',
      latest: { value: 30, atMs: WINDOW.startMs + 600 * 60_000 },
      highest: 39,
      lowest: 5,
      charged: 34,
      drained: 26,
    });
    expect(result?.stress).toMatchObject({ average: 46, highest: 95 });
    expect(result?.points).toHaveLength(96);
    expect(result?.points[0]).toEqual({
      startMs: WINDOW.startMs,
      bodyBattery: 15,
      stress: 40,
    });
    expect(result?.points[1]).toMatchObject({
      bodyBattery: null,
      stress: null,
    });
  });

  it('keeps a real zero and works from the totals alone', () => {
    const result = buildBodyBatteryStressDay(
      {
        bodyBatteryRows: [],
        stressRows: [],
        metrics: [daily({ avg_stress_level: 0 })],
      },
      WINDOW
    );
    expect(result?.stress?.average).toBe(0);
    expect(result?.stress?.bandSeconds).toBeNull();
    expect(result?.bodyBattery).toBeNull();
    expect(result?.points).toEqual([]);
  });

  it('adds up bands without counting a gap in the readings', () => {
    const result = buildBodyBatteryStressDay(
      {
        bodyBatteryRows: [],
        // Every 3 minutes, then two hours off the wrist.
        stressRows: [
          row('stress', [
            [0, 10],
            [3, 30],
            [6, 60],
            [9, 90],
            [129, 10],
            [132, 10],
          ]),
        ],
        metrics: [],
      },
      WINDOW
    );
    expect(result?.stress?.bandSeconds).toEqual({
      rest: 540,
      low: 180,
      medium: 180,
      high: 180,
    });
    expect(result?.stress?.average).toBe(35);
  });

  it('never mixes two devices', () => {
    const result = buildBodyBatteryStressDay(
      {
        bodyBatteryRows: [],
        stressRows: [
          row('stress', [[0, 90]], 'zepp'),
          row('stress', [
            [0, 20],
            [3, 20],
          ]),
        ],
        metrics: [
          daily({ source_provider: 'zepp', avg_stress_level: 90 }),
          daily({ avg_stress_level: 20 }),
        ],
      },
      WINDOW
    );
    expect(result?.stress).toMatchObject({ source: 'garmin', average: 20 });
  });

  it('charts a 25-hour day in full', () => {
    const fall = windowOf('2026-11-01');
    const result = buildBodyBatteryStressDay(
      {
        bodyBatteryRows: [],
        stressRows: [
          {
            ...row('stress', [], 'garmin', '2026-11-01'),
            samples: [
              { t: new Date(fall.endMs - 1000).toISOString(), level: 5 },
            ],
          } as unknown as HealthMetricSamples,
        ],
        metrics: [],
      },
      fall
    );
    expect(result?.points).toHaveLength(100);
    expect(result?.points[99]?.stress).toBe(5);
  });
});
