import type { PoolClient } from 'pg';
import { getClient } from '../db/poolManager.js';

interface PaceRow {
  pace: string | null;
}

const paceOf = (row: PaceRow | undefined): number | null =>
  row && row.pace !== null ? Number(row.pace) : null;

async function readSetting(
  client: PoolClient,
  userId: string
): Promise<number | null> {
  const result = await client.query<PaceRow>(
    'SELECT garmin_treadmill_pace_sec_per_km AS pace FROM user_preferences WHERE user_id = $1',
    [userId]
  );
  return paceOf(result.rows[0]);
}

/** The person's belt pace in seconds per km, or null when it is off. */
export async function getTreadmillPace(userId: string): Promise<number | null> {
  const client = await getClient(userId);
  try {
    return await readSetting(client, userId);
  } finally {
    client.release();
  }
}

export async function setTreadmillPace(
  userId: string,
  secPerKm: number | null
): Promise<void> {
  const client = await getClient(userId);
  try {
    await client.query(
      `INSERT INTO user_preferences (
         user_id, garmin_treadmill_pace_sec_per_km, created_at, updated_at
       ) VALUES ($1, $2, now(), now())
       ON CONFLICT (user_id) DO UPDATE SET
         garmin_treadmill_pace_sec_per_km = EXCLUDED.garmin_treadmill_pace_sec_per_km,
         updated_at = now()`,
      [userId, secPerKm]
    );
  } finally {
    client.release();
  }
}

/**
 * The pace to work a synced run out with: the one it was stored with, so a
 * changed setting never rewrites a run already in the diary, or the setting
 * for a run that is new.
 */
export async function _paceForRunWithClient(
  client: PoolClient,
  userId: string,
  source: string,
  sourceId: string
): Promise<number | null> {
  const stored = await client.query<PaceRow>(
    `SELECT treadmill_pace_sec_per_km AS pace FROM exercise_entries
      WHERE user_id = $1 AND source = $2 AND source_id = $3`,
    [userId, source, sourceId]
  );
  return stored.rows.length > 0
    ? paceOf(stored.rows[0])
    : readSetting(client, userId);
}

export async function _storeRunPaceWithClient(
  client: PoolClient,
  userId: string,
  entryId: string,
  secPerKm: number | null
): Promise<void> {
  await client.query(
    'UPDATE exercise_entries SET treadmill_pace_sec_per_km = $3 WHERE id = $1 AND user_id = $2',
    [entryId, userId, secPerKm]
  );
}
