import { ApiError } from '../services/api/errors';
import {
  getActiveServerConfigId,
  type ServerConfig,
} from '../services/storage';
import { accountGeneration, savedCopyReadable } from './accountGeneration';
import { listCacheRows, putCacheRows } from './cacheStore';
import { getOfflineDb } from './db';
import {
  mayHaveBeenSent,
  queueChange,
  sendOrQueue,
  waitingRows,
  type WorkOwner,
} from './waitingWork';
import type { OutboxRow } from './types';

/**
 * Everything waiting about one entry of a day's list (a mood check-in, a
 * logged dose), in one row: an entry made, edited and deleted with no
 * connection goes up as what is left of it.
 */
export interface EntryChange<Create, Update, Entry> {
  /** Set while the server has not confirmed the entry itself. */
  create?: Create;
  update?: Update;
  deleted?: boolean;
  /** An upload of the entry already went out and may have arrived. */
  maybeSent?: boolean;
  /** The entry before its edit, to show it on a day it was moved to. */
  before?: Entry;
}

export type EntryStep<Create, Update, Entry> =
  | { type: 'create'; body: Create; maybeSent?: boolean }
  | { type: 'update'; body: Update; before?: Entry }
  | { type: 'delete' };

/** `null` clears a field, which an entry that was never made does not need. */
function foldInto<Create extends object, Update extends object>(
  create: Create,
  update: Update
): Create {
  return Object.fromEntries(
    Object.entries({ ...create, ...update }).filter(
      ([, value]) => value !== null && value !== undefined
    )
  ) as Create;
}

/** One more change on top of the waiting one; null when nothing is left. */
export function addStep<Create extends object, Update extends object, Entry>(
  row: OutboxRow | null,
  step: EntryStep<Create, Update, Entry>
): EntryChange<Create, Update, Entry> | null {
  const waiting = row?.payload as
    EntryChange<Create, Update, Entry> | undefined;
  // A new upload of the row starts its attempts from zero, so that an earlier
  // one went out is written down here.
  const maybeSent =
    waiting?.maybeSent === true || (row != null && mayHaveBeenSent(row));

  switch (step.type) {
    case 'create':
      return {
        create: step.body,
        maybeSent: maybeSent || step.maybeSent === true,
      };
    case 'update':
      if (waiting?.create && !maybeSent) {
        return { create: foldInto(waiting.create, step.body), maybeSent };
      }
      return {
        ...waiting,
        update: { ...waiting?.update, ...step.body } as Update,
        maybeSent,
        ...((waiting?.before ?? step.before) && {
          before: waiting?.before ?? step.before,
        }),
      };
    case 'delete':
      if (waiting?.create && !maybeSent) return null;
      return {
        ...(waiting?.create && { create: waiting.create }),
        deleted: true,
        maybeSent,
      };
  }
}

export interface EntryApi<Create, Update, Entry> {
  create: (body: Create, serverConfig?: ServerConfig) => Promise<Entry>;
  update: (
    id: string,
    body: Update,
    serverConfig?: ServerConfig
  ) => Promise<unknown>;
  remove: (id: string, serverConfig?: ServerConfig) => Promise<unknown>;
}

/**
 * Sends what is waiting about one entry. Making it again under the same id is
 * answered with the entry the server already has, whose id is then the one to
 * edit or delete (a dose can have joined an imported one). An entry that is
 * gone by now has nothing left to change.
 */
export async function sendEntryChange<
  Create extends object,
  Update extends object,
  Entry extends { id: string },
>(
  api: EntryApi<Create, Update, Entry>,
  id: string,
  change: EntryChange<Create, Update, Entry>,
  serverConfig?: ServerConfig
): Promise<void> {
  let serverId = id;
  if (change.create) {
    const made = await api.create({ ...change.create, id }, serverConfig);
    serverId = made?.id ?? id;
  }
  try {
    if (change.deleted) {
      await api.remove(serverId, serverConfig);
    } else if (change.update && Object.keys(change.update).length > 0) {
      await api.update(serverId, change.update, serverConfig);
    }
  } catch (error) {
    if (!(error instanceof ApiError) || error.statusCode !== 404) throw error;
  }
}

/**
 * A day's list with the waiting changes in it. `build` makes the entry a
 * waiting create stands for, `dayOf` says which day an entry is on.
 */
export function applyEntryChanges<
  Create extends object,
  Update extends object,
  Entry extends { id: string },
