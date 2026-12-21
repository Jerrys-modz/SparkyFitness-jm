import {
  clampStoredMoodValue,
  type MoodCheckinCreateBody,
  type MoodCheckinUpdateBody,
} from '@workspace/shared';
import {
  createMoodCheckin,
  deleteMoodCheckin,
  fetchCustomMoods,
  fetchMoodCheckinsForDate,
  fetchMoodEntries,
  updateMoodCheckin,
  type CustomMood,
  type MoodEntry,
} from '../services/api/moodApi';
import type { ServerConfig } from '../services/storage';
import { getTodayDate, normalizeDate } from '../utils/dateUtils';
import { newUuid } from '../utils/ids';
import { accountGeneration } from './accountGeneration';
import { cachedRead } from './cachedRead';
import { CACHE_COLLECTIONS, SINGLE_DOCUMENT_KEY } from './collections';
import {
  applyEntryChanges,
  keepEntry,
  saveEntryStep,
  sendEntryChange,
  type EntryApi,
  type EntryChange,
  type EntryList,
} from './entryChanges';
import type { OutboxRow } from './types';
import {
  dayRead,
  daysBetween,
  savedDaysBetween,
  withWaitingChanges,
} from './waitingWork';
import { withOfflineFallback } from './withOfflineFallback';

/** Everything waiting about one mood check-in; its id is the entity. */
export const MOOD_CHECKIN_SAVE = 'mood_checkin.save';
export const MOOD_CHECKIN_SAVE_VERSION = 1;

export type MoodCheckinChange = EntryChange<
  MoodCheckinCreateBody,
  MoodCheckinUpdateBody,
  MoodEntry
>;

const LIST: EntryList = {
  kind: MOOD_CHECKIN_SAVE,
  payloadVersion: MOOD_CHECKIN_SAVE_VERSION,
  collection: CACHE_COLLECTIONS.moodDay,
};

const dayOf = (entry: MoodEntry): string => normalizeDate(entry.entry_date);

function buildEntry(id: string, body: MoodCheckinCreateBody): MoodEntry {
  return {
    id,
    mood_value: clampStoredMoodValue(body.mood_value),
    mood_tags: body.mood_tags ?? [],
    notes: body.notes ?? null,
    entry_date: body.entry_date ?? getTodayDate(),
    entry_timestamp: body.entry_timestamp ?? new Date().toISOString(),
    source: 'manual',
    energy_value: body.energy_value ?? null,
    focus_value: body.focus_value ?? null,
  };
}

function applyRows(
  entries: readonly MoodEntry[],
  covers: (day: string) => boolean,
  rows: readonly Pick<OutboxRow, 'entityId' | 'payload'>[]
): MoodEntry[] {
  return applyEntryChanges(
    entries,
    rows.map((row) => ({
      id: row.entityId,
      change: row.payload as MoodCheckinChange,
    })),
    { covers, dayOf, build: buildEntry }
  ).sort(
    (a, b) =>
      new Date(a.entry_timestamp).getTime() -
      new Date(b.entry_timestamp).getTime()
  );
}

/**
 * A day's check-ins, with what is still waiting to upload. Null when the
 * server keeps one mood per day; that answer is not kept on the phone, so
 * such a server never looks as if it took several with no connection.
 */
export function readMoodDay(date: string): Promise<MoodEntry[] | null> {
  return withWaitingChanges<MoodEntry[] | null>(
    [MOOD_CHECKIN_SAVE],
    () =>
      dayRead<MoodEntry[] | null>({
        collection: CACHE_COLLECTIONS.moodDay,
        date,
        empty: [],
        fetch: () => fetchMoodCheckinsForDate(date),
        keep: (entries) => entries !== null,
      }),
    (entries, rows) =>
      entries === null ? null : applyRows(entries, (day) => day === date, rows)
  );
}

/**
 * The moods of a range, for the week on the Dashboard. With no connection they
 * come from the saved days, and only when none of those days is missing: a gap
 * would read as a day nothing was logged on.
 */
