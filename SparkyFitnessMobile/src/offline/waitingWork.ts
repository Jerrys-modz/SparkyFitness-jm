import { addLog } from '../services/LogService';
import {
  getActiveServerConfig,
  getActiveServerConfigId,
  type ServerConfig,
} from '../services/storage';
import { addDays } from '../utils/dateUtils';
import { newUuid } from '../utils/ids';
import { serverMayBeDown } from '../utils/serverErrors';
import { accountGeneration, savedCopyReadable } from './accountGeneration';
import {
  getCacheRow,
  listCacheRows,
  putCacheRows,
  type CachedDocument,
} from './cacheStore';
import {
  isServerKnownUnreachable,
  notifyOfflineFallbackUsed,
} from './connection';
import { getOfflineDb } from './db';
import { notifyOutboxChanged } from './events';
import {
  deleteUnconfirmedRow,
  enqueueOutbox,
  isOwnedBy,
  listOutboxByKind,
  listUnconfirmedOutbox,
} from './outbox';
import { queueAfterConnectionFailure } from './queueAfterFailure';
import { drainOutbox, signedInUserId } from './syncEngine';
import type { OfflineDb, OutboxRow } from './types';
import { withOfflineFallback } from './withOfflineFallback';

/** Whose work is being saved: the signed-in person on the active server. */
export interface WorkOwner {
  db: OfflineDb;
  serverConfig: ServerConfig;
  userId: string;
  /** `accountGeneration()` from when the person asked for the change. */
  startedUnder: number;
}

/**
 * The person changes are kept for, or null when that is not known (no server,
 * nobody signed in, an account switch in progress, an unreadable file). A
 * change is then only sent, never queued: a row nobody owns would go up under
 * whoever signs in next.
 */
export async function currentOwner(
  startedUnder: number = accountGeneration()
): Promise<WorkOwner | null> {
  try {
    if (!(await savedCopyReadable())) return null;
    const serverConfig = await getActiveServerConfig();
    if (!serverConfig) return null;
    const db = await getOfflineDb();
    const userId = await signedInUserId(db, serverConfig.id);
    if (userId == null || accountGeneration() !== startedUnder) return null;
    return { db, serverConfig, userId, startedUnder };
  } catch {
    return null;
  }
}

/**
 * This person's uploads of the given kinds that the server is still expected
 * to take, oldest first. One it refused is left out: it is listed under
 * Offline and sync, and showing it as saved would be wrong.
 */
export async function waitingRows(
  owner: WorkOwner,
  kinds: readonly string[]
): Promise<OutboxRow[]> {
  const rows = await listUnconfirmedOutbox(owner.db, owner.serverConfig.id);
  return rows.filter(
    (row) =>
      kinds.includes(row.kind) &&
      row.status !== 'failed' &&
      isOwnedBy(row, owner.userId)
  );
}

/** Every upload of one kind by this person, confirmed ones included. */
export async function allRowsOfKind(
  owner: WorkOwner,
  kind: string
): Promise<OutboxRow[]> {
  const rows = await listOutboxByKind(owner.db, owner.serverConfig.id, kind);
  return rows.filter((row) => isOwnedBy(row, owner.userId));
}

/**
 * An answer (from the server or the phone's saved copy) with the person's
 * waiting changes on top. The server's own answer needs them too: right after
 * the connection comes back it does not have them yet.
 */
export async function withWaitingChanges<T>(
  kinds: readonly string[],
  answer: () => Promise<T>,
  apply: (value: T, rows: OutboxRow[], owner: WorkOwner) => T | Promise<T>
): Promise<T> {
  const startedUnder = accountGeneration();
  const value = await answer();
  const owner = await currentOwner(startedUnder);
  if (!owner) return value;
  try {
    const rows = await waitingRows(owner, kinds);
    return rows.length === 0 ? value : await apply(value, rows, owner);
  } catch {
    return value;
  }
}

/**
 * A document kept per calendar day. With no connection, a day later than the
 * newest one kept answers `empty`: the phone was not online on it, so all it
 * holds is what is waiting on the phone. An older day that was never kept has
 * no answer, and the request's own failure is reported.
 */
