import type { GarminCoachWorkouts } from '@workspace/shared';
import { withClient } from '../db/clientScope.js';

export type CoachWorkoutRow = Omit<
  GarminCoachWorkouts,
  'user_id' | 'synced_at'
>;

/**
 * Replaces what Garmin Coach has coming. Garmin moves and rewrites workouts as
 * the plan adapts, so the days ahead are always the last answer. Today is only
 * replaced when Garmin answered for it: a workout already done can be missing
 * from the schedule.
 */
export async function replaceCoachWorkouts(
  userId: string,
  today: string,
  workouts: readonly CoachWorkoutRow[],
  replaceToday: boolean
): Promise<void> {
  await withClient({ targetUserId: userId }, async (db) => {
    // One statement, so a reader never sees the plan half replaced. The delete
    // and the insert see the same snapshot, so a kept row is updated in place.
    await db.query(
      `WITH incoming AS (
         SELECT * FROM jsonb_to_recordset($3::jsonb) AS r(
           workout_uuid text, workout_date date, name text, sport text,
           planned_minutes integer, is_hard boolean)
       ), gone AS (
         DELETE FROM garmin_coach_workouts w
          WHERE w.user_id = $1
            AND (w.workout_date > $2::date
                 OR ($4::boolean AND w.workout_date = $2::date))
            AND NOT EXISTS (
              SELECT 1 FROM incoming i
               WHERE i.workout_uuid = w.workout_uuid
                 AND i.workout_date = w.workout_date)
       )
       INSERT INTO garmin_coach_workouts
         (user_id, workout_uuid, workout_date, name, sport, planned_minutes,
          is_hard, synced_at)
       SELECT DISTINCT ON (workout_date, workout_uuid)
              $1::uuid, workout_uuid, workout_date, name, sport,
              planned_minutes, is_hard, now()
         FROM incoming
       ON CONFLICT (user_id, workout_date, workout_uuid) DO UPDATE SET
         name = EXCLUDED.name,
         sport = EXCLUDED.sport,
         planned_minutes = EXCLUDED.planned_minutes,
         is_hard = EXCLUDED.is_hard,
         synced_at = EXCLUDED.synced_at`,
      [userId, today, JSON.stringify(workouts), replaceToday]
    );
  });
}

/**
 * Garmin Coach workouts between two days. The coming ones are shown only while
 * a Garmin sign-in is linked, since nothing would update them otherwise.
 * Owner-only by RLS: someone else's calendar view gets none.
 */
export async function getCoachWorkouts(
  userId: string,
  authenticatedUserId: string,
  start: string,
  end: string,
  today: string
): Promise<CoachWorkoutRow[]> {
  return withClient(
    { targetUserId: userId, actorUserId: authenticatedUserId },
    async (db) => {
      const result = await db.query<CoachWorkoutRow>(
        `SELECT w.workout_uuid,
                to_char(w.workout_date, 'YYYY-MM-DD') AS workout_date,
                w.name, w.sport, w.planned_minutes, w.is_hard
           FROM garmin_coach_workouts w
          WHERE w.user_id = $1 AND w.workout_date BETWEEN $2 AND $3
            AND (w.workout_date < $4::date OR EXISTS (
              SELECT 1 FROM external_data_providers p
               WHERE p.user_id = w.user_id AND p.provider_type = 'garmin'
                 AND p.is_active))
          ORDER BY w.workout_date, w.workout_uuid`,
        [userId, start, end, today]
      );
      return result.rows;
    }
  );
}

/** Whether the plan was read within the last `hours`. */
export async function coachWorkoutsAreFresh(
  userId: string,
  hours: number
): Promise<boolean> {
  return withClient({ targetUserId: userId }, async (db) => {
    const result = await db.query(
      `SELECT 1 FROM garmin_coach_workouts
        WHERE user_id = $1 AND synced_at > now() - make_interval(hours => $2)
        LIMIT 1`,
      [userId, hours]
    );
    return result.rows.length > 0;
  });
}
