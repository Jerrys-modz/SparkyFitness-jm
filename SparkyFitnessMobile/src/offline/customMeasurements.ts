import {
  deleteCustomMeasurement,
  fetchCustomCategories,
  fetchCustomMeasurementsByDate,
  fetchLatestManualCustomEntriesOnOrBefore,
  saveCustomMeasurement,
} from '../services/api/measurementsApi';
import { ApiError } from '../services/api/errors';
import type { ServerConfig } from '../services/storage';
import type {
  CustomCategory,
  CustomMeasurementEntry,
  LatestManualCustomEntry,
  SaveCustomMeasurementPayload,
} from '../types/customMeasurements';
import { normalizeDate } from '../utils/dateUtils';
import { isManualSource } from '../utils/customMeasurementsForm';
import { accountGeneration } from './accountGeneration';
import { cachedRead } from './cachedRead';
import { getCacheRow, putCacheRows } from './cacheStore';
import { CACHE_COLLECTIONS, SINGLE_DOCUMENT_KEY } from './collections';
import type { OfflineDb, OutboxRow } from './types';
import {
  changeSavedDocument,
  currentOwner,
  dayRead,
  queueChange,
  savedDaysUpTo,
  sendOrQueue,
  waitingRows,
  withWaitingChanges,
  type WorkOwner,
} from './waitingWork';
import { withOfflineFallback } from './withOfflineFallback';

/** A category's own value for a day, waiting for the server. */
export const CUSTOM_MEASUREMENT_SET = 'custom_measurement.set';
export const CUSTOM_MEASUREMENT_SET_VERSION = 1;

export type CustomMeasurementSetPayload =
  | { op: 'save'; body: SaveCustomMeasurementPayload }
  | {
      op: 'delete';
      categoryId: string;
      date: string;
      /** The server's id, or null for a value that only the phone has shown. */
      entryId: string | null;
    };

const LOCAL_ID_PREFIX = 'waiting';

/** Stands in for the id of a value the server has not made a row for yet. */
function localEntryId(categoryId: string, date: string): string {
  return [LOCAL_ID_PREFIX, categoryId, date].join('|');
}

function parseLocalEntryId(
  id: string
): { categoryId: string; date: string } | null {
  const [prefix, categoryId, date] = id.split('|');
  return prefix === LOCAL_ID_PREFIX && categoryId && date
    ? { categoryId, date }
    : null;
}

const entityOf = (categoryId: string, date: string): string =>
  `${categoryId}|${date}`;

export function readCustomCategories(): Promise<CustomCategory[]> {
  return cachedRead(
    CACHE_COLLECTIONS.customCategories,
    SINGLE_DOCUMENT_KEY,
    fetchCustomCategories
  );
}

async function savedCategory(
  owner: Pick<WorkOwner, 'db' | 'serverConfig'>,
  categoryId: string
): Promise<CustomCategory | null> {
  const row = await getCacheRow(
    owner.db,
    owner.serverConfig.id,
    CACHE_COLLECTIONS.customCategories,
    SINGLE_DOCUMENT_KEY
  );
  return (
    ((row?.payload as CustomCategory[] | undefined) ?? []).find(
      (category) => category.id === categoryId
    ) ?? null
  );
}

const isManualOf =
  (categoryId: string) =>
  (entry: CustomMeasurementEntry): boolean =>
    entry.category_id === categoryId && isManualSource(entry.source);

function withoutValue(
  entries: readonly CustomMeasurementEntry[],
  categoryId: string,
  entryId: string | null
): CustomMeasurementEntry[] {
  return entries.filter((entry) =>
    entryId === null ? !isManualOf(categoryId)(entry) : entry.id !== entryId
  );
}

/** The day with a saved value in it, keeping the row it replaces in place. */
function withValue(
  entries: readonly CustomMeasurementEntry[],
  body: SaveCustomMeasurementPayload,
  category: CustomCategory | null
): CustomMeasurementEntry[] {
  const index = entries.findIndex(isManualOf(body.category_id));
  const previous = entries[index];
  const base: CustomMeasurementEntry = previous ?? {
    id: localEntryId(body.category_id, body.entry_date),
    category_id: body.category_id,
    entry_date: body.entry_date,
    source: body.source ?? 'manual',
    value: '',
    ...(category && {
      custom_categories: {
        name: category.name,
        display_name: category.display_name ?? null,
        measurement_type: category.measurement_type,
        frequency: category.frequency,
        data_type: category.data_type ?? 'numeric',
      },
    }),
  };
  const entry: CustomMeasurementEntry = {
    ...base,
    value: String(body.value),
    ...(body.notes !== undefined && { notes: body.notes }),
  };
  return previous
    ? entries.map((item, at) => (at === index ? entry : item))
    : [...entries, entry];
}