export function dayRead<T>(options: {
  collection: string;
  date: string;
  empty: T;
  fetch: () => Promise<T>;
  /** False for an answer that is not to be kept. */
  keep?: (value: T) => boolean;
}): Promise<T> {
  const { collection, date, empty, fetch, keep } = options;
  return withOfflineFallback<T>({
    fetch,
    store: async (db, serverConfigId, value) => {
      if (keep && !keep(value)) return;
      await putCacheRows(db, serverConfigId, collection, [
        { key: date, payload: value },
      ]);
    },
    read: async (db, serverConfigId) => {
      const row = await getCacheRow(db, serverConfigId, collection, date);
      if (row) return row.payload as T;
      const newest = await newestKey(db, serverConfigId, collection);
      return newest !== null && date > newest ? empty : null;
    },
  });
}

/** The latest day a per-day collection holds, or null when it is empty. */
export async function newestKey(
  db: OfflineDb,
  serverConfigId: string,
  collection: string
): Promise<string | null> {
  const row = await db.first<{ newest: string | null }>(
    `SELECT MAX(key) AS newest FROM cache
     WHERE server_config_id = ? AND collection = ?`,
    [serverConfigId, collection]
  );
  return row?.newest ?? null;
}

/** The saved documents of a per-day collection up to `date`, oldest first. */
export async function savedDaysUpTo(
  db: OfflineDb,
  serverConfigId: string,
  collection: string,
  date: string
): Promise<CachedDocument[]> {
  const rows = await listCacheRows(db, serverConfigId, collection);
  return rows
    .filter((row) => row.key <= date)
    .sort((a, b) => a.key.localeCompare(b.key));
}

/** Every calendar day from `from` to `to`, both included. */
export function daysBetween(from: string, to: string): string[] {
  const days: string[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) days.push(day);
  return days;
}

/**
 * The entries of several kept days as one list, or null when one of them was
 * never kept. A day later than the newest kept one holds nothing, as in
 * `dayRead`.
 */
export async function savedDaysBetween<Entry>(
  db: OfflineDb,
  serverConfigId: string,
  collection: string,
  days: readonly string[]
): Promise<Entry[] | null> {
  const saved = new Map(
    (await listCacheRows(db, serverConfigId, collection)).map((row) => [
      row.key,
      row.payload as Entry[],
    ])
  );
  const newest = [...saved.keys()].sort().at(-1);
  if (!newest) return null;
  const entries: Entry[] = [];
  for (const day of days) {
    const own = saved.get(day);
    if (!own && day <= newest) return null;
    entries.push(...(own ?? []));
  }
  return entries;
}

/**
 * Changes the phone's saved copy of a document after the server took a
 * change, so an offline read does not bring the older value back. Skipped
 * when there is no copy or the account changed since; never throws.
 */
export async function changeSavedDocument<T>(
  startedUnder: number,
  collection: string,
  key: string,
  change: (saved: T) => T
): Promise<void> {
  try {
    if (!(await savedCopyReadable())) return;
    const serverConfigId = await getActiveServerConfigId();
    if (!serverConfigId) return;
    const db = await getOfflineDb();
    await db.transaction(async (tx) => {
      const row = await getCacheRow(tx, serverConfigId, collection, key);
      if (!row || accountGeneration() !== startedUnder) return;
      await putCacheRows(tx, serverConfigId, collection, [
        { key, payload: change(row.payload as T) },
      ]);
    });
  } catch {
    // The next successful read replaces the copy.
  }
}

/** The one unconfirmed row about an entity, or null. */
async function existingRow(
  owner: WorkOwner,
  kind: string,
  entityId: string
): Promise<OutboxRow | null> {
  const rows = await listUnconfirmedOutbox(owner.db, owner.serverConfig.id);
  return (
    rows.find(
      (row) =>
        row.kind === kind &&
        row.entityId === entityId &&
        isOwnedBy(row, owner.userId)
    ) ?? null
  );
}

/** Whether an earlier upload of this row may have reached the server. */
export function mayHaveBeenSent(row: OutboxRow): boolean {
  return row.status === 'sending' || row.attempts > 0;
}

/**
 * Queues a change on top of the one already waiting for the same thing:
 * `merge` gets that row (null when there is none, or it was refused)
 * and answers the payload to keep, or null to drop the row because nothing is
 * left to send. One transaction, so an upload cannot take the row between the
 * look and the write.
 */
