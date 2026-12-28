import {
  buildMaxDaySession,
  maxDayTotal,
  testedMaxFromSets,
} from '../../src/utils/maxDay';
import type { MaxDayLift } from '../../src/stores/maxDayStore';

const lift: MaxDayLift = {
  exerciseId: '11111111-1111-4111-8111-111111111111',
  name: 'Bench',
  equipment: ['barbell'],
  expectedMax: 180,
  from: null,
  attempts: [
    { weight: 162.5, result: 'good' },
    { weight: 172.5, result: 'missed' },
  ],
  stopped: true,
  override: null,
};

describe('max day', () => {
  it('saves a miss with no reps and no weight, only a note', () => {
    const session = buildMaxDaySession({
      id: '22222222-2222-4222-8222-222222222222',
      name: 'Max day',
      date: '2026-12-28',
      finishedAt: '2026-12-28T12:00:00.000Z',
      unit: 'kg',
      lifts: [lift],
      missedNote: (weight) => `Missed ${weight}`,
    });
    expect(session.is_max_day).toBe(true);
    expect(session.exercises?.[0]?.sets?.[1]).toMatchObject({
      reps: 0,
      weight: null,
      notes: 'Missed 172.5',
    });
  });

  it('totals only made lifts', () => {
    expect(maxDayTotal([lift, lift])).toBe(325);
  });

  it('reads the tested max from max days only', () => {
    const set = { date: '2026-12-01', reps: 1 };
    expect(
      testedMaxFromSets([
        { ...set, weightKg: 200, maxDay: false },
        { ...set, weightKg: 180, maxDay: true },
      ])?.weightKg
    ).toBe(180);
  });
});