async function applyRows(
  entries: CustomMeasurementEntry[],
  date: string,
  rows: readonly OutboxRow[],
  owner: WorkOwner
): Promise<CustomMeasurementEntry[]> {
  let result = entries;
  for (const row of rows) {
    if (row.entryDate !== date) continue;
    const payload = row.payload as CustomMeasurementSetPayload;
    result =
      payload.op === 'delete'
        ? withoutValue(result, payload.categoryId, payload.entryId)
        : withValue(
            result,
            payload.body,
            await savedCategory(owner, payload.body.category_id)
          );
  }
  return result;
}

/** A day's custom measurements, with what is still waiting to upload. */
export function readCustomEntriesForDay(
  date: string
): Promise<CustomMeasurementEntry[]> {
  return withWaitingChanges(
    [CUSTOM_MEASUREMENT_SET],
    () =>
      dayRead<CustomMeasurementEntry[]>({
        collection: CACHE_COLLECTIONS.customEntryDay,
        date,
        empty: [],
        fetch: () => fetchCustomMeasurementsByDate(date),
      }),
    (entries, rows, owner) => applyRows(entries, date, rows, owner)
  );
}

/** Newest manual values up to a day, from everything kept on the phone. */
async function savedLatest(
  db: OfflineDb,
  serverConfigId: string,
  date: string
): Promise<LatestManualCustomEntry[] | null> {
  const base = (
    await savedDaysUpTo(
      db,
      serverConfigId,
      CACHE_COLLECTIONS.customEntryLatest,
      date
    )
  ).at(-1);
  const saved = await savedDaysUpTo(
    db,
    serverConfigId,
    CACHE_COLLECTIONS.customEntryDay,
    date
  );
  const owner = await currentOwner();
  const rows = owner
    ? (await waitingRows(owner, [CUSTOM_MEASUREMENT_SET])).filter(
        (row) => row.entryDate != null && row.entryDate <= date
      )
    : [];
  if (!base && saved.length === 0 && rows.length === 0) return null;

  const latest = new Map(
    ((base?.payload as LatestManualCustomEntry[] | undefined) ?? []).map(
      (entry) => [entry.category_id, entry]
    )
  );
  const days = new Map(
    saved.map((doc) => [doc.key, doc.payload as CustomMeasurementEntry[]])
  );
  for (const row of rows) {
    const day = row.entryDate as string;
    if (!days.has(day)) days.set(day, []);
    const payload = row.payload as CustomMeasurementSetPayload;
    // A deleted value stops being the suggestion.
    if (
      payload.op === 'delete' &&
      normalizeDate(latest.get(payload.categoryId)?.entry_date ?? '') === day
    ) {
      latest.delete(payload.categoryId);
    }
  }
  for (const day of [...days.keys()].sort()) {
    const entries = owner
      ? await applyRows(days.get(day) ?? [], day, rows, owner)
      : (days.get(day) ?? []);
    for (const entry of entries) {
      if (!isManualSource(entry.source)) continue;
      const known = latest.get(entry.category_id);
      if (known && normalizeDate(known.entry_date) > day) continue;
      latest.set(entry.category_id, {
        id: entry.id,
        category_id: entry.category_id,
        value: String(entry.value),
        entry_date: day,
        source: entry.source ?? 'manual',
      });
    }
  }
  return [...latest.values()];
}

/** The newest manual value of every category on or before a day. */
export function readLatestCustomEntries(
  date: string
): Promise<LatestManualCustomEntry[]> {
  return withOfflineFallback<LatestManualCustomEntry[]>({
    fetch: () => fetchLatestManualCustomEntriesOnOrBefore(date),
    store: (db, serverConfigId, value) =>
      putCacheRows(db, serverConfigId, CACHE_COLLECTIONS.customEntryLatest, [
        { key: date, payload: value },
      ]),
    read: (db, serverConfigId) => savedLatest(db, serverConfigId, date),
  });
}

/**
 * Whether a value replaces the day's earlier one when it is saved again. Only
 * then can it wait on the phone: any other category adds a reading each time,
 * and a repeated upload would add it twice.
 */
async function isOneADay(body: SaveCustomMeasurementPayload): Promise<boolean> {
  if (!isManualSource(body.source)) return false;
  if (body.entry_hour != null || body.entry_timestamp != null) return false;
  const owner = await currentOwner();
  if (!owner) return false;
  try {
    const category = await savedCategory(owner, body.category_id);
    return category?.frequency === 'Daily';
  } catch {
    return false;
  }
}

async function queueValue(
  owner: WorkOwner,
  categoryId: string,
  date: string,
  payload: CustomMeasurementSetPayload
): Promise<void> {
  await queueChange(owner, {
    kind: CUSTOM_MEASUREMENT_SET,
    entityId: entityOf(categoryId, date),
    entryDate: date,
    payloadVersion: CUSTOM_MEASUREMENT_SET_VERSION,
    merge: () => payload,
  });
}

