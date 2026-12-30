import {
  GARMIN_DAILY_RECORD_KINDS,
  ecgTraceSchema,
  garminRecordSchema,
  type EcgTrace,
  type GarminEcgResponse,
  type GarminRecord,
  type GarminRecordInput,
  type GarminRecordKind,
  type GarminRecordsQuery,
} from '@workspace/shared';
import { getClient } from '../db/poolManager.js';
import { withTransaction } from '../db/clientScope.js';

export type GarminRecordToStore = GarminRecordInput & { detail?: EcgTrace };

interface RecordRow {
  id: string;
  kind: string;
  key: string;
  date: string | null;
  time: Date | null;
  data: unknown;
  has_detail: boolean;
}

const RECORD_COLUMNS = `id, kind, record_key AS key,
  to_char(entry_date, 'YYYY-MM-DD') AS date, recorded_at AS time, data,
  detail IS NOT NULL AS has_detail`;

/** A row this version cannot read (an older shape) is left out, not an error. */
function toRecord(row: RecordRow): GarminRecord | null {
  const parsed = garminRecordSchema.safeParse({
    ...row,
    time: row.time ? new Date(row.time).toISOString() : null,
  });
  return parsed.success ? parsed.data : null;
}

async function query<T extends object>(
  userId: string,
  authenticatedUserId: string | undefined,
  sql: string,
  values: unknown[]
): Promise<T[]> {
  const client = await getClient(userId, authenticatedUserId);
  try {
    return (await client.query(sql, values)).rows as T[];
  } finally {
    client.release();
  }
}

/** Stores a sync's records; a kind in `complete` loses rows Garmin dropped. */
export async function saveGarminRecords(
  userId: string,
  records: readonly GarminRecordToStore[],
  complete: readonly GarminRecordKind[] = []
): Promise<number> {
  // One statement may not touch a row twice, so the last of a repeat wins.
  const unique = [
    ...new Map(records.map((r) => [`${r.kind}\n${r.key}`, r])).values(),
  ];
  if (unique.length === 0) return 0;
  return withTransaction({ targetUserId: userId }, async (client) => {
    await client.query(
      `INSERT INTO garmin_records
         (user_id, kind, record_key, entry_date, recorded_at, data, detail)
       SELECT $1, r.kind, r.key, r.date, r.time, r.data, r.detail
         FROM jsonb_to_recordset($2::jsonb) AS r(
           kind text, key text, date date, time timestamptz, data jsonb,
           detail jsonb)
       ON CONFLICT (user_id, kind, record_key) DO UPDATE SET
         entry_date = EXCLUDED.entry_date,
         recorded_at = EXCLUDED.recorded_at,
         data = EXCLUDED.data,
         -- A trace is downloaded once; later syncs come without it.
         detail = COALESCE(EXCLUDED.detail, garmin_records.detail),
         updated_at = NOW()`,
      [userId, JSON.stringify(unique)]
    );
    for (const kind of complete) {
      const keys = unique.filter((r) => r.kind === kind).map((r) => r.key);
      if (keys.length === 0) continue;
      await client.query(
        `DELETE FROM garmin_records
          WHERE user_id = $1 AND kind = $2 AND record_key <> ALL($3::text[])`,
        [userId, kind, keys]
      );
    }
    return unique.length;
  });
}

/** ECGs in a date range whose trace is already stored. */
export async function listKnownEcgIds(
  userId: string,
  start: string,
  end: string
): Promise<string[]> {
  // A day of slack: Garmin's day and ours can differ around midnight.
  const rows = await query<{ record_key: string }>(
    userId,
    undefined,
    `SELECT record_key FROM garmin_records
      WHERE user_id = $1 AND kind = 'ecg' AND detail IS NOT NULL
        AND entry_date BETWEEN $2::date - 1 AND $3::date + 1
      LIMIT 1000`,
    [userId, start, end]
  );
  return rows.map((row) => row.record_key);
}

/** Day-by-day kinds within the range; everything else whatever its date. */
export async function listGarminRecords(
  userId: string,
  range: GarminRecordsQuery,
  authenticatedUserId?: string
): Promise<GarminRecord[]> {
  const rows = await query<RecordRow>(
    userId,
    authenticatedUserId,
    `SELECT ${RECORD_COLUMNS} FROM garmin_records
      WHERE user_id = $1
        AND (kind <> ALL($2::text[]) OR entry_date BETWEEN $3 AND $4)
      ORDER BY kind, entry_date DESC NULLS LAST, record_key`,
    [userId, [...GARMIN_DAILY_RECORD_KINDS], range.start, range.end]
  );
  return rows
    .map(toRecord)
    .filter((record): record is GarminRecord => record !== null);
}

export async function countGarminRecords(
  userId: string,
  authenticatedUserId?: string
): Promise<number> {
  const [row] = await query<{ total: number }>(
    userId,
    authenticatedUserId,
    'SELECT COUNT(*)::int AS total FROM garmin_records WHERE user_id = $1',
    [userId]
  );
  return row?.total ?? 0;
}

/** One ECG with its trace, or null when it is not there or has none. */
export async function getGarminEcg(
  userId: string,
  id: string,
  authenticatedUserId?: string
): Promise<GarminEcgResponse | null> {
  const [row] = await query<RecordRow & { detail: unknown }>(
    userId,
    authenticatedUserId,
    `SELECT ${RECORD_COLUMNS}, detail FROM garmin_records
      WHERE user_id = $1 AND id = $2 AND kind = 'ecg'`,
    [userId, id]
  );
  if (!row) return null;
  const { detail, ...rest } = row;
  const record = toRecord(rest);
  const trace = ecgTraceSchema.safeParse(detail);
  return record && trace.success ? { record, trace: trace.data } : null;
}

/**
 * Garmin's activity id of a synced workout: an entry, or a session of several
 * exercises. An exercise of a session carries `<activityId>_<n>`.
 */
export async function findGarminActivityId(
  userId: string,
  workoutId: string,
  authenticatedUserId?: string
): Promise<string | null> {
  const rows = await query<{ source_id: string | null }>(
    userId,
    authenticatedUserId,
    `SELECT source_id FROM exercise_entries
      WHERE id = $2 AND user_id = $1 AND LOWER(source) = 'garmin'
     UNION ALL
     SELECT source_id FROM exercise_preset_entries
      WHERE id = $2 AND user_id = $1 AND LOWER(source) = 'garmin'`,
    [userId, workoutId]
  );
  for (const { source_id } of rows) {
    const id = source_id?.split('_')[0];
    if (id && /^\d+$/.test(id)) return id;
  }
  return null;
}
