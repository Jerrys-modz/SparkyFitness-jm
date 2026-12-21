import type {
  CreateMedicationEntryInput,
  MedicationDetail,
  MedicationEntry,
  UpdateMedicationEntryInput,
} from '@workspace/shared';
import {
  createEntry,
  deleteEntry,
  getMedication,
  listEntries,
  listMedications,
  updateEntry,
} from '../services/api/medicationsApi';
import type { ServerConfig } from '../services/storage';
import { getTodayDate, normalizeDate } from '../utils/dateUtils';
import { newUuid } from '../utils/ids';
import { accountGeneration } from './accountGeneration';
import { getCacheRow, putCacheRows } from './cacheStore';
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
import type { OfflineDb } from './types';
import {
  daysBetween,
  savedDaysBetween,
  withWaitingChanges,
  type WorkOwner,
} from './waitingWork';
import { withOfflineFallback } from './withOfflineFallback';

/** Everything waiting about one logged dose; its id is the entity. */
export const MEDICATION_ENTRY_SAVE = 'medication_entry.save';
export const MEDICATION_ENTRY_SAVE_VERSION = 1;

export type MedicationEntryChange = EntryChange<
  CreateMedicationEntryInput,
  UpdateMedicationEntryInput,
  MedicationEntry
>;

const LIST: EntryList = {
  kind: MEDICATION_ENTRY_SAVE,
  payloadVersion: MEDICATION_ENTRY_SAVE_VERSION,
  collection: CACHE_COLLECTIONS.medicationDay,
};

/** The list of active medications, next to the one of all of them. */
const ACTIVE_KEY = 'active';

/** A longer range is not kept: a year of doses is not worth the space. */
const MAX_DAYS_KEPT = 45;

const dayOf = (entry: MedicationEntry): string =>
  normalizeDate(entry.entry_date);

async function savedMedications(
  db: OfflineDb,
  serverConfigId: string,
  activeOnly: boolean
): Promise<MedicationDetail[] | null> {
  const read = async (key: string): Promise<MedicationDetail[] | null> => {
    const row = await getCacheRow(
      db,
      serverConfigId,
      CACHE_COLLECTIONS.medications,
      key
    );
    return (row?.payload as MedicationDetail[] | undefined) ?? null;
  };
  if (activeOnly) {
    const active = await read(ACTIVE_KEY);
    if (active) return active;
  }
  const all = await read(SINGLE_DOCUMENT_KEY);
  return activeOnly
    ? (all?.filter((medication) => medication.is_active) ?? null)
    : all;
}

export function readMedications(
  filters: { activeOnly?: boolean } = {}
): Promise<MedicationDetail[]> {
  const activeOnly = filters.activeOnly === true;
  return withOfflineFallback<MedicationDetail[]>({
    fetch: () => listMedications(filters),
    store: (db, serverConfigId, value) =>
      putCacheRows(db, serverConfigId, CACHE_COLLECTIONS.medications, [
        { key: activeOnly ? ACTIVE_KEY : SINGLE_DOCUMENT_KEY, payload: value },
      ]),
    read: (db, serverConfigId) =>
      savedMedications(db, serverConfigId, activeOnly),
  });
}

async function savedMedication(
  db: OfflineDb,
  serverConfigId: string,
  id: string
): Promise<MedicationDetail | null> {
  for (const activeOnly of [false, true]) {
    const list = await savedMedications(db, serverConfigId, activeOnly);
    const found = list?.find((medication) => medication.id === id);
    if (found) return found;
  }
  return null;
}

/** One medication; with no connection, from the saved lists. */
export function readMedication(id: string): Promise<MedicationDetail> {
  return withOfflineFallback<MedicationDetail>({
    fetch: () => getMedication(id),
    read: (db, serverConfigId) => savedMedication(db, serverConfigId, id),
  });
}

interface EntryFilters {
  fromDate?: string;
  toDate?: string;
  medicationId?: string;
}

/** The days of a range, or null for one that is open or too long to keep. */
function daysOf({ fromDate, toDate }: EntryFilters): string[] | null {
  if (!fromDate || !toDate) return null;
  const days = daysBetween(fromDate, toDate);
  return days.length <= MAX_DAYS_KEPT ? days : null;
}

/** Saves a range's doses day by day, days without any included. */
export async function storeMedicationDays(
  db: OfflineDb,
  serverConfigId: string,
  days: readonly string[],
  entries: readonly MedicationEntry[]
): Promise<void> {
  const byDay = new Map<string, MedicationEntry[]>(
    days.map((day) => [day, []])
  );
  for (const entry of entries) byDay.get(dayOf(entry))?.push(entry);
  // A day still to come is not "kept": it has only not happened yet.
  const today = getTodayDate();
  await putCacheRows(
    db,
    serverConfigId,
    CACHE_COLLECTIONS.medicationDay,
    [...byDay]
      .filter(([day]) => day <= today)
      .map(([key, payload]) => ({ key, payload }))
  );
}

function buildEntry(
  id: string,
  body: CreateMedicationEntryInput,
  medication: MedicationDetail | null
): MedicationEntry {
  const schedule = medication?.schedules?.find(
    (item) => item.id === body.schedule_id
  );
  const takenAt = body.taken_at ?? new Date().toISOString();
  return {
    id,
    medication_id: body.medication_id,
    schedule_id: body.schedule_id ?? null,
    user_id: medication?.user_id ?? '',
    status: body.status ?? 'taken',
    taken_at: takenAt,
    scheduled_for: body.scheduled_for ?? null,
    entry_date: body.entry_date ?? getTodayDate(),
    med_name_snapshot:
      body.med_name_snapshot ??
      medication?.display_name ??
      medication?.name ??
      null,
    dose_amount_snapshot:
      body.dose_amount_snapshot ??
      schedule?.dose_amount ??
      medication?.dose_amount ??
      null,
    dose_unit_snapshot:
      body.dose_unit_snapshot ?? medication?.dose_unit ?? null,
    notes: body.notes ?? null,
    source: body.source ?? 'manual',
    custom_fields: body.custom_fields ?? {},
    created_at: takenAt,
    updated_at: takenAt,
    entry_type: 'entry',
  };
}

