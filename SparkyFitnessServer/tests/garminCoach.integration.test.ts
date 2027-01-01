/**
 * Garmin Coach workouts and the sets one-rep maxes come from, against real
 * rows as the app user under row-level security.
 *
 * Skipped unless a test database is reachable.
 */
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { endPool } from '../db/poolManager.js';
import {
  coachWorkoutsAreFresh,
  getCoachWorkouts,
  replaceCoachWorkouts,
  type CoachWorkoutRow,
} from '../models/garminCoachRepository.js';
import { getBestSets } from '../models/garminOneRepMaxRepository.js';

function ownerClient() {
  return new pg.Client({
    host: process.env.SPARKY_FITNESS_DB_HOST,
    port: Number(process.env.SPARKY_FITNESS_DB_PORT) || 5432,
    database: process.env.SPARKY_FITNESS_DB_NAME,
    user: process.env.SPARKY_FITNESS_DB_USER,
    password: process.env.SPARKY_FITNESS_DB_PASSWORD,
    connectionTimeoutMillis: 2000,
  });
}

async function isDbReachable(): Promise<boolean> {
  const required = process.env.REQUIRE_TEST_DB === '1';
  if (process.env.SKIP_RLS_MATRIX === '1' && !required) return false;
  if (
    !process.env.SPARKY_FITNESS_DB_HOST ||
    !/(^|[_-])test([_-]|$)/i.test(process.env.SPARKY_FITNESS_DB_NAME ?? '')
  ) {
    if (required) throw new Error('REQUIRE_TEST_DB=1 needs a test database.');
    return false;
  }
  const probe = ownerClient();
  try {
    await probe.connect();
    await probe.query('SELECT 1');
    return true;
  } catch (error) {
    if (required) throw error;
    return false;
  } finally {
    await probe.end().catch(() => {});
  }
}

const RUN = await isDbReachable();
const TODAY = '2026-12-31';

describe.runIf(RUN)('Garmin Coach workouts', () => {
  const db = ownerClient();
  const userId = randomUUID();
  const otherId = randomUUID();
  const workout = (
    workout_uuid: string,
    workout_date: string,
    name = 'Base'
  ): CoachWorkoutRow => ({
    workout_uuid,
    workout_date,
    name,
    sport: 'running',
    planned_minutes: 40,
    is_hard: false,
  });
  const read = async (actor = userId) =>
    (
      await getCoachWorkouts(userId, actor, '2026-12-01', '2027-01-31', TODAY)
    ).map((w) => `${w.workout_date} ${w.workout_uuid} ${w.name}`);

  beforeAll(async () => {
    await db.connect();
    for (const id of [userId, otherId]) {
      await db.query(
        `INSERT INTO public."user" (id, name, email, email_verified)
         VALUES ($1, 'Coach test', $2, true)`,
        [id, `${id}@example.test`]
      );
    }
    await db.query(
      `INSERT INTO external_data_providers
         (user_id, provider_name, provider_type, is_active)
       VALUES ($1, 'Garmin', 'garmin', true)`,
      [userId]
    );
  });
  afterAll(async () => {
    await db.query('DELETE FROM public."user" WHERE id = ANY($1)', [
      [userId, otherId],
    ]);
    await db.end();
    await endPool();
  });

  it('replaces the days ahead and keeps today and the past', async () => {
    expect(await coachWorkoutsAreFresh(userId, 6)).toBe(false);
    await replaceCoachWorkouts(
      userId,
      '2026-12-30',
      [
        workout('a', '2026-12-30'),
        workout('b', TODAY),
        workout('c', '2027-01-02'),
      ],
      true
    );
    await replaceCoachWorkouts(
      userId,
      TODAY,
      [workout('c', '2027-01-02', 'Tempo'), workout('d', '2027-01-03')],
      false
    );
    expect(await read()).toEqual([
      '2026-12-30 a Base',
      '2026-12-31 b Base',
      '2027-01-02 c Tempo',
      '2027-01-03 d Base',
    ]);
    expect(await coachWorkoutsAreFresh(userId, 6)).toBe(true);
    // Today became a rest day.
    await replaceCoachWorkouts(
      userId,
      TODAY,
      [workout('d', '2027-01-03')],
      true
    );
    expect(await read()).toEqual(['2026-12-30 a Base', '2027-01-03 d Base']);
  });

  it('shows nothing to another account', async () => {
    expect(await read(otherId)).toEqual([]);
  });

  it('drops the coming ones once Garmin is no longer linked', async () => {
    await db.query(
      'UPDATE external_data_providers SET is_active = false WHERE user_id = $1',
      [userId]
    );
    expect(await read()).toEqual(['2026-12-30 a Base']);
  });

  it('takes the best recent weighted set per exercise', async () => {
    const add = async (
      name: string,
      modality: string,
      day: string,
      sets: [number, number][]
    ) => {
      const { rows } = await db.query(
        `INSERT INTO exercise_entries
           (user_id, exercise_name, entry_date, modality, duration_minutes, calories_burned)
         VALUES ($1, $2, $3, $4, 0, 0) RETURNING id`,
        [userId, name, day, modality]
      );
      for (const [i, [weight, reps]] of sets.entries()) {
        await db.query(
          `INSERT INTO exercise_entry_sets
             (exercise_entry_id, set_number, weight, reps)
           VALUES ($1, $2, $3, $4)`,
          [rows[0].id, i + 1, weight, reps]
        );
      }
    };
    await add('Squat', 'weight_reps', '2026-12-10', [
      [100, 5],
      [110, 1],
      [60, 20],
    ]);
    await add('Squat', 'weight_reps', '2026-01-10', [[200, 1]]);
    await add('Pull-up', 'bodyweight_reps', '2026-12-10', [[20, 5]]);
    expect(await getBestSets(userId, '2026-10-01')).toEqual([
      { name: 'Squat', weight_kg: 100, reps: 5 },
    ]);
  });
});