/** Saves a value, on the phone while there is no connection (daily ones). */
export async function saveCustomEntry(
  body: SaveCustomMeasurementPayload
): Promise<CustomMeasurementEntry> {
  const startedUnder = accountGeneration();
  if (!(await isOneADay(body))) return saveCustomMeasurement(body);
  if (accountGeneration() !== startedUnder) {
    throw new Error('The account changed before the change was sent');
  }
  const entityId = entityOf(body.category_id, body.entry_date);
  return sendOrQueue<CustomMeasurementEntry>({
    lane: `custom_measurement|${entityId}`,
    kinds: [CUSTOM_MEASUREMENT_SET],
    waitsBehind: (row) => row.entityId === entityId,
    replaces: { kind: CUSTOM_MEASUREMENT_SET, entityId },
    repeatSafe: true,
    send: async (serverConfig) => {
      const saved = await saveCustomMeasurement(body, serverConfig);
      await keepSavedValue(startedUnder, body, saved);
      return saved;
    },
    queue: async (owner) => {
      await queueValue(owner, body.category_id, body.entry_date, {
        op: 'save',
        body,
      });
      const category = await savedCategory(owner, body.category_id);
      return withValue([], body, category)[0];
    },
  });
}

/** The saved day after the server took a value. */
export function keepSavedValue(
  startedUnder: number,
  body: SaveCustomMeasurementPayload,
  saved: CustomMeasurementEntry | undefined
): Promise<void> {
  return changeSavedDocument<CustomMeasurementEntry[]>(
    startedUnder,
    CACHE_COLLECTIONS.customEntryDay,
    body.entry_date,
    (entries) =>
      withValue(entries, body, null).map((entry) =>
        saved?.id && isManualOf(body.category_id)(entry)
          ? { ...entry, id: saved.id }
          : entry
      )
  );
}

/** The saved day after the server removed a value. */
export function keepRemovedValue(
  startedUnder: number,
  date: string,
  categoryId: string,
  entryId: string | null
): Promise<void> {
  return changeSavedDocument<CustomMeasurementEntry[]>(
    startedUnder,
    CACHE_COLLECTIONS.customEntryDay,
    date,
    (entries) => withoutValue(entries, categoryId, entryId)
  );
}

/**
 * Deletes a value on the server. One the phone only knew by its stand-in id is
 * looked up first; a value that is already gone is what was asked for.
 */
export async function deleteValueOnServer(
  value: { categoryId: string; date: string; entryId: string | null },
  serverConfig?: ServerConfig
): Promise<void> {
  const ids =
    value.entryId === null
      ? (await fetchCustomMeasurementsByDate(value.date, false, serverConfig))
          .filter(isManualOf(value.categoryId))
          .map((entry) => entry.id)
      : [value.entryId];
  for (const id of ids) {
    try {
      await deleteCustomMeasurement(id, serverConfig);
    } catch (error) {
      if (!(error instanceof ApiError) || error.statusCode !== 404) throw error;
    }
  }
}

/** The category of an entry the phone has saved, or null when it has not. */
async function categoryOfEntry(
  id: string,
  date: string
): Promise<string | null> {
  const owner = await currentOwner();
  if (!owner) return null;
  try {
    const row = await getCacheRow(
      owner.db,
      owner.serverConfig.id,
      CACHE_COLLECTIONS.customEntryDay,
      date
    );
    return (
      ((row?.payload as CustomMeasurementEntry[] | undefined) ?? []).find(
        (entry) => entry.id === id
      )?.category_id ?? null
    );
  } catch {
    return null;
  }
}

/** Deletes a value, or keeps the deletion while there is no connection. */
export async function deleteCustomEntry(
  id: string,
  entryDate: string
): Promise<void> {
  const startedUnder = accountGeneration();
  const local = parseLocalEntryId(id);
  const categoryId =
    local?.categoryId ?? (await categoryOfEntry(id, entryDate));
  // Not a value the phone knows: nothing to show or queue it by.
  if (!categoryId) return deleteCustomMeasurement(id);
  if (accountGeneration() !== startedUnder) {
    throw new Error('The account changed before the change was sent');
  }
  const date = local?.date ?? entryDate;
  const entryId = local ? null : id;
  const entityId = entityOf(categoryId, date);
  return sendOrQueue<void>({
    lane: `custom_measurement|${entityId}`,
    kinds: [CUSTOM_MEASUREMENT_SET],
    waitsBehind: (row) => row.entityId === entityId,
    replaces: { kind: CUSTOM_MEASUREMENT_SET, entityId },
    repeatSafe: true,
    send: async (serverConfig) => {
      if (entryId === null) {
        await deleteValueOnServer({ categoryId, date, entryId }, serverConfig);
      } else {
        await deleteCustomMeasurement(entryId, serverConfig);
      }
      await keepRemovedValue(startedUnder, date, categoryId, entryId);
    },
    queue: (owner) =>
      queueValue(owner, categoryId, date, {
        op: 'delete',
        categoryId,
        date,
        entryId,
      }),
  });
}
