import type { PoolClient } from 'pg';
import * as workoutTelemetryRepo from '../../models/workoutTelemetryRepository.js';
import type {
  ExtractedGpsPoint,
  ExtractedLap,
} from './garminTelemetryExtractors.js';

/** Replaces an entry's laps, and its track when Garmin sent one. */
export async function storeLapsAndTrackWithClient(
  client: PoolClient,
  userId: string,
  entryId: string,
  entryDate: string,
  laps: readonly ExtractedLap[],
  points: readonly ExtractedGpsPoint[]
): Promise<void> {
  const owner = {
    user_id: userId,
    exercise_entry_id: entryId,
    entry_date: entryDate,
  };
  if (laps.length > 0) {
    // The entry is kept across syncs, so last sync's laps go first: the lap
    // upsert alone would leave extra laps when Garmin reports fewer.
    await workoutTelemetryRepo._deleteExerciseEntryLapsWithClient(
      client,
      userId,
      [entryId]
    );
    await workoutTelemetryRepo._bulkInsertExerciseEntryLapsWithClient(
      client,
      userId,
      laps.map(({ startMs: _startMs, endMs: _endMs, ...lap }) => ({
        ...owner,
        ...lap,
      }))
    );
  }
  if (points.length > 0) {
    await workoutTelemetryRepo._bulkInsertExerciseEntryGpsPointsWithClient(
      client,
      userId,
      points.map(({ timestampMs: _timestampMs, ...point }) => ({
        ...owner,
        ...point,
      }))
    );
  }
}
