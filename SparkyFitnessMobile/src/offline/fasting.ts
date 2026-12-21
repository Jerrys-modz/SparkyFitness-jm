import {
  endFast,
  fetchCurrentFast,
  fetchFastingHistory,
  fetchFastingPreferences,
  fetchFastingStats,
  startFast,
  type EndFastParams,
  type StartFastParams,
} from '../services/api/fastingApi';
import type { ServerConfig } from '../services/storage';
import type {
  FastingLog,
  FastingPreferences,
  FastingStats,
} from '../types/fasting';
import { newUuid } from '../utils/ids';
import { accountGeneration } from './accountGeneration';
import { cachedRead } from './cachedRead';
import { getCacheRow, listCacheRows, putCacheRows } from './cacheStore';
import { CACHE_COLLECTIONS, SINGLE_DOCUMENT_KEY } from './collections';
import type { OutboxRow } from './types';
import {
  allRowsOfKind,
  currentOwner,
  queueChange,
  sendOrQueue,
  withWaitingChanges,
  type WorkOwner,
} from './waitingWork';
import { withOfflineFallback } from './withOfflineFallback';
import { writeCacheDocument } from './writeThrough';

/** A fast started on the phone; its id is the `client_id` sent with it. */
export const FAST_START = 'fast.start';
export const FAST_START_VERSION = 1;
export type FastStartPayload = Pick<
  StartFastParams,
  'startTime' | 'targetEndTime' | 'fastingType'
>;

/** A fast ended on the phone. */
export const FAST_END = 'fast.end';
export const FAST_END_VERSION = 1;
export interface FastEndPayload extends Pick<
  EndFastParams,
  'startTime' | 'endTime' | 'outcome'
> {
  /** How the fast was started, when that was on this phone too. */
  start: FastStartPayload | null;
}

const KINDS = [FAST_START, FAST_END] as const;

/** Every change to a fast waits its turn: there is one fast at a time. */
const LANE = 'fast';

function startedFast(id: string, start: FastStartPayload): FastingLog {
  return {
    id,
    user_id: '',
    client_id: id,
    start_time: start.startTime,
    end_time: null,
    target_end_time: start.targetEndTime,
    duration_minutes: null,
    fasting_type: start.fastingType,
    status: 'ACTIVE',
    created_at: start.startTime,
    updated_at: start.startTime,
  };
}

function endedFast(
  id: string,
  end: Pick<FastEndPayload, 'startTime' | 'endTime' | 'outcome'>,
  known: FastingLog | null
): FastingLog {
  const minutes =
    (new Date(end.endTime).getTime() - new Date(end.startTime).getTime()) /
    60_000;
  return {
    id,
    user_id: '',
    target_end_time: null,
    fasting_type: null,
    created_at: end.startTime,
    updated_at: end.endTime,
    ...known,
    ...end.outcome,
    start_time: end.startTime,
    end_time: end.endTime,
    duration_minutes: Math.max(0, Math.round(minutes)),
    status: 'COMPLETED',
  };
}

const isFast = (fast: FastingLog, id: string): boolean =>
  fast.id === id || fast.client_id === id;

/** The fast in progress once the waiting starts and ends are counted in. */
function applyToCurrent(
  fast: FastingLog | null,
  rows: readonly OutboxRow[]
): FastingLog | null {
  let current = fast;
  for (const row of rows) {
    if (row.kind === FAST_START) {
      // Already there when the server took it and only the answer was lost.
      if (!current || !isFast(current, row.entityId)) {
        current = startedFast(row.entityId, row.payload as FastStartPayload);
      }
    } else if (current && isFast(current, row.entityId)) {
      current = null;
    }
  }
  return current;
}

/**
 * An eating window between fasts is worked out by the server from the time of
 * the answer: the saved one is over once its end has passed.
 */
function stillCurrent(fast: FastingLog | null): FastingLog | null {
  if (!fast?.is_eating_window) return fast;
  const end = fast.target_end_time
    ? new Date(fast.target_end_time).getTime()
    : NaN;
  return end > Date.now() ? fast : null;
}

/** The fast in progress, with what is still waiting to upload. */
export function readCurrentFast(): Promise<FastingLog | null> {
  return withWaitingChanges(
    KINDS,
    async () => {
      // "No fast" is an answer too, so it is kept inside a document.
      const document = await withOfflineFallback<{ fast: FastingLog | null }>({
        fetch: async () => ({ fast: await fetchCurrentFast() }),
        store: (db, serverConfigId, value) =>
          putCacheRows(db, serverConfigId, CACHE_COLLECTIONS.currentFast, [
            { key: SINGLE_DOCUMENT_KEY, payload: value },
          ]),
        read: async (db, serverConfigId) => {
          const row = await getCacheRow(
            db,
            serverConfigId,
            CACHE_COLLECTIONS.currentFast,
            SINGLE_DOCUMENT_KEY
          );
          if (!row) return null;
          const saved = row.payload as { fast: FastingLog | null };
          return { fast: stillCurrent(saved.fast) };
        },
      });
      return document.fast;
    },
    (fast, rows) => applyToCurrent(fast, rows)
  );
}

