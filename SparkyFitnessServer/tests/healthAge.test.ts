import { describe, expect, it } from 'vitest';
import {
  computeHealthAge,
  hba1cPercent,
  HEALTH_AGE_CURVES,
  healthAgeTypical,
  healthAgeYears,
  ldlMgPerDl,
  addDays,
  isFeatureEnabled,
  type HealthAgeData,
  type HealthAgeDayValue,
  type HealthAgeMetric,
} from '@workspace/shared';
import {
  buildHealthAge,
  resolveExerciseMinutes,
} from '../services/healthAgeService.js';
import type { HealthAgeRows } from '../models/healthAgeRepository.js';

const AS_OF = '2026-12-26';
/** 30 years old on `AS_OF`. */
const DOB = '1996-06-01';

const days = (value: number, count = 14): HealthAgeDayValue[] =>
  Array.from({ length: count }, (_, i) => ({
    day: addDays(AS_OF, -i),
    value,
  }));

/** The 30-year-old woman of Apple's worked example. */
const appleExample = (): HealthAgeData => ({
  dateOfBirth: DOB,
  sex: 'female',
  steps: days(8600),
  exercise: days(35),
  vo2Max: days(38),
  restingHeartRate: days(60),
  hrv: days(38.5),
  hasOtherHrv: false,
  sleepScore: days(70),
  hba1c: [{ day: AS_OF, value: 5.5, unit: '%' }],
  ldl: [],
  pregnancies: [],
});

const part = (data: HealthAgeData, id: HealthAgeMetric) =>
  computeHealthAge(data, AS_OF).parts.find((p) => p.id === id);

describe('health age', () => {
  it("matches Apple's worked example", () => {
    const result = computeHealthAge(appleExample(), AS_OF);
    expect(result.status).toBe('ok');
    expect(result.age).toBe(30);
    expect(Math.abs((result.difference ?? 0) - -3.9)).toBeLessThanOrEqual(0.2);
    expect(result.healthAge).toBe(26.1);
  });

  it('gives the printed years at every point and holds past the ends', () => {
    for (const [metric, curve] of Object.entries(HEALTH_AGE_CURVES)) {
      const id = metric as HealthAgeMetric;
      for (const [value, years] of curve) {
        expect(healthAgeYears(id, value)).toBeCloseTo(years);
      }
      const first = curve[0]!;
      const last = curve[curve.length - 1]!;
      expect(healthAgeYears(id, first[0] - 100)).toBe(first[1]);
      expect(healthAgeYears(id, last[0] + 100)).toBe(last[1]);
    }
  });

  it('reads typical values between ages and averages with no sex', () => {
    expect(healthAgeTypical('vo2Max', 35, 'male')).toBeCloseTo(35.9);
    expect(healthAgeTypical('vo2Max', 18, 'male')).toBe(39.5);
    expect(healthAgeTypical('restingHeartRate', 30, null)).toBe(65.75);
    expect(
      computeHealthAge({ ...appleExample(), sex: null }, AS_OF).sexAveraged
    ).toBe(true);
  });

  it('needs seven days, and does not count an old VO2 max', () => {
    const six = { ...appleExample(), steps: days(8000, 6) };
    expect(computeHealthAge(six, AS_OF)).toMatchObject({
      status: 'missing',
      healthAge: null,
      missing: ['steps'],
    });
    expect(part(six, 'steps')?.reason).toBe('notEnoughDays');
    expect(
      computeHealthAge({ ...six, steps: days(8000, 7) }, AS_OF).status
    ).toBe('ok');

    const old = {
      ...appleExample(),
      vo2Max: [{ day: addDays(AS_OF, -30), value: 38 }],
    };
    expect(computeHealthAge(old, AS_OF).missing).toEqual(['vo2Max']);
  });

  it('counts a missing optional part as nothing and says why', () => {
    const data = { ...appleExample(), hrv: [], hasOtherHrv: true };
    expect(part(data, 'hrv')).toMatchObject({
      years: null,
      reason: 'hrvNotSdnn',
    });
    expect(part(data, 'ldl')?.reason).toBe('noData');
    expect(computeHealthAge(data, AS_OF).status).toBe('ok');
  });

  it('converts lab units and ignores unknown ones', () => {
    expect(hba1cPercent(48, 'mmol/mol')).toBeCloseTo(6.542);
    expect(ldlMgPerDl(3, 'mmol/L')).toBeCloseTo(116.01);
    expect(ldlMgPerDl(100, 'mg/dl')).toBe(100);
    expect(hba1cPercent(40, 'g/L')).toBeNull();
    const unknown = {
      ...appleExample(),
      ldl: [{ day: AS_OF, value: 3, unit: 'g/L' }],
    };
    expect(part(unknown, 'ldl')?.reason).toBe('unknownUnit');
    const older = {
      ...appleExample(),
      ldl: [
        { day: AS_OF, value: 3, unit: 'g/L' },
        { day: addDays(AS_OF, -364), value: 100, unit: 'mg/dL' },
      ],
    };
    expect(part(older, 'ldl')?.years).toBe(0);
    const tooOld = {
      ...appleExample(),
      ldl: [{ day: addDays(AS_OF, -365), value: 100, unit: 'mg/dL' }],
    };
    expect(part(tooOld, 'ldl')?.years).toBeNull();
  });

  it('is not shown in pregnancy, for 12 weeks after, or outside 18 to 80', () => {
    const status = (changes: Partial<HealthAgeData>) =>
      computeHealthAge({ ...appleExample(), ...changes }, AS_OF).status;
    const pregnancy = (endedOn: string | null) => ({
      pregnancies: [{ startedOn: '2026-01-01', endedOn }],
    });
    expect(status(pregnancy(null))).toBe('pregnancy');
    expect(status(pregnancy(addDays(AS_OF, -84)))).toBe('pregnancy');
    expect(status(pregnancy(addDays(AS_OF, -85)))).toBe('ok');
    expect(status({ dateOfBirth: '2009-01-01' })).toBe('underAge');
    expect(status({ dateOfBirth: '1945-01-01' })).toBe('overAge');
    expect(
      computeHealthAge({ ...appleExample(), dateOfBirth: null }, AS_OF).missing
    ).toEqual(['dateOfBirth']);
  });

  it('suggests the habit with the most to gain', () => {
    const data = { ...appleExample(), steps: days(5000), sleepScore: days(95) };
    expect(computeHealthAge(data, AS_OF).nextStep).toEqual({
      metric: 'steps',
      from: 5000,
      to: 6000,
      years: 0.6,
    });
    const best = {
      ...appleExample(),
      steps: days(13000),
      exercise: days(90),
      sleepScore: days(95),
    };
    expect(computeHealthAge(best, AS_OF).nextStep).toBeNull();
  });

  it('is on by default on both apps and can be turned off', () => {
    const off = {
      choices: { web: { healthAge: false }, mobile: {} },
      cycleEnabled: undefined,
    };
    const unset = { choices: undefined, cycleEnabled: undefined };
    expect(isFeatureEnabled('healthAge', 'web', unset)).toBe(true);
    expect(isFeatureEnabled('healthAge', 'web', off)).toBe(false);
    expect(isFeatureEnabled('healthAge', 'mobile', off)).toBe(true);
  });
});

