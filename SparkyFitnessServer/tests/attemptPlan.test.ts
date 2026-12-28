import { describe, expect, it } from 'vitest';
import {
  bestGoodAttempt,
  expectedMaxFromSets,
  planAttempts,
  planMaxDayWarmups,
  suggestNextAttempt,
  type Attempt,
} from '@workspace/shared';

describe('planAttempts', () => {
  it('rounds down to what can be loaded', () => {
    expect(planAttempts(180, 'normal', 2.5)).toEqual([162.5, 172.5, 180]);
    expect(planAttempts(400, 'normal', 5)).toEqual([360, 380, 400]);
  });

  it('never goes under the empty bar', () => {
    expect(planAttempts(20, 'safe', 2.5, 20)).toEqual([20, 20, 20]);
  });
});

describe('planMaxDayWarmups', () => {
  it('works back from the first attempt with few reps', () => {
    const warmups = planMaxDayWarmups(160, 2.5, 20);
    expect(warmups.map((w) => w.reps)).toEqual([5, 3, 2, 1, 1]);
    expect(warmups.map((w) => w.weight)).toEqual([
      62.5, 87.5, 110, 127.5, 142.5,
    ]);
  });
});

describe('suggestNextAttempt', () => {
  const planned = [162.5, 172.5, 180];

  it('follows the plan after a good attempt', () => {
    const done: Attempt[] = [{ weight: 162.5, result: 'good' }];
    expect(suggestNextAttempt(planned, done, 2.5)).toBe(172.5);
  });

  it('goes halfway after a hard one', () => {
    const done: Attempt[] = [{ weight: 162.5, result: 'hard' }];
    expect(suggestNextAttempt(planned, done, 2.5)).toBe(167.5);
  });

  it('never goes heavier after a miss', () => {
    const done: Attempt[] = [
      { weight: 162.5, result: 'good' },
      { weight: 172.5, result: 'missed' },
    ];
    expect(suggestNextAttempt(planned, done, 2.5)).toBe(172.5);
    expect(bestGoodAttempt(done)).toBe(162.5);
  });

  it('stops after the last attempt', () => {
    const done: Attempt[] = planned.map((weight) => ({
      weight,
      result: 'good',
    }));
    expect(suggestNextAttempt(planned, done, 2.5)).toBeNull();
  });
});

describe('expectedMaxFromSets', () => {
  const set = { date: '2026-12-12', weightKg: 100, reps: 3 };

  it('estimates from short sets inside the window', () => {
    const result = expectedMaxFromSets([set], '2026-11-16');
    expect(result?.oneRepMaxKg).toBeCloseTo(110, 5);
  });

  it('gives nothing when the sets are long or old, so the app asks', () => {
    expect(expectedMaxFromSets([{ ...set, reps: 8 }], '2026-11-16')).toBeNull();
    expect(expectedMaxFromSets([set], '2026-12-13')).toBeNull();
  });
});
