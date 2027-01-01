import { ONE_REP_MAX_MAX_REPS } from '@workspace/shared';
import { withClient } from '../db/clientScope.js';
import { supersededSetsSql } from '../utils/exerciseLoadSql.js';

export interface BestSet {
  name: string;
  weight_kg: number;
  reps: number;
}

/**
 * The set with the best estimated one-rep max per weighted exercise since a
 * day. A bodyweight exercise is left out: its load holds the body weight, which
 * is not what Garmin means by the weight lifted.
 */
export async function getBestSets(
  userId: string,
  since: string
): Promise<BestSet[]> {
  return withClient({ targetUserId: userId }, async (db) => {
    const result = await db.query<BestSet>(
      `SELECT DISTINCT ON (e.exercise_name)
              e.exercise_name AS name,
              s.weight::float8 AS weight_kg,
              s.reps::int AS reps
         FROM exercise_entry_sets s
         JOIN exercise_entries e ON s.exercise_entry_id = e.id
         LEFT JOIN exercise_preset_entries epe
           ON epe.id = e.exercise_preset_entry_id
        WHERE e.user_id = $1 AND e.entry_date >= $2
          AND e.exercise_name IS NOT NULL
          AND e.modality IS DISTINCT FROM 'bodyweight_reps'
          AND s.weight > 0
          AND s.reps BETWEEN 1 AND ${ONE_REP_MAX_MAX_REPS}
          AND NOT ${supersededSetsSql('e')}
          AND COALESCE(epe.workout_format, 'standard') = 'standard'
        ORDER BY e.exercise_name, s.weight * (1 + s.reps / 30.0) DESC,
                 e.entry_date DESC`,
      [userId, since]
    );
    return result.rows;
  });
}