const rows = (changes: Partial<HealthAgeRows> = {}): HealthAgeRows => ({
  steps: days(8000),
  intensityMinutes: [],
  appleExercise: [],
  workoutMinutes: [],
  vo2Max: days(38),
  restingHeartRate: days(60),
  appleHrv: [],
  hasOtherHrv: false,
  sleepScore: [],
  hba1c: [],
  ldl: [],
  pregnancies: [],
  ...changes,
});

describe('health age exercise minutes', () => {
  const from = addDays(AS_OF, -59);

  it('prefers device intensity minutes, then Apple exercise time', () => {
    const resolved = resolveExerciseMinutes(
      rows({
        intensityMinutes: [{ day: AS_OF, value: 40 }],
        appleExercise: [
          { day: AS_OF, value: 25 },
          { day: addDays(AS_OF, -1), value: 2400 },
        ],
        workoutMinutes: [{ day: AS_OF, value: 90 }],
      }),
      from,
      AS_OF
    );
    expect(resolved.fromWorkouts).toBe(false);
    expect(resolved.series).toEqual([
      { day: AS_OF, value: 40 },
      { day: addDays(AS_OF, -1), value: 40 },
    ]);
  });

  it('falls back to workouts, zero only on days with steps', () => {
    const resolved = resolveExerciseMinutes(
      rows({
        steps: days(8000, 2),
        workoutMinutes: [{ day: addDays(AS_OF, -5), value: 30 }],
      }),
      from,
      AS_OF
    );
    expect(resolved.fromWorkouts).toBe(true);
    expect(resolved.series).toHaveLength(3);
    expect(resolved.series.reduce((sum, d) => sum + d.value, 0)).toBe(30);
  });

  it('is missing when nothing was ever logged', () => {
    expect(resolveExerciseMinutes(rows(), from, AS_OF).series).toEqual([]);
  });

  it('works out each week of history from one read', () => {
    const response = buildHealthAge({
      rows: rows({ intensityMinutes: days(30) }),
      dateOfBirth: DOB,
      gender: 'female',
      weekEnds: [addDays(AS_OF, -14), AS_OF],
    });
    expect(response.asOf).toBe(AS_OF);
    expect(response.history).toEqual([
      { asOf: addDays(AS_OF, -14), healthAge: null, difference: null },
      {
        asOf: AS_OF,
        healthAge: response.healthAge,
        difference: response.difference,
      },
    ]);
  });
});
