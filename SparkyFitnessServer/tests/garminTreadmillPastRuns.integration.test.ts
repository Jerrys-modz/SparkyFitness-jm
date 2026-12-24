/**
 * Fixing treadmill runs already in the diary from the belt pace: the preview
 * changes nothing, a fix rewrites distance, laps and track together, and a
 * fixed run is not offered again.
 *
 * Skipped unless a test database is reachable.
 */

import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { endPool } from '../db/poolManager.js';
import { setTreadmillPace } from '../models/garminTreadmillPaceRepository.js';
import {
  fixPastTreadmillRuns,
  getRunTreadmillPace,
  listPastTreadmillRuns,
  setRunTreadmillPace,
} from '../services/garmin/garminTreadmillPastRuns.js';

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
  if (process.env.SKIP_RLS_MATRIX === '1') return false;
  if (!process.env.SPARKY_FITNESS_DB_HOST) return false;
  if (!/(^|[_-])test([_-]|$)/i.test(process.env.SPARKY_FITNESS_DB_NAME ?? ''))
    return false;
  const probe = ownerClient();
  try {
    await probe.connect();
    await probe.query('SELECT 1');
    return true;
  } catch {
    return false;
  } finally {
    await probe.end().catch(() => {});
  }
}

const RUN = await isDbReachable();

const START = Date.parse('2026-01-05T10:00:00Z');

/** Five minutes' walk, then 20 minutes run, as the watch guessed them. */
const garminData = (typeKey: string, km: number) => ({
  activity: { activityType: { typeKey }, distance: km },
  splits: {
    lapDTOs: [
      {
        lapIndex: 1,
        startTimeGMT: '2026-01-05T10:00:00Z',
        duration: 300,
        distance: 300,
        intensityType: 'WARMUP',
      },
      {
        lapIndex: 2,
        startTimeGMT: '2026-01-05T10:05:00Z',
        duration: 1200,
        distance: 4000,
        intensityType: 'ACTIVE',
      },
    ],
  },
  details: {
    metricDescriptors: [
      { key: 'directTimestamp', metricsIndex: 0 },
      { key: 'sumDistance', metricsIndex: 1 },
      { key: 'directHeartRate', metricsIndex: 2 },
    ],
    activityDetailMetrics: [
      { metrics: [START, 0, 100] },
      { metrics: [START + 299_000, 300, 110] },
      { metrics: [START + 1_499_000, 4300, 150] },
    ],
  },
});