>(
  entries: readonly Entry[],
  changes: readonly {
    id: string;
    change: EntryChange<Create, Update, Entry>;
  }[],
  options: {
    covers: (day: string) => boolean;
    dayOf: (entry: Entry) => string;
    build: (id: string, body: Create) => Entry;
  }
): Entry[] {
  let result = [...entries];
  for (const { id, change } of changes) {
    const index = result.findIndex((entry) => entry.id === id);
    if (change.deleted) {
      result = result.filter((entry) => entry.id !== id);
      continue;
    }
    const base =
      result[index] ??
      (change.create ? options.build(id, change.create) : change.before);
    if (!base) continue;
    const next: Entry = { ...base, ...change.update };
    if (!options.covers(options.dayOf(next))) {
      result = result.filter((entry) => entry.id !== id);
    } else if (index >= 0) {
      result[index] = next;
    } else {
      result.push(next);
    }
  }
  return result;
}

/** A per-day list whose entries can be changed with no connection. */
export interface EntryList {
  /** The outbox kind; one row per entry. */
  kind: string;
  payloadVersion: number;
  /** The cache collection of the days, keyed by YYYY-MM-DD. */
  collection: string;
}

/** An entry in the phone's saved days, or null when it is in none. */
async function findSavedEntry<Entry extends { id: string }>(
  owner: WorkOwner,
  collection: string,
  id: string
): Promise<Entry | null> {
  const days = await listCacheRows(owner.db, owner.serverConfig.id, collection);
  for (const day of days) {
    const entry = (day.payload as Entry[]).find((item) => item.id === id);
    if (entry) return entry;
  }
  return null;
}

/**
 * Puts what the server answered into the phone's saved days: the entry on its
 * day and off any other, or off all of them when `day` is null (deleted).
 * `answer` is read in here because this never throws: a change the server took
 * must not look failed over an answer the phone cannot keep.
 */
export async function keepEntry<Entry extends { id: string }>(
  startedUnder: number,
  collection: string,
  answer: () => { id: string } & ({ entry: Entry; day: string } | { day: null })
): Promise<void> {
  try {
    const saved = answer();
    const { id } = saved;
    if (!(await savedCopyReadable())) return;
    const serverConfigId = await getActiveServerConfigId();
    if (!serverConfigId) return;
    const db = await getOfflineDb();
    await db.transaction(async (tx) => {
      const days = await listCacheRows(tx, serverConfigId, collection);
      if (accountGeneration() !== startedUnder) return;
      for (const { key, payload } of days) {
        const entries = payload as Entry[];
        const had = entries.some((entry) => entry.id === id);
        const own = saved.day === key ? [saved.entry] : [];
        if (!had && own.length === 0) continue;
        const others = entries.filter((entry) => entry.id !== id);
        await putCacheRows(tx, serverConfigId, collection, [
          { key, payload: [...others, ...own] },
        ]);
      }
    });
  } catch {
    // The next successful read replaces the copy.
  }
}

/** The waiting change about one entry, or null. */
export async function waitingChange<Change>(
  owner: WorkOwner,
  list: EntryList,
  id: string
): Promise<Change | null> {
  const row = (await waitingRows(owner, [list.kind])).find(
    (candidate) => candidate.entityId === id
  );
  return row ? (row.payload as Change) : null;
}

/** Sends one change to an entry, or keeps it on top of what is waiting. */
export function saveEntryStep<
  Create extends object,
  Update extends object,
  Entry extends { id: string },
  T,
>(
  list: EntryList,
  id: string,
  options: {
    send: (serverConfig: ServerConfig | undefined) => Promise<T>;
    step: EntryStep<Create, Update, Entry>;
    /** What the screen gets for a change that was kept. */
    result: (change: EntryChange<Create, Update, Entry> | null) => T;
    repeatSafe: boolean;
  }
): Promise<T> {
  const { send, step, result, repeatSafe } = options;
  return sendOrQueue<T>({
    lane: `${list.kind}|${id}`,
    kinds: [list.kind],
    waitsBehind: (row) => row.entityId === id,
    repeatSafe,
    send,
    queue: async (owner, tried) => {
      const next = { ...step };
      if (next.type === 'create') next.maybeSent = tried;
      if (next.type === 'update') {
        const before = await findSavedEntry<Entry>(owner, list.collection, id);
        if (before) next.before = before;
      }
      await queueChange(owner, {
        kind: list.kind,
        entityId: id,
        entryDate: null,
        payloadVersion: list.payloadVersion,
        merge: (existing) => addStep<Create, Update, Entry>(existing, next),
      });
      return result(await waitingChange(owner, list, id));
    },
  });
}
