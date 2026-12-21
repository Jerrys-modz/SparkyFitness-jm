import {
  fetchCurrentFast,
  fetchFastingHistory,
  fetchFastingPreferences,
  fetchFastingStats,
} from '../services/api/fastingApi';
import {
  fetchCustomCategories,
  fetchCustomMeasurementsByDate,
  fetchLatestCheckInMeasurementsOnOrBefore,
  fetchLatestManualCustomEntriesOnOrBefore,
  fetchMeasurementsRange,
} from '../services/api/measurementsApi';
import { listEntries, listMedications } from '../services/api/medicationsApi';
import {
  fetchCustomMoods,
  fetchMoodCheckinsForDate,
  fetchMoodEntries,
} from '../services/api/moodApi';
import { fetchRoutinesForDay } from '../services/api/routinesApi';
import { addDays, getTodayDate, normalizeDate } from '../utils/dateUtils';
import { accountGeneration } from './accountGeneration';
import { putCacheRows, type CacheWrite } from './cacheStore';
import { CACHE_COLLECTIONS, SINGLE_DOCUMENT_KEY } from './collections';
import { storeMedicationDays } from './medications';
import type { OfflineDb } from './types';

/** Days of measurements and moods kept, today included. */
const DAYS_KEPT = 7;
/** The adherence numbers look back two weeks. */
const DOSE_DAYS_KEPT = 14;
const PAST_FASTS_KEPT = 20;

const daysUntil = (today: string, count: number): string[] =>
  Array.from({ length: count }, (_, index) =>
    addDays(today, index - (count - 1))
  );

/**
 * What the day's check-in, routines, fast, mood and doses need with no
 * connection. Asks the server directly, like the rest of the pack. Each part
 * stands alone: one that fails (no permission, an older server) keeps what the
 * phone had, and the first failure is reported at the end.
 */
export async function refreshDailyTracking(
  db: OfflineDb,
  serverConfigId: string,
  startedUnder: number = accountGeneration()
): Promise<void> {
  const errors: unknown[] = [];
  const today = getTodayDate();
  const days = daysUntil(today, DAYS_KEPT);

  const part = async (task: () => Promise<void>): Promise<void> => {
    if (accountGeneration() !== startedUnder) return;
    try {
      await task();
    } catch (error) {
      errors.push(error);
    }
  };
  const store = async (
    collection: string,
    rows: readonly CacheWrite[]
  ): Promise<void> => {
    if (accountGeneration() !== startedUnder) return;
    await putCacheRows(db, serverConfigId, collection, rows);
  };
  const keep = (
    collection: string,
    key: string,
    fetchIt: () => Promise<unknown>
  ): Promise<void> =>
    part(async () => store(collection, [{ key, payload: await fetchIt() }]));

  await part(async () => {
    const rows = await fetchMeasurementsRange(days[0], today);
    // The newest row of a day comes first.
    await store(
      CACHE_COLLECTIONS.checkInDay,
      days.map((day) => ({
        key: day,
        payload:
          rows.find((row) => normalizeDate(row.entry_date) === day) ?? {},
      }))
    );
  });
  await keep(CACHE_COLLECTIONS.checkInLatest, today, () =>
    fetchLatestCheckInMeasurementsOnOrBefore(today)
  );
  await keep(
    CACHE_COLLECTIONS.customCategories,
    SINGLE_DOCUMENT_KEY,
    fetchCustomCategories
  );
  await keep(CACHE_COLLECTIONS.customEntryLatest, today, () =>
    fetchLatestManualCustomEntriesOnOrBefore(today)
  );
  await part(async () => {
    for (const day of days) {
      await store(CACHE_COLLECTIONS.customEntryDay, [
        { key: day, payload: await fetchCustomMeasurementsByDate(day) },
      ]);
    }
  });
  await part(async () => {
    // It saves the day itself, together with the ticks made meanwhile.
    await fetchRoutinesForDay(today);
  });

  await part(async () => {
    // A server with one mood per day has no check-ins to keep.
    if ((await fetchMoodCheckinsForDate(today)) === null) return;
    const entries = await fetchMoodEntries(days[0], today);
    await store(
      CACHE_COLLECTIONS.moodDay,
      days.map((day) => ({
        key: day,
        payload: entries.filter(
          (entry) => normalizeDate(entry.entry_date) === day
        ),
      }))
    );
  });
  await keep(
    CACHE_COLLECTIONS.customMoods,
    SINGLE_DOCUMENT_KEY,
    fetchCustomMoods
  );

  await keep(CACHE_COLLECTIONS.medications, SINGLE_DOCUMENT_KEY, () =>
    listMedications()
  );
  await keep(CACHE_COLLECTIONS.medications, 'active', () =>
    listMedications({ activeOnly: true })
  );
  await part(async () => {
    const doseDays = daysUntil(today, DOSE_DAYS_KEPT);
    const entries = await listEntries({ fromDate: doseDays[0], toDate: today });
    if (accountGeneration() !== startedUnder) return;
    await storeMedicationDays(db, serverConfigId, doseDays, entries);
  });

  await keep(CACHE_COLLECTIONS.currentFast, SINGLE_DOCUMENT_KEY, async () => ({
    fast: await fetchCurrentFast(),
  }));
  await keep(CACHE_COLLECTIONS.fastingHistory, String(PAST_FASTS_KEPT), () =>
    fetchFastingHistory({ limit: PAST_FASTS_KEPT, offset: 0 })
  );
  await keep(
    CACHE_COLLECTIONS.fastingPreferences,
    SINGLE_DOCUMENT_KEY,
    fetchFastingPreferences
  );
  await keep(
    CACHE_COLLECTIONS.fastingStats,
    SINGLE_DOCUMENT_KEY,
    fetchFastingStats
  );
  if (errors.length > 0) throw errors[0];
}