describe.runIf(RUN)('past treadmill runs', () => {
  const db = ownerClient();
  const userId = randomUUID();
  const otherUserId = randomUUID();
  const ids = {
    plain: randomUUID(),
    calibrated: randomUUID(),
    outdoor: randomUUID(),
    others: randomUUID(),
  };

  const addRun = async (
    id: string,
    owner: string,
    day: string,
    km: number,
    typeKey = 'treadmill_running'
  ) => {
    await db.query(
      `INSERT INTO exercise_entries
         (id, user_id, duration_minutes, calories_burned, entry_date,
          exercise_name, source, source_id, distance, avg_speed_mps)
       VALUES ($1::uuid, $2, 25, 200, $3, 'Run', 'garmin', $1::uuid::text, $4, 2)`,
      [id, owner, day, km]
    );
    await db.query(
      `INSERT INTO exercise_entry_activity_details
         (exercise_entry_id, provider_name, detail_type, detail_data)
       VALUES ($1, 'garmin', 'full_activity_data', $2)`,
      [id, JSON.stringify(garminData(typeKey, km))]
    );
  };
  const stored = async (id: string) => {
    const entry = await db.query(
      'SELECT distance::float8 AS km, avg_speed_mps::float8 AS speed FROM exercise_entries WHERE id = $1',
      [id]
    );
    const laps = await db.query(
      'SELECT round(distance_meters)::int AS m FROM exercise_entry_laps WHERE exercise_entry_id = $1 ORDER BY lap_index',
      [id]
    );
    const track = await db.query(
      'SELECT points FROM exercise_entry_gps_points WHERE exercise_entry_id = $1',
      [id]
    );
    return {
      ...entry.rows[0],
      laps: laps.rows.map((row) => row.m),
      trackMeters: track.rows[0]?.points.at(-1).dist,
    };
  };

  beforeAll(async () => {
    await db.connect();
    for (const id of [userId, otherUserId]) {
      await db.query(
        'INSERT INTO "user" (id, name, email) VALUES ($1, $2, $3)',
        [id, 'Runner', `${id}@example.com`]
      );
    }
    await addRun(ids.plain, userId, '2026-01-05', 4.3);
    await addRun(ids.calibrated, userId, '2026-01-04', 3.8);
    await addRun(ids.outdoor, userId, '2026-01-03', 4.3, 'running');
    await addRun(ids.others, otherUserId, '2026-01-05', 4.3);
  });

  afterAll(async () => {
    await db.query('DELETE FROM "user" WHERE id = ANY($1)', [
      [userId, otherUserId],
    ]);
    await db.end();
    await endPool();
  });

  it('lists nothing while the pace is off', async () => {
    expect(await listPastTreadmillRuns(userId)).toEqual([]);
  });

  it('previews without changing, then fixes the confirmed runs once', async () => {
    await setTreadmillPace(userId, 360);
    const runs = await listPastTreadmillRuns(userId);
    expect(runs.map((run) => run.entryId)).toEqual([ids.plain, ids.calibrated]);
    expect(runs[0]?.paceAfter).toBeCloseTo(360);
    expect(runs[0]?.distanceKmAfter).toBeCloseTo(3.633, 2);
    expect(runs[1]?.distanceKmAfter).toBeCloseTo(3.8);
    expect(await stored(ids.plain)).toMatchObject({ km: 4.3, laps: [] });

    // Asked for by someone who saw another pace, or for another person's run.
    expect(await fixPastTreadmillRuns(userId, [ids.plain], 300)).toBeNull();
    expect(await fixPastTreadmillRuns(userId, [ids.others], 360)).toBe(0);
    expect((await stored(ids.others)).km).toBe(4.3);

    expect(await fixPastTreadmillRuns(userId, [ids.plain], 360)).toBe(1);
    const plain = await stored(ids.plain);
    expect(plain.km).toBeCloseTo(3.633, 2);
    expect(plain.speed).toBeCloseTo((2 * 3.633) / 4.3, 1);
    expect(plain.laps).toEqual([300, 3333]);
    expect(plain.trackMeters).toBeCloseTo(3633, 0);

    expect(await fixPastTreadmillRuns(userId, [ids.calibrated], 360)).toBe(1);
    const calibrated = await stored(ids.calibrated);
    expect(calibrated).toMatchObject({ km: 3.8, speed: 2, laps: [467, 3333] });
    expect(calibrated.trackMeters).toBeCloseTo(3800, 0);

    expect(await listPastTreadmillRuns(userId)).toEqual([]);
    expect(await fixPastTreadmillRuns(userId, [ids.plain], 360)).toBe(0);
  });

  it('gives one run its own pace, and the watch laps back for none', async () => {
    expect(await getRunTreadmillPace(userId, ids.plain)).toEqual({
      available: true,
      secPerKm: 360,
    });
    // From the watch's total again, not from the one an earlier pace gave.
    expect(await setRunTreadmillPace(userId, ids.plain, 480)).toBe('saved');
    const slower = await stored(ids.plain);
    expect(slower.km).toBeCloseTo(2.8);
    expect(slower.laps).toEqual([300, 2500]);
    expect(slower.trackMeters).toBeCloseTo(2800, 0);

    // The running and the walking still add up to its 3.8 km.
    expect(await setRunTreadmillPace(userId, ids.calibrated, 380)).toBe(
      'saved'
    );
    expect(await stored(ids.calibrated)).toMatchObject({
      km: 3.8,
      laps: [642, 3158],
    });
    // More running than the whole run was long.
    expect(await setRunTreadmillPace(userId, ids.calibrated, 200)).toBe(
      'does_not_fit'
    );
    expect((await getRunTreadmillPace(userId, ids.calibrated)).secPerKm).toBe(
      380
    );

    expect(await setRunTreadmillPace(userId, ids.plain, null)).toBe('saved');
    const back = await stored(ids.plain);
    expect(back.km).toBeCloseTo(4.3);
    expect(back.speed).toBeCloseTo(2);
    expect(back.laps).toEqual([300, 4000]);
  });

  it("refuses an outdoor run and another person's run", async () => {
    for (const id of [ids.outdoor, ids.others]) {
      expect(await setRunTreadmillPace(userId, id, 360)).toBe('not_found');
      expect((await getRunTreadmillPace(userId, id)).available).toBe(false);
    }
  });
});
