import { withClient } from '../db/clientScope.js';

/** A Garmin activity stored for the first time by a sync. */
export interface NewGarminActivity {
  entryId: string;
  name: string;
  day: string;
  /** Local start as Garmin sent it, to take the runs in the order they were run. */
  startedAt: string;
  minutes: number;
}

export interface WaitingGarminRun extends NewGarminActivity {
  /** The diary entry's rating now, 1 to 10, or null. */
  effort: number | null;
}

/** Keeps runs until they have been checked against the run program. */
export async function addWaitingRuns(
  userId: string,
  runs: readonly NewGarminActivity[]
): Promise<void> {
  if (runs.length === 0) return;
  await withClient({ targetUserId: userId }, (client) =>
    client.query(
      `INSERT INTO garmin_waiting_program_runs
         (exercise_entry_id, user_id, activity_name, run_day, started_at, minutes)
       SELECT r."entryId", $1, r.name, r.day, r."startedAt", r.minutes
       FROM jsonb_to_recordset($2::jsonb)
         AS r("entryId" uuid, name text, day date, "startedAt" text, minutes float8)
       ON CONFLICT (exercise_entry_id) DO NOTHING`,
      [userId, JSON.stringify(runs)]
    )
  );
}

/** The runs still to check, in the order they were run. */
export async function listWaitingRuns(
  userId: string
): Promise<WaitingGarminRun[]> {
  const { rows } = await withClient({ targetUserId: userId }, (client) =>
    client.query<{
      entry_id: string;
      activity_name: string;
      day: string;
      started_at: string;
      minutes: number;
      workout_effort: string | number | null;
    }>(
      `SELECT w.exercise_entry_id::text AS entry_id, w.activity_name,
              to_char(w.run_day, 'YYYY-MM-DD') AS day, w.started_at, w.minutes,
              e.workout_effort
       FROM garmin_waiting_program_runs w
       JOIN exercise_entries e ON e.id = w.exercise_entry_id
       WHERE w.user_id = $1
       ORDER BY w.started_at, w.exercise_entry_id`,
      [userId]
    )
  );
  return rows.map((row) => ({
    entryId: row.entry_id,
    name: row.activity_name,
    day: row.day,
    startedAt: row.started_at,
    minutes: Number(row.minutes),
    effort: row.workout_effort === null ? null : Number(row.workout_effort),
  }));
}

/** Forgets runs that have been checked, whether they counted or not. */
export async function removeWaitingRuns(
  userId: string,
  entryIds: readonly string[]
): Promise<void> {
  if (entryIds.length === 0) return;
  await withClient({ targetUserId: userId }, (client) =>
    client.query(
      `DELETE FROM garmin_waiting_program_runs
       WHERE user_id = $1 AND exercise_entry_id = ANY($2::uuid[])`,
      [userId, entryIds]
    )
  );
}