async function medicationsById(
  owner: WorkOwner
): Promise<Map<string, MedicationDetail>> {
  const { db, serverConfig } = owner;
  const lists = await Promise.all([
    savedMedications(db, serverConfig.id, true),
    savedMedications(db, serverConfig.id, false),
  ]);
  return new Map(
    lists.flatMap((list) =>
      (list ?? []).map((medication) => [medication.id, medication] as const)
    )
  );
}

/** Logged doses of a range, with what is still waiting to upload. */
export function readMedicationEntries(
  filters: EntryFilters = {}
): Promise<MedicationEntry[]> {
  const { fromDate, toDate, medicationId } = filters;
  const ofMedication = (entry: MedicationEntry): boolean =>
    !medicationId || entry.medication_id === medicationId;
  return withWaitingChanges<MedicationEntry[]>(
    [MEDICATION_ENTRY_SAVE],
    () =>
      withOfflineFallback<MedicationEntry[]>({
        fetch: () => listEntries(filters),
        store: async (db, serverConfigId, value) => {
          const days = medicationId ? null : daysOf(filters);
          if (days) await storeMedicationDays(db, serverConfigId, days, value);
        },
        read: async (db, serverConfigId) => {
          const days = daysOf(filters);
          if (!days) return null;
          const entries = await savedDaysBetween<MedicationEntry>(
            db,
            serverConfigId,
            CACHE_COLLECTIONS.medicationDay,
            days
          );
          return entries?.filter(ofMedication) ?? null;
        },
      }),
    async (entries, rows, owner) => {
      const medications = await medicationsById(owner);
      return applyEntryChanges(
        entries,
        rows.map((row) => ({
          id: row.entityId,
          change: row.payload as MedicationEntryChange,
        })),
        {
          covers: (day) =>
            (!fromDate || day >= fromDate) && (!toDate || day <= toDate),
          dayOf,
          build: (id, body) =>
            buildEntry(id, body, medications.get(body.medication_id) ?? null),
        }
      )
        .filter(ofMedication)
        .sort(
          (a, b) =>
            new Date(b.taken_at).getTime() - new Date(a.taken_at).getTime()
        );
    }
  );
}

const keep = (startedUnder: number, entry: MedicationEntry): Promise<void> =>
  keepEntry(startedUnder, LIST.collection, () => ({
    id: entry.id,
    entry: { ...entry, entry_type: 'entry' },
    day: dayOf(entry),
  }));

const ENTRY_API: EntryApi<
  CreateMedicationEntryInput,
  UpdateMedicationEntryInput,
  MedicationEntry
> = {
  create: async (body, serverConfig) => {
    const startedUnder = accountGeneration();
    const entry = await createEntry(body, serverConfig);
    await keep(startedUnder, entry);
    return entry;
  },
  update: async (id, body, serverConfig) => {
    const startedUnder = accountGeneration();
    const entry = await updateEntry(id, body, serverConfig);
    await keep(startedUnder, entry);
    return entry;
  },
  remove: async (id, serverConfig) => {
    const startedUnder = accountGeneration();
    await deleteEntry(id, serverConfig);
    await keepEntry(startedUnder, LIST.collection, () => ({ id, day: null }));
  },
};

/** Sends what is waiting about one dose. */
export function sendMedicationEntryChange(
  id: string,
  change: MedicationEntryChange,
  serverConfig?: ServerConfig
): Promise<void> {
  return sendEntryChange(ENTRY_API, id, change, serverConfig);
}

/** Logs a dose, on the phone while there is no connection. */
export function addMedicationEntry(
  body: CreateMedicationEntryInput
): Promise<MedicationEntry> {
  const id = newUuid();
  // When it was taken or skipped, not when it is uploaded.
  const dated: CreateMedicationEntryInput = {
    ...body,
    entry_date: body.entry_date ?? getTodayDate(),
    taken_at: body.taken_at ?? new Date().toISOString(),
  };
  return saveEntryStep<
    CreateMedicationEntryInput,
    UpdateMedicationEntryInput,
    MedicationEntry,
    MedicationEntry
  >(LIST, id, {
    // A server from before ids made on the phone would log it twice.
    repeatSafe: false,
    send: (serverConfig) => ENTRY_API.create({ ...body, id }, serverConfig),
    step: { type: 'create', body: dated },
    result: () => buildEntry(id, dated, null),
  });
}

export function changeMedicationEntry(
  id: string,
  body: UpdateMedicationEntryInput
): Promise<void> {
  return saveEntryStep<
    CreateMedicationEntryInput,
    UpdateMedicationEntryInput,
    MedicationEntry,
    void
  >(LIST, id, {
    repeatSafe: true,
    send: async (serverConfig) => {
      await ENTRY_API.update(id, body, serverConfig);
    },
    step: { type: 'update', body },
    result: () => undefined,
  });
}

export function removeMedicationEntry(id: string): Promise<void> {
  return saveEntryStep<
    CreateMedicationEntryInput,
    UpdateMedicationEntryInput,
    MedicationEntry,
    void
  >(LIST, id, {
    repeatSafe: true,
    send: async (serverConfig) => {
      await ENTRY_API.remove(id, serverConfig);
    },
    step: { type: 'delete' },
    result: () => undefined,
  });
}