export async function queueChange(
  owner: WorkOwner,
  item: {
    kind: string;
    entityId: string;
    entryDate: string | null;
    payloadVersion: number;
    merge: (existing: OutboxRow | null) => unknown;
  }
): Promise<void> {
  await owner.db.transaction(async (tx) => {
    const existing = await existingRow(
      { ...owner, db: tx },
      item.kind,
      item.entityId
    );
    // What the server refused is not carried into the new change: it would
    // only be refused again.
    const payload = item.merge(existing?.status === 'failed' ? null : existing);
    if (accountGeneration() !== owner.startedUnder) {
      throw new Error('The account changed before the change was saved');
    }
    if (payload === null) {
      if (existing) {
        await tx.run(`DELETE FROM outbox WHERE id = ?`, [existing.id]);
      }
      return;
    }
    await enqueueOutbox(tx, {
      id: newUuid(),
      serverConfigId: owner.serverConfig.id,
      userId: owner.userId,
      kind: item.kind,
      entityId: item.entityId,
      entryDate: item.entryDate,
      payload,
      payloadVersion: item.payloadVersion,
    });
  });
  notifyOutboxChanged();
}

/** Changes about one thing run one after another, in the order they were made. */
const lanes = new Map<string, Promise<unknown>>();

function inLane<T>(lane: string, task: () => Promise<T>): Promise<T> {
  const next = (lanes.get(lane) ?? Promise.resolve()).then(task, task);
  const settled = next.then(
    () => undefined,
    () => undefined
  );
  lanes.set(lane, settled);
  void settled.then(() => {
    if (lanes.get(lane) === settled) lanes.delete(lane);
  });
  return next;
}

export interface SendOrQueue<T> {
  /** What the change is about; changes to the same thing never overlap. */
  lane: string;
  /** Kinds of the rows this change has to wait behind. */
  kinds: readonly string[];
  /** Which of those rows; all of them when left out. */
  waitsBehind?: (row: OutboxRow) => boolean;
  send: (serverConfig: ServerConfig | undefined) => Promise<T>;
  /**
   * Keeps the change on the phone and answers what the screen should show.
   * `tried` is true when a request already went out without an answer.
   */
  queue: (owner: WorkOwner, tried: boolean) => Promise<T>;
  /**
   * True for a change that does no harm when the server gets it twice. Only
   * then is it kept after a timeout, which the server may have processed.
   */
  repeatSafe: boolean;
  /**
   * The row this change stands in for. One the server refused earlier goes
   * once the change is saved, so Try again cannot bring the older value back.
   */
  replaces?: { kind: string; entityId: string };
}

async function dropRefused(
  owner: WorkOwner,
  { kind, entityId }: { kind: string; entityId: string }
): Promise<void> {
  try {
    const row = await existingRow(owner, kind, entityId);
    if (row?.status !== 'failed') return;
    await deleteUnconfirmedRow(owner.db, row.id, undefined, row.updatedAt);
    notifyOutboxChanged();
  } catch {
    // It stays listed under Offline and sync, where it can be looked at.
  }
}

/**
 * Sends a change to the server, or keeps it on the phone when the server
 * cannot be reached. A change to something that already has one waiting is
 * queued behind it, so the older one cannot arrive last.
 */
export function sendOrQueue<T>(options: SendOrQueue<T>): Promise<T> {
  const startedUnder = accountGeneration();
  return inLane(options.lane, async () => {
    if (accountGeneration() !== startedUnder) {
      throw new Error('The account changed before the change was sent');
    }
    const owner = await currentOwner(startedUnder);
    if (!owner) return options.send(undefined);

    const behind = await waitingRows(owner, options.kinds)
      .then((rows) => rows.some(options.waitsBehind ?? (() => true)))
      .catch(() => false);
    if (behind || isServerKnownUnreachable()) {
      const kept = await options.queue(owner, false);
      // While the server is away nothing is sent: the (throttled) connection
      // check notices it coming back, and that starts the upload.
      if (isServerKnownUnreachable()) notifyOfflineFallbackUsed();
      else void drainOutbox('saved');
      return kept;
    }

    try {
      const sent = await options.send(owner.serverConfig);
      if (options.replaces) await dropRefused(owner, options.replaces);
      return sent;
    } catch (error) {
      const kept: T[] = [];
      const queue = async (): Promise<boolean> => {
        try {
          kept.push(await options.queue(owner, true));
          return true;
        } catch (queueError) {
          addLog(`[Offline] Could not keep a change: ${queueError}`, 'ERROR');
          return false;
        }
      };
      if (options.repeatSafe) {
        if (accountGeneration() === startedUnder && serverMayBeDown(error)) {
          await queue();
        }
      } else {
        await queueAfterConnectionFailure(error, queue, startedUnder);
      }
      if (kept.length === 0) throw error;
      notifyOfflineFallbackUsed();
      return kept[0];
    }
  });
}
