import type { PoolClient } from 'pg';
import {
  runningPartOfLaps,
  type PastTreadmillRun,
  type TypedLap,
} from '@workspace/shared';
import { getClient } from '../../db/poolManager.js';
import { acquireExerciseEntrySyncLockWithClient } from '../../models/exerciseEntry.js';
import {
  _storeRunPaceWithClient,
  getTreadmillPace,
} from '../../models/garminTreadmillPaceRepository.js';
import {
  extractGarminGpsPoints,
  extractGarminLaps,
  type UnknownRecord,
} from './garminTelemetryExtractors.js';
import { storeLapsAndTrackWithClient } from './garminTelemetryStore.js';
import { applyBeltPace, TREADMILL_TYPES } from './garminTreadmillPace.js';

const GARMIN_SOURCE = 'garmin';

/** Smaller differences are rounding of the stored kilometres. */
const SAME_DISTANCE_METERS = 1;

/** Treadmill runs that no pace was applied to yet, with what Garmin sent. */
const PAST_RUNS_FROM = `
  FROM exercise_entries ee
  JOIN exercise_entry_activity_details d
    ON d.exercise_entry_id = ee.id
   AND d.provider_name = 'garmin'
   AND d.detail_type = 'full_activity_data'
 WHERE ee.user_id = $1
   AND ee.source = 'garmin'
   AND ee.treadmill_pace_sec_per_km IS NULL
   AND ee.distance > 0
   AND d.detail_data -> 'activity' -> 'activityType' ->> 'typeKey' = ANY($2::text[])`;

const paceOf = (laps: readonly TypedLap[]): number | null => {
  const running = runningPartOfLaps(laps);
  return running ? (running.seconds / running.distanceMeters) * 1000 : null;
};

/**
 * The treadmill runs already in the diary that the belt pace would change,
 * newest first. The distance in the diary is taken as the run's total, so one
 * the person corrected is kept like one calibrated on the watch.
 */
export async function listPastTreadmillRuns(
  userId: string
): Promise<PastTreadmillRun[]> {
  const secPerKm = await getTreadmillPace(userId);
  if (secPerKm === null) return [];
  const client: PoolClient = await getClient(userId);
  try {
    const result = await client.query<{
      id: string;
      day: string;
      name: string | null;
      distance: string;
      splits: unknown;
      laps: TypedLap[] | null;
    }>(
      `SELECT ee.id, ee.entry_date::text AS day, ee.exercise_name AS name,
              ee.distance, d.detail_data -> 'splits' AS splits,
              (SELECT jsonb_agg(jsonb_build_object(
                        'lap_type', l.lap_type,
                        'distance_meters', l.distance_meters,
                        'duration_seconds', l.duration_seconds))
                 FROM exercise_entry_laps l
                WHERE l.exercise_entry_id = ee.id) AS laps
       ${PAST_RUNS_FROM}
       ORDER BY ee.entry_date DESC, ee.entry_time DESC NULLS LAST`,
      [userId, [...TREADMILL_TYPES]]
    );
    return result.rows.flatMap((row) => {
      const km = Number(row.distance);
      const fixed = applyBeltPace(
        extractGarminLaps({ splits: row.splits }),
        [],
        km * 1000,
        secPerKm
      );
      const paceAfter = fixed && paceOf(fixed.laps);
      if (!fixed || !paceAfter) return [];
      return [
        {
          entryId: row.id,
          day: row.day,
          name: row.name ?? '',
          paceBefore: paceOf(row.laps ?? []),
          paceAfter,
          distanceKmBefore: km,
          distanceKmAfter: fixed.totalMeters / 1000,
        },
      ];
    });
  } finally {
    client.release();
  }
}

async function fixRunWithClient(
  client: PoolClient,
  userId: string,
  entryId: string,
  secPerKm: number
): Promise<boolean> {
  const result = await client.query<{
    day: string;
    distance: string;
    detail_data: UnknownRecord;
    has_track: boolean;
  }>(
    `SELECT ee.entry_date::text AS day, ee.distance, d.detail_data,
            EXISTS (SELECT 1 FROM exercise_entry_gps_points g
                     WHERE g.exercise_entry_id = ee.id) AS has_track
     ${PAST_RUNS_FROM}
       AND ee.id = $3
     FOR NO KEY UPDATE OF ee`,
    [userId, [...TREADMILL_TYPES], entryId]
  );
  const row = result.rows[0];
  if (!row) return false;
  const points = extractGarminGpsPoints(row.detail_data);
  // New laps beside the old track would give the run two different paces.
  if (row.has_track && points.length === 0) return false;
  const meters = Number(row.distance) * 1000;
  const fixed = applyBeltPace(
    extractGarminLaps(row.detail_data),
    points,
    meters,
    secPerKm
  );
  if (!fixed) return false;

  if (Math.abs(fixed.totalMeters - meters) > SAME_DISTANCE_METERS) {
    await client.query(
      `UPDATE exercise_entries SET
         distance = $3::numeric,
         avg_speed_mps = avg_speed_mps * $4::numeric,
         max_speed_mps = max_speed_mps * $4::numeric,
         updated_at = now()
       WHERE id = $1 AND user_id = $2`,
      [entryId, userId, fixed.totalMeters / 1000, fixed.totalMeters / meters]
    );
  }
  await storeLapsAndTrackWithClient(
    client,
    userId,
    entryId,
    row.day,
    fixed.laps,
    fixed.points
  );
  await _storeRunPaceWithClient(client, userId, entryId, secPerKm);
  return true;
}

/**
 * Works the confirmed runs out from the belt pace, all or none. Null when the
 * setting is no longer the pace the person was shown. A run that was fixed,
 * deleted or changed since then is left out of the count.
 */
export async function fixPastTreadmillRuns(
  userId: string,
  entryIds: readonly string[],
  shownSecPerKm: number
): Promise<number | null> {
  const secPerKm = await getTreadmillPace(userId);
  if (secPerKm === null || Math.abs(secPerKm - shownSecPerKm) > 0.001) {
    return null;
  }
  const client: PoolClient = await getClient(userId);
  try {
    await client.query('BEGIN');
    // A Garmin sync rewrites the same laps and tracks.
    await acquireExerciseEntrySyncLockWithClient(client, userId, GARMIN_SOURCE);
    let fixed = 0;
    for (const entryId of new Set(entryIds)) {
      if (await fixRunWithClient(client, userId, entryId, secPerKm)) fixed++;
    }
    await client.query('COMMIT');
    return fixed;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
