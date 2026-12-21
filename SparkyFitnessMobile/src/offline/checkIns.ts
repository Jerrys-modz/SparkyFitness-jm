import {
  fetchLatestCheckInMeasurementsOnOrBefore,
  fetchMeasurements,
  upsertCheckIn,
  type UpsertCheckInParams,
} from '../services/api/measurementsApi';
import { normalizeDate } from '../utils/dateUtils';
import type { CheckInMeasurement } from '../types/measurements';
import { accountGeneration } from './accountGeneration';
import { getCacheRow, putCacheRows } from './cacheStore';
import { CACHE_COLLECTIONS } from './collections';
import type { OfflineDb, OutboxRow } from './types';
import {
  currentOwner,
  dayRead,
  queueChange,
  savedDaysUpTo,
  sendOrQueue,
  waitingRows,
  withWaitingChanges,
} from './waitingWork';
import { withOfflineFallback } from './withOfflineFallback';
import { writeCacheDocument } from './writeThrough';

/** A day's measurements, waiting for the server. One row per day. */
export const CHECK_IN_SAVE = 'check_in.save';
export const CHECK_IN_SAVE_VERSION = 1;

/** The changed measurements of a day; null clears one, absent keeps it. */
export type CheckInSavePayload = UpsertCheckInParams;

type MeasurementValues = Omit<CheckInMeasurement, 'entry_date'>;

function toRowValues(params: UpsertCheckInParams): Partial<MeasurementValues> {
  const values: Partial<MeasurementValues> = {
    weight: params.weight,
    neck: params.neck,
    waist: params.waist,
    hips: params.hips,
    steps: params.steps,
    height: params.height,
    body_fat_percentage: params.bodyFatPercentage,
    muscle_mass_kg: params.muscleMassKg,
    bone_mass_kg: params.boneMassKg,
    body_water_percentage: params.bodyWaterPercentage,
    bmr: params.bmr,
  };
  return Object.fromEntries(
    Object.entries(values).filter(([, value]) => value !== undefined)
  );
}

function applyRows(
  day: CheckInMeasurement,
  date: string,
  rows: readonly OutboxRow[]
): CheckInMeasurement {
  return rows
    .filter((row) => row.entityId === date)
    .reduce<CheckInMeasurement>(
      (value, row) => ({
        ...value,
        entry_date: date,
        ...toRowValues(row.payload as CheckInSavePayload),
      }),
      day
    );
}

/** What was measured on a day, with what is still waiting to upload. */
export function readCheckInDay(date: string): Promise<CheckInMeasurement> {
  return withWaitingChanges(
    [CHECK_IN_SAVE],
    () =>
      dayRead<CheckInMeasurement>({
        collection: CACHE_COLLECTIONS.checkInDay,
        date,
        empty: {} as CheckInMeasurement,
        fetch: () => fetchMeasurements(date),
      }),
    (day, rows) => applyRows(day, date, rows)
  );
}

/** Adds the values a later day has; an empty one never hides an older value. */
function carryForward(
  into: CheckInMeasurement | null,
  day: Partial<CheckInMeasurement>,
  date: string
): CheckInMeasurement {
  const set = Object.fromEntries(
    Object.entries(day).filter(([, value]) => value != null)
  );
  return { ...into, ...set, entry_date: date };
}

/** The newest values up to a day, from everything kept on the phone. */
async function savedLatest(
  db: OfflineDb,
  serverConfigId: string,
  date: string,
  waiting: readonly OutboxRow[]
): Promise<CheckInMeasurement | null> {
  const answers = await savedDaysUpTo(
    db,
    serverConfigId,
    CACHE_COLLECTIONS.checkInLatest,
    date
  );
  const base = answers.at(-1);
  const days = new Map<string, Partial<CheckInMeasurement>>();
  for (const doc of await savedDaysUpTo(
    db,
    serverConfigId,
    CACHE_COLLECTIONS.checkInDay,
    date
  )) {
    if (!base || doc.key >= base.key) {
      days.set(doc.key, doc.payload as CheckInMeasurement);
    }
  }
  for (const row of waiting) {
    if (row.entityId > date) continue;
    days.set(row.entityId, {
      ...days.get(row.entityId),
      ...toRowValues(row.payload as CheckInSavePayload),
    });
  }
  const latest = [...days.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .reduce<CheckInMeasurement | null>(
      (value, [day, values]) => carryForward(value, values, day),
      (base?.payload as CheckInMeasurement | null | undefined) ?? null
    );
  if (!latest) return null;
  // Steps and BMR belong to their own day only, as on the server.
  const own = days.get(date);
  const isOwnAnswer = base?.key === date && !own;
  return isOwnAnswer
    ? latest
    : { ...latest, steps: own?.steps ?? null, bmr: own?.bmr ?? null };
}

/** The newest measurements on or before a day (the editor's suggestions). */
export function readLatestCheckIn(
  date: string
): Promise<CheckInMeasurement | null> {
  return withOfflineFallback<CheckInMeasurement | null>({
    fetch: () => fetchLatestCheckInMeasurementsOnOrBefore(date),
    store: (db, serverConfigId, value) =>
      putCacheRows(db, serverConfigId, CACHE_COLLECTIONS.checkInLatest, [
        { key: date, payload: value },
      ]),
    read: async (db, serverConfigId) => {
      const owner = await currentOwner();
      return savedLatest(
        db,
        serverConfigId,
        date,
        owner ? await waitingRows(owner, [CHECK_IN_SAVE]) : []
      );
    },
  });
}

/** Saves a day's measurements, on the phone while there is no connection. */
export function saveCheckIn(
  params: UpsertCheckInParams
): Promise<CheckInMeasurement> {
  const startedUnder = accountGeneration();
  const date = params.entryDate;
  return sendOrQueue<CheckInMeasurement>({
    lane: `check_in|${date}`,
    kinds: [CHECK_IN_SAVE],
    waitsBehind: (row) => row.entityId === date,
    replaces: { kind: CHECK_IN_SAVE, entityId: date },
    // The same values again leave the day as it is.
    repeatSafe: true,
    send: async (serverConfig) => {
      const saved = await upsertCheckIn(params, serverConfig);
      await writeCacheDocument(
        startedUnder,
        CACHE_COLLECTIONS.checkInDay,
        date,
        saved
      );
      return saved;
    },
    queue: async (owner) => {
      await queueChange(owner, {
        kind: CHECK_IN_SAVE,
        entityId: date,
        entryDate: date,
        payloadVersion: CHECK_IN_SAVE_VERSION,
        // `undefined` does not survive the trip to the file, so only the
        // measurements that were set take over from the earlier change.
        merge: (existing) => ({
          ...(existing?.payload as CheckInSavePayload | undefined),
          ...(JSON.parse(JSON.stringify(params)) as CheckInSavePayload),
        }),
      });
      const saved = await getCacheRow(
        owner.db,
        owner.serverConfig.id,
        CACHE_COLLECTIONS.checkInDay,
        date
      );
      return applyRows(
        (saved?.payload as CheckInMeasurement | undefined) ?? {
          entry_date: normalizeDate(date),
        },
        date,
        await waitingRows(owner, [CHECK_IN_SAVE])
      );
    },
  });
}
