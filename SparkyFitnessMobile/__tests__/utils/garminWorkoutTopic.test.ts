import type { WatchWorkoutStartPayload } from '../../modules/watch-connectivity';
import {
  buildGarminWorkoutTopic,
  GARMIN_NO_WORKOUT,
  GARMIN_WORKOUT_MAX_SETS,
  GARMIN_WORKOUT_NAME_MAX,
} from '../../src/utils/garminWorkoutTopic';
import { buildGarminSnapshot } from '../../src/utils/garminSnapshot';

const plan = (
  overrides: Partial<WatchWorkoutStartPayload> = {}
): WatchWorkoutStartPayload => ({
  sessionId: 'sess-1',
  workoutName: 'Push day',
  setOrder: ['1', '2', '3'],
  startedAt: '2026-12-05T10:00:00.000Z',
  exercises: [
    {
      exerciseEntryId: 'e1',
      name: 'Bench Press',
      supersetRun: null,
      sets: [
        {
          setId: '1',
          targetReps: 8,
          targetWeightKg: 62.504,
          restSeconds: 0,
          restAfterSeconds: 90,
          setType: 'warmup',
        },
        {
          setId: '2',
          targetReps: 5,
          targetWeightKg: 80,
          restSeconds: 90,
          restAfterSeconds: 120,
          setType: 'normal',
        },
      ],
    },
    {
      exerciseEntryId: 'e2',
      name: 'Plank',
      supersetRun: null,
      sets: [
        {
          setId: '3',
          targetReps: null,
          targetWeightKg: null,
          targetDurationSec: 45,
          timed: true,
          restSeconds: 60,
        },
      ],
    },
  ],
  ...overrides,
});

const leaves = (value: unknown): unknown[] =>
  Array.isArray(value)
    ? value.flatMap(leaves)
    : value !== null && typeof value === 'object'
      ? Object.values(value).flatMap(leaves)
      : [value];