export function readMoodRange(
  startDate: string,
  endDate: string
): Promise<MoodEntry[]> {
  return withWaitingChanges<MoodEntry[]>(
    [MOOD_CHECKIN_SAVE],
    () =>
      withOfflineFallback<MoodEntry[]>({
        fetch: () => fetchMoodEntries(startDate, endDate),
        read: (db, serverConfigId) =>
          savedDaysBetween<MoodEntry>(
            db,
            serverConfigId,
            CACHE_COLLECTIONS.moodDay,
            daysBetween(startDate, endDate)
          ),
      }),
    (entries, rows) =>
      applyRows(entries, (day) => day >= startDate && day <= endDate, rows)
  );
}

export function readCustomMoods(): Promise<CustomMood[]> {
  return cachedRead(
    CACHE_COLLECTIONS.customMoods,
    SINGLE_DOCUMENT_KEY,
    fetchCustomMoods
  );
}

const keep = (startedUnder: number, entry: MoodEntry): Promise<void> =>
  keepEntry(startedUnder, LIST.collection, () => ({
    id: entry.id,
    entry: entry,
    day: dayOf(entry),
  }));

const MOOD_API: EntryApi<
  MoodCheckinCreateBody,
  MoodCheckinUpdateBody,
  MoodEntry
> = {
  create: async (body, serverConfig) => {
    const startedUnder = accountGeneration();
    const entry = await createMoodCheckin(body, serverConfig);
    await keep(startedUnder, entry);
    return entry;
  },
  update: async (id, body, serverConfig) => {
    const startedUnder = accountGeneration();
    const entry = await updateMoodCheckin(id, body, serverConfig);
    await keep(startedUnder, entry);
    return entry;
  },
  remove: async (id, serverConfig) => {
    const startedUnder = accountGeneration();
    await deleteMoodCheckin(id, serverConfig);
    await keepEntry(startedUnder, LIST.collection, () => ({ id, day: null }));
  },
};

/** Sends what is waiting about one check-in. */
export function sendMoodChange(
  id: string,
  change: MoodCheckinChange,
  serverConfig?: ServerConfig
): Promise<void> {
  return sendEntryChange(MOOD_API, id, change, serverConfig);
}

/** Adds a check-in, on the phone while there is no connection. */
export function addMoodCheckin(
  body: MoodCheckinCreateBody
): Promise<MoodEntry> {
  const id = newUuid();
  // When it happened, not when it is uploaded.
  const dated: MoodCheckinCreateBody = {
    ...body,
    entry_date: body.entry_date ?? getTodayDate(),
    entry_timestamp: body.entry_timestamp ?? new Date().toISOString(),
  };
  return saveEntryStep<
    MoodCheckinCreateBody,
    MoodCheckinUpdateBody,
    MoodEntry,
    MoodEntry
  >(LIST, id, {
    // A server from before ids made on the phone would add it twice.
    repeatSafe: false,
    send: (serverConfig) => MOOD_API.create({ ...body, id }, serverConfig),
    step: { type: 'create', body: dated },
    result: () => buildEntry(id, dated),
  });
}

export function changeMoodCheckin(
  id: string,
  body: MoodCheckinUpdateBody
): Promise<MoodEntry> {
  return saveEntryStep<
    MoodCheckinCreateBody,
    MoodCheckinUpdateBody,
    MoodEntry,
    MoodEntry
  >(LIST, id, {
    repeatSafe: true,
    send: async (serverConfig) => {
      const startedUnder = accountGeneration();
      const entry = await updateMoodCheckin(id, body, serverConfig);
      await keep(startedUnder, entry);
      return entry;
    },
    step: { type: 'update', body },
    result: (change) => {
      const update = change?.update ?? {};
      const entry = change?.before ?? buildEntry(id, change?.create ?? {});
      return {
        ...entry,
        ...update,
        mood_value:
          update.mood_value === undefined
            ? entry.mood_value
            : clampStoredMoodValue(update.mood_value),
      };
    },
  });
}

export function removeMoodCheckin(id: string): Promise<void> {
  return saveEntryStep<
    MoodCheckinCreateBody,
    MoodCheckinUpdateBody,
    MoodEntry,
    void
  >(LIST, id, {
    repeatSafe: true,
    send: async (serverConfig) => {
      await MOOD_API.remove(id, serverConfig);
    },
    step: { type: 'delete' },
    result: () => undefined,
  });
}
