/**
 * Garmin records against a migrated PostgreSQL: a sync updates what it stored,
 * and nobody but the owner reads it.
 *
 * Skipped when no database is reachable, like the other integration tests.
 */
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { endPool } from '../db/poolManager.js';
import {
  findGarminActivityId,
  getGarminEcg,
  listGarminRecords,
  listKnownEcgIds,
  saveGarminRecords,
  type GarminRecordToStore,
} from '../models/garminRecordRepository.js';
import {
  deleteSyncedDataBySource,
  getSyncedSourceSummary,
} from '../models/syncedDataRepository.js';

const userId = randomUUID();
const strangerId = randomUUID();

function client() {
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
  if (!process.env.SPARKY_FITNESS_DB_HOST) return false;
  const probe = client();
  try {
    try {
      await probe.connect();
    } catch {
      return false;
    }
    try {
      await probe.query('SELECT 1 FROM public.garmin_records LIMIT 0');
      return true;
    } catch (error) {
      if (process.env.CI === 'true') throw error;
      return false;
    }
  } finally {
    await probe.end().catch(() => {});
  }
}

const reachable = await isDbReachable();

const range = { start: '2026-05-01', end: '2026-05-07' };
const base = { time: null, date: '2026-05-02' };
const personalRecord = (type: number, value: number): GarminRecordToStore => ({
  ...base,
  kind: 'personal_record',
  key: String(type),
  date: '2020-01-01',
  data: { type_id: type, value },
});
const ecg: GarminRecordToStore = {
  ...base,
  kind: 'ecg',
  key: 'ecg-1',
  time: '2026-05-02T08:00:00Z',
  data: { classification: 'SINUS_NORMAL', symptoms: [] },
};
const trace = { sample_rate: 128, lead: null, samples_mv: [0.1, 0.2] };

describe.skipIf(!reachable)('Garmin records (PostgreSQL)', () => {
  let db: pg.Client;

  beforeAll(async () => {
    db = client();
    await db.connect();
    for (const id of [userId, strangerId]) {
      await db.query(
        'INSERT INTO public."user" (id, email, email_verified) VALUES ($1, $2, true)',
        [id, `garmin-records-${id}@example.test`]
      );
    }
  });

  afterAll(async () => {
    await db.query('DELETE FROM public."user" WHERE id = ANY($1)', [
      [userId, strangerId],
    ]);
    await db.end();
    await endPool();
  });

  it('updates a record in place and drops the ones Garmin no longer lists', async () => {
    await saveGarminRecords(userId, [
      personalRecord(3, 1300),
      personalRecord(4, 2800),
    ]);
    await saveGarminRecords(
      userId,
      [personalRecord(3, 1250)],
      ['personal_record']
    );
    const records = await listGarminRecords(userId, range);
    // Older than the range, but a record is current whatever its date.
    expect(records).toEqual([
      expect.objectContaining({
        kind: 'personal_record',
        key: '3',
        date: '2020-01-01',
        data: { type_id: 3, value: 1250 },
      }),
    ]);
  });

  it('keeps an ECG trace when a later sync comes without it', async () => {
    await saveGarminRecords(userId, [{ ...ecg, detail: trace }]);
    await saveGarminRecords(userId, [ecg]);
    expect(await listKnownEcgIds(userId, range.start, range.end)).toEqual([
      'ecg-1',
    ]);
    const stored = (await listGarminRecords(userId, range)).find(
      (record) => record.kind === 'ecg'
    );
    expect(stored).toMatchObject({
      has_detail: true,
      time: '2026-05-02T08:00:00.000Z',
    });
    expect((await getGarminEcg(userId, stored!.id))?.trace).toEqual(trace);
  });

  it('reads day-by-day kinds for the range only', async () => {
    const day = (date: string): GarminRecordToStore => ({
      ...base,
      kind: 'lifestyle',
      key: `${date}:Alcohol`,
      date,
      data: { name: 'Alcohol', done: true },
    });
    await saveGarminRecords(userId, [day('2026-05-07'), day('2026-05-08')]);
    const dates = (await listGarminRecords(userId, range))
      .filter((record) => record.kind === 'lifestyle')
      .map((record) => record.date);
    expect(dates).toEqual(['2026-05-07']);
  });

  it('shows nothing to anyone else', async () => {
    expect(await listGarminRecords(userId, range, strangerId)).toEqual([]);
    expect(await listGarminRecords(strangerId, range)).toEqual([]);
  });

  it('finds the Garmin activity of a synced workout only', async () => {
    const insert = async (source: string, sourceId: string) => {
      const { rows } = await db.query<{ id: string }>(
        `INSERT INTO exercise_entries
           (user_id, entry_date, duration_minutes, calories_burned, source, source_id)
         VALUES ($1, '2026-05-02', 30, 200, $2, $3) RETURNING id`,
        [userId, source, sourceId]
      );
      return rows[0]!.id;
    };
    const garmin = await insert('garmin', '987_2');
    const strava = await insert('strava', '654');
    expect(await findGarminActivityId(userId, garmin)).toBe('987');
    expect(await findGarminActivityId(userId, strava)).toBeNull();
    expect(await findGarminActivityId(strangerId, garmin)).toBeNull();
  });

  it('goes with the rest of the Garmin data', async () => {
    const [summary] = await getSyncedSourceSummary(userId);
    expect(summary?.byTable.garmin_records).toBeGreaterThan(0);
    await deleteSyncedDataBySource(userId, 'garmin');
    expect(await listGarminRecords(userId, range)).toEqual([]);
  });
});
