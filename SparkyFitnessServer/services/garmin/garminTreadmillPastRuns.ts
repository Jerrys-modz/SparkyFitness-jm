import type { PoolClient } from 'pg';
import {
  runningPartOfLaps,
  type PastTreadmillRun,
  type RunTreadmillPace,
  type TypedLap,
} from '@workspace/shared';
import { getClient } from '../../db/poolManager.js';
import { acquireExerciseEntrySyncLockWithClient } from '../../models/exerciseEntry.js';
import {
  _storeRunPaceWithClient,
  getTreadmillPace,
} from '../../models/garminTreadmillPaceRepository.js';
import {
  calibrateIndoorTelemetry,
  extractGarminGpsPoints,
  extractGarminLaps,
  type UnknownRecord,
} from './garminTelemetryExtractors.js';
import { storeLapsAndTrackWithClient } from './garminTelemetryStore.js';
import { applyBeltPace, TREADMILL_TYPES } from './garminTreadmillPace.js';

const GARMIN_SOURCE = 'garmin';

/** Smaller differences are rounding of the stored kilometres. */
const SAME_DISTANCE_METERS = 1;

/** Synced treadmill runs with what Garmin sent. */
const RUNS_FROM = `
  FROM exercise_entries ee
  JOIN exercise_entry_activity_details d
    ON d.exercise_entry_id = ee.id
   AND d.provider_name = 'garmin'
   AND d.detail_type = 'full_activity_data'
 WHERE ee.user_id = $1
   AND ee.source = 'garmin'
   AND ee.distance > 0
   AND d.detail_data -> 'activity' -> 'activityType' ->> 'typeKey' = ANY($2::text[])`;

/** Only runs that no pace was applied to yet. */
const NOT_FIXED = 'AND ee.treadmill_pace_sec_per_km IS NULL';

const paceOf = (laps: readonly TypedLap[]): number | null => {
  const running = runningPartOfLaps(laps);
  return running ? (running.seconds / running.distanceMeters) * 1000 : null;
};

interface StoredRun {
  day: string;
  distance: string;
  detail_data: UnknownRecord & { activity?: { distance?: unknown } };
  has_track: boolean;
  corrected: boolean;
  pace: string | null;
}

/** Reads one run and holds its row until the transaction ends. */
async function lockRunWithClient(
  client: PoolClient,
  userId: string,
  entryId: string
): Promise<StoredRun | undefined> {
  const result = await client.query<StoredRun>(
    `SELECT ee.entry_date::text AS day, ee.distance, d.detail_data,
            ee.treadmill_pace_sec_per_km AS pace,
            COALESCE('distance' = ANY(ee.manual_fields), false) AS corrected,
            EXISTS (SELECT 1 FROM exercise_entry_gps_points g
                     WHERE g.exercise_entry_id = ee.id) AS has_track
     ${RUNS_FROM}
       AND ee.id = $3
     FOR NO KEY UPDATE OF ee`,
    [userId, [...TREADMILL_TYPES], entryId]
  );
  return result.rows[0];
}

/**
 * The total to share out over the laps: the diary's, or what the watch
 * reported when an earlier pace changed it.
 */
function totalMetersOf(run: StoredRun): number {
  const watchKm = Number(run.detail_data.activity?.distance);
  return run.pace !== null && !run.corrected && watchKm > 0
    ? watchKm * 1000
    : Number(run.distance) * 1000;
}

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
       ${RUNS_FROM} ${NOT_FIXED}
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

/**
 * Works a run out from a belt pace, or from the watch's own laps for null.
 * False when the pace does not fit the run, which is then left as it was.
 */
async function applyPaceWithClient(
  client: PoolClient,
  userId: string,
  entryId: string,
  run: StoredRun,
  secPerKm: number | null
): Promise<boolean> {
  const laps = extractGarminLaps(run.detail_data);
  const points = extractGarminGpsPoints(run.detail_data);
  // New laps beside the old track would give the run two different paces.
  if (run.has_track && points.length === 0) return false;
  const total = totalMetersOf(run);
  const fixed =
    secPerKm === null
      ? { ...calibrateIndoorTelemetry(laps, points, total), totalMeters: total }
      : applyBeltPace(laps, points, total, secPerKm);
  if (!fixed) return false;

  const before = Number(run.distance) * 1000;
  if (Math.abs(fixed.totalMeters - before) > SAME_DISTANCE_METERS) {
    await client.query(
      `UPDATE exercise_entries SET
         distance = $3::numeric,
         avg_speed_mps = avg_speed_mps * $4::numeric,
         max_speed_mps = max_speed_mps * $4::numeric,
         updated_at = now()
       WHERE id = $1 AND user_id = $2`,
      [entryId, userId, fixed.totalMeters / 1000, fixed.totalMeters / before]
    );
  }
  await storeLapsAndTrackWithClient(
    client,
    userId,
    entryId,
    run.day,
    fixed.laps,
    fixed.points
  );
  await _storeRunPaceWithClient(client, userId, entryId, secPerKm);
  return true;
}

/** Runs `work` in a transaction that no Garmin sync can interleave with. */
async function withRunsLocked<T>(
  userId: string,
  work: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client: PoolClient = await getClient(userId);
  try {
    await client.query('BEGIN');
    // A Garmin sync rewrites the same laps and tracks.
    await acquireExerciseEntrySyncLockWithClient(client, userId, GARMIN_SOURCE);
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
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
  return withRunsLocked(userId, async (client) => {
    let fixed = 0;
    for (const entryId of new Set(entryIds)) {
      const run = await lockRunWithClient(client, userId, entryId);
      if (
        run?.pace === null &&
        (await applyPaceWithClient(client, userId, entryId, run, secPerKm))
      ) {
        fixed++;
      }
    }
    return fixed;
  });
}

/** The belt pace one run was worked out with, and whether it can have one. */
export async function getRunTreadmillPace(
  userId: string,
  entryId: string
): Promise<RunTreadmillPace> {
  const client: PoolClient = await getClient(userId);
  try {
    const result = await client.query<{ pace: string | null; splits: unknown }>(
      `SELECT ee.treadmill_pace_sec_per_km AS pace,
              d.detail_data -> 'splits' AS splits
       ${RUNS_FROM} AND ee.id = $3`,
      [userId, [...TREADMILL_TYPES], entryId]
    );
    const row = result.rows[0];
    const laps = row ? extractGarminLaps({ splits: row.splits }) : [];
    return {
      available:
        laps.some((lap) => lap.lap_type === 'active') &&
        laps.every((lap) => lap.lap_type),
      secPerKm: row && row.pace !== null ? Number(row.pace) : null,
    };
  } finally {
    client.release();
  }
}

/**
 * Sets the belt pace of one run, for a day the belt was not at the usual
 * pace; null goes back to the watch's own laps. Later syncs keep it.
 */
export async function setRunTreadmillPace(
  userId: string,
  entryId: string,
  secPerKm: number | null
): Promise<'saved' | 'not_found' | 'does_not_fit'> {
  return withRunsLocked(userId, async (client) => {
    const run = await lockRunWithClient(client, userId, entryId);
    if (!run) return 'not_found';
    return (await applyPaceWithClient(client, userId, entryId, run, secPerKm))
      ? 'saved'
      : 'does_not_fit';
  });
}