describe('buildGarminWorkoutTopic', () => {
  test('no plan clears the watch', () => {
    expect(buildGarminWorkoutTopic(null)).toEqual(GARMIN_NO_WORKOUT);
    expect(buildGarminWorkoutTopic(undefined)).toEqual({ active: false });
  });

  test('projects the plan: ids, targets, rest after the set', () => {
    const topic = buildGarminWorkoutTopic(plan(), { unit: 'lb' });

    expect(topic).toEqual({
      active: true,
      sessionId: 'sess-1',
      name: 'Push day',
      unit: 'lb',
      startedAt: Date.parse('2026-12-05T10:00:00.000Z'),
      exercises: [
        {
          id: 'e1',
          name: 'Bench Press',
          sets: [
            { id: '1', reps: 8, weightKg: 62.5, restSec: 90, kind: 'warmup' },
            { id: '2', reps: 5, weightKg: 80, restSec: 120 },
          ],
        },
        {
          id: 'e2',
          name: 'Plank',
          sets: [{ id: '3', seconds: 45, restSec: 60 }],
        },
      ],
    });
  });

  test('never sends null or undefined', () => {
    const values = leaves(buildGarminWorkoutTopic(plan()));
    expect(values.some((v) => v === null || v === undefined)).toBe(false);
  });

  test('leaves out the cursor order when it is the natural one', () => {
    expect(buildGarminWorkoutTopic(plan()).order).toBeUndefined();
  });

  test('keeps the cursor order when supersets interleave the sets', () => {
    const topic = buildGarminWorkoutTopic(plan({ setOrder: ['1', '3', '2'] }));
    expect(topic.order).toEqual(['1', '3', '2']);
  });

  test('carries the superset run of each member and leaves it out of the rest', () => {
    const base = plan();
    const topic = buildGarminWorkoutTopic(
      plan({
        exercises: [
          { ...base.exercises[0], supersetRun: 0 },
          { ...base.exercises[1], supersetRun: 0 },
        ],
        setOrder: ['1', '3', '2'],
      })
    );
    expect(topic.exercises?.map((e) => e.ss)).toEqual([0, 0]);
    expect(topic.order).toEqual(['1', '3', '2']);
    expect(
      buildGarminWorkoutTopic(plan()).exercises?.every((e) => !('ss' in e))
    ).toBe(true);
  });

  test('sends no rest between partners of a round, and the rest after the round', () => {
    const set = (setId: string, rest: number) => ({
      setId,
      targetReps: 8,
      targetWeightKg: 50,
      restSeconds: rest,
      restAfterSeconds: 90,
    });
    const topic = buildGarminWorkoutTopic(
      plan({
        exercises: [
          {
            exerciseEntryId: 'a',
            name: 'Bench',
            supersetRun: 0,
            sets: [set('a1', 90), set('a2', 0)],
          },
          {
            exerciseEntryId: 'b',
            name: 'Row',
            supersetRun: 0,
            sets: [set('b1', 0), set('b2', 0)],
          },
        ],
        setOrder: ['a1', 'b1', 'a2', 'b2'],
      })
    );
    const rests = topic.exercises?.flatMap((e) =>
      e.sets.map((s) => [s.id, s.restSec])
    );
    expect(rests).toEqual([
      ['a1', 0],
      ['a2', 0],
      ['b1', 90],
      ['b2', 90],
    ]);
  });

  test('marks a bodyweight exercise and keeps its signed weight', () => {
    const topic = buildGarminWorkoutTopic(
      plan({
        exercises: [
          {
            exerciseEntryId: 'pu',
            name: 'Assisted pull-up',
            supersetRun: null,
            bodyweight: true,
            sets: [
              {
                setId: 'pu1',
                targetReps: 6,
                targetWeightKg: -40.8,
                restSeconds: 90,
              },
            ],
          },
          { exerciseEntryId: 'e', name: 'Row', supersetRun: null, sets: [] },
        ],
        setOrder: ['pu1'],
      })
    );
    expect(topic.exercises?.[0].bw).toBe(true);
    expect(topic.exercises?.[0].sets[0].weightKg).toBe(-40.8);
    expect(
      buildGarminWorkoutTopic(plan()).exercises?.every((e) => !('bw' in e))
    ).toBe(true);
  });

  test('cuts long names', () => {
    const topic = buildGarminWorkoutTopic(
      plan({ workoutName: 'A very long workout name that will not fit' })
    );
    expect(topic.name).toHaveLength(GARMIN_WORKOUT_NAME_MAX);
    expect(topic.name?.endsWith('…')).toBe(true);
  });

  test('marks a carry so the watch can show it without a rep box', () => {
    const topic = buildGarminWorkoutTopic(
      plan({
        exercises: [
          {
            exerciseEntryId: 'c1',
            name: 'Farmer carry',
            supersetRun: null,
            sets: [
              {
                setId: '9',
                carry: true,
                targetWeightKg: 32,
                restSeconds: 0,
              },
            ],
          },
        ],
        setOrder: ['9'],
      })
    );
    expect(topic.exercises?.[0].sets[0]).toEqual({
      id: '9',
      weightKg: 32,
      restSec: 0,
      kind: 'carry',
    });
  });

  test('cuts a session over the set cap and says so', () => {
    const sets = Array.from(
      { length: GARMIN_WORKOUT_MAX_SETS + 5 },
      (_, i) => ({
        setId: String(i + 1),
        targetReps: 10,
        targetWeightKg: 20,
        restSeconds: 60,
      })
    );
    const topic = buildGarminWorkoutTopic(
      plan({
        exercises: [
          { exerciseEntryId: 'e', name: 'Row', supersetRun: null, sets },
        ],
        setOrder: sets.map((s) => s.setId),
      })
    );
    expect(topic.exercises?.[0].sets).toHaveLength(GARMIN_WORKOUT_MAX_SETS);
    expect(topic.truncated).toBe(true);
    expect(topic.order).toBeUndefined();
  });

  test('a full-size session stays under the message cap', () => {
    const sets = Array.from({ length: GARMIN_WORKOUT_MAX_SETS }, (_, i) => ({
      setId: String(100000 + i),
      targetReps: 12,
      targetWeightKg: 102.5,
      restSeconds: 90,
      restAfterSeconds: 90,
      setType: 'normal',
    }));
    const topic = buildGarminWorkoutTopic(
      plan({
        exercises: Array.from({ length: 10 }, (_, i) => ({
          exerciseEntryId: `exercise-entry-${i}-uuid-0000-0000-000000`,
          name: 'Incline dumbbell bench press',
          supersetRun: null,
          sets: sets.slice(i * 6, i * 6 + 6),
        })),
        setOrder: sets.map((s) => s.setId),
      })
    );
    expect(JSON.stringify(topic).length).toBeLessThan(4.5 * 1024);
  });
});

describe('buildGarminSnapshot with a workout', () => {
  const context = {
    pushedAt: 1,
    today: '2026-12-05',
    history: [],
    ackedClientIds: [],
    failedClientIds: [],
    energyUnit: 'kcal' as const,
    workoutServerId: 's1',
  };

  test('adds the workout topic beside goals when given one', () => {
    const topic = buildGarminWorkoutTopic(plan());
    const snapshot = buildGarminSnapshot(context, topic);
    expect(Object.keys(snapshot.topics).sort()).toEqual(['goals', 'workout']);
    expect(snapshot.topics.workout).toEqual(topic);
  });

  test('has no workout topic unless one is given', () => {
    expect(Object.keys(buildGarminSnapshot(context).topics)).toEqual(['goals']);
  });
});