/** Past fasts, newest first, with those ended on the phone on top. */
export function readFastingHistory(
  limit: number,
  offset: number
): Promise<FastingLog[]> {
  return withWaitingChanges<FastingLog[]>(
    [FAST_END],
    () =>
      withOfflineFallback<FastingLog[]>({
        fetch: () => fetchFastingHistory({ limit, offset }),
        store: async (db, serverConfigId, value) => {
          if (offset !== 0) return;
          await putCacheRows(
            db,
            serverConfigId,
            CACHE_COLLECTIONS.fastingHistory,
            [{ key: String(limit), payload: value }]
          );
        },
        read: async (db, serverConfigId) => {
          const lists = await listCacheRows(
            db,
            serverConfigId,
            CACHE_COLLECTIONS.fastingHistory
          );
          // The newest list; of those kept at the same time, the longest.
          const best = lists.sort(
            (a, b) => b.fetchedAt - a.fetchedAt || Number(b.key) - Number(a.key)
          );
          const longEnough = best.find(
            (list) => Number(list.key) >= offset + limit
          );
          const chosen = longEnough ?? best[0];
          return chosen
            ? (chosen.payload as FastingLog[]).slice(offset, offset + limit)
            : null;
        },
      }),
    (history, rows) => {
      if (offset !== 0) return history;
      const ended = rows
        .map((row) => {
          const payload = row.payload as FastEndPayload;
          return endedFast(
            row.entityId,
            payload,
            payload.start ? startedFast(row.entityId, payload.start) : null
          );
        })
        .reverse();
      const rest = history.filter(
        (fast) => !ended.some((own) => isFast(fast, own.id))
      );
      return [...ended, ...rest].slice(0, limit);
    }
  );
}

export function readFastingPreferences(): Promise<FastingPreferences> {
  return cachedRead(
    CACHE_COLLECTIONS.fastingPreferences,
    SINGLE_DOCUMENT_KEY,
    fetchFastingPreferences
  );
}

export function readFastingStats(): Promise<FastingStats> {
  return cachedRead(
    CACHE_COLLECTIONS.fastingStats,
    SINGLE_DOCUMENT_KEY,
    fetchFastingStats
  );
}

function keepCurrentFast(
  startedUnder: number,
  fast: FastingLog | null
): Promise<void> {
  return writeCacheDocument(
    startedUnder,
    CACHE_COLLECTIONS.currentFast,
    SINGLE_DOCUMENT_KEY,
    { fast }
  );
}

/** Starts a fast on the server; a repeat with the same id finds the first. */
export async function startFastOnServer(
  id: string,
  start: FastStartPayload,
  startedUnder: number,
  serverConfig?: ServerConfig
): Promise<FastingLog> {
  const fast = await startFast({ ...start, clientId: id, serverConfig });
  if (fast.status !== 'COMPLETED') await keepCurrentFast(startedUnder, fast);
  return fast;
}

/**
 * Ends a fast on the server. One started on this phone is known there by an id
 * of the server's own, which starting it again (the same `client_id`) answers.
 */
export async function endFastOnServer(
  id: string,
  { startTime, endTime, outcome, start }: FastEndPayload,
  startedUnder: number,
  serverConfig?: ServerConfig
): Promise<FastingLog> {
  let serverId = id;
  if (start) {
    const fast = await startFast({ ...start, clientId: id, serverConfig });
    // An earlier upload of this end got through and only its answer was lost.
    if (fast.status === 'COMPLETED') {
      await keepCurrentFast(startedUnder, null);
      return fast;
    }
    serverId = fast.id;
  }
  const ended = await endFast({
    id: serverId,
    startTime,
    endTime,
    outcome,
    serverConfig,
  });
  await keepCurrentFast(startedUnder, null);
  return ended;
}

/** Starts a fast, on the phone while there is no connection. */
export function saveFastStart(start: FastStartPayload): Promise<FastingLog> {
  const startedUnder = accountGeneration();
  const id = newUuid();
  return sendOrQueue<FastingLog>({
    lane: LANE,
    kinds: KINDS,
    // The server knows the fast by the id it was started with.
    repeatSafe: true,
    send: (serverConfig) =>
      startFastOnServer(id, start, startedUnder, serverConfig),
    queue: async (owner) => {
      await queueChange(owner, {
        kind: FAST_START,
        entityId: id,
        entryDate: null,
        payloadVersion: FAST_START_VERSION,
        merge: () => start,
      });
      return startedFast(id, start);
    },
  });
}

/** How this phone started a fast, when it did and the server's id is not used. */
async function startOf(
  owner: WorkOwner,
  id: string
): Promise<FastStartPayload | null> {
  const row = (await allRowsOfKind(owner, FAST_START)).find(
    (candidate) => candidate.entityId === id
  );
  return row ? (row.payload as FastStartPayload) : null;
}

/** Ends a fast, on the phone while there is no connection. */
export function saveFastEnd({
  id,
  ...end
}: Pick<
  EndFastParams,
  'id' | 'startTime' | 'endTime' | 'outcome'
>): Promise<FastingLog> {
  const startedUnder = accountGeneration();
  return sendOrQueue<FastingLog>({
    lane: LANE,
    kinds: KINDS,
    // The server ends a fast once: a repeat finds it ended.
    repeatSafe: true,
    send: async (serverConfig) => {
      // The screen may still hold the id the phone gave a fast whose start has
      // been uploaded since.
      const start = await localStart(startedUnder, id);
      return endFastOnServer(id, { ...end, start }, startedUnder, serverConfig);
    },
    queue: async (owner) => {
      const start = await startOf(owner, id);
      await queueChange(owner, {
        kind: FAST_END,
        entityId: id,
        entryDate: null,
        payloadVersion: FAST_END_VERSION,
        merge: () => ({ ...end, start }) satisfies FastEndPayload,
      });
      return endedFast(id, end, start ? startedFast(id, start) : null);
    },
  });
}

async function localStart(
  startedUnder: number,
  id: string
): Promise<FastStartPayload | null> {
  const owner = await currentOwner(startedUnder);
  if (!owner) return null;
  return startOf(owner, id).catch(() => null);
}
