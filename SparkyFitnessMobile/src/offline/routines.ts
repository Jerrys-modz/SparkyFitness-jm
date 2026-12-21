import {
  isRoutineDueOn,
  type RoutineItem,
  type RoutinesResponse,
} from '@workspace/shared';
import {
  fetchRoutinesForDay,
  setRoutineDone,
} from '../services/api/routinesApi';
import type { ServerConfig } from '../services/storage';
import { addDays } from '../utils/dateUtils';
import { serverMayBeDown } from '../utils/serverErrors';
import { accountGeneration } from './accountGeneration';
import { CACHE_COLLECTIONS } from './collections';
import type { OutboxRow } from './types';
import {
  currentOwner,
  queueChange,
  savedDaysUpTo,
  sendOrQueue,
  waitingRows,
} from './waitingWork';

/** A routine ticked or unticked for a day, waiting for the server. */
export const ROUTINE_TICK = 'routine.tick';
export const ROUTINE_TICK_VERSION = 1;

export interface RoutineTickPayload {
  routineId: string;
  date: string;
  done: boolean;
}

/** How far past the newest saved day the phone works out what is due. */
const MAX_DAYS_AHEAD = 60;

/** A routine after it was ticked or unticked, with the streak that follows. */
export function tickRoutine(routine: RoutineItem, done: boolean): RoutineItem {
  const wasDone = routine.done === true;
  let streak = routine.streak;
  if (done && !wasDone) {
    streak = routine.streak + (routine.due ? 1 : 0);
  } else if (!done && wasDone && routine.due) {
    // A day the routine is not due never counted in the streak.
    streak = Math.max(0, routine.streak - 1);
  }
  return { ...routine, done, streak };
}

function applyTicks(
  day: RoutinesResponse,
  ticks: readonly RoutineTickPayload[]
): RoutinesResponse {
  const own = new Map(
    ticks
      .filter((tick) => tick.date === day.date)
      .map((tick) => [tick.routineId, tick.done])
  );
  if (own.size === 0) return day;
  return {
    ...day,
    routines: day.routines.map((routine) => {
      const done = own.get(routine.id);
      return done === undefined ? routine : tickRoutine(routine, done);
    }),
  };
}

/** The day after `day`: due by its schedule, not done, the streak carried on. */
function nextDay(day: RoutinesResponse): RoutinesResponse {
  const date = addDays(day.date, 1);
  return {
    date,
    routines: day.routines.map((routine) => ({
      ...routine,
      due: isRoutineDueOn({ ...routine, is_routine: true }, date),
      done: null,
      streak: routine.due && routine.done !== true ? 0 : routine.streak,
    })),
  };
}

/**
 * A day's routines from what the phone holds: the saved days and the ticks
 * still waiting. A tick on an earlier day changes the streak of the ones after
 * it, and a day the phone was never online on follows from the newest saved
 * one, so the days are walked in order. Null when nothing saved leads there.
 */
export function routinesFromSaved(
  savedDays: readonly RoutinesResponse[],
  ticks: readonly RoutineTickPayload[],
  date: string
): RoutinesResponse | null {
  const saved = new Map(savedDays.map((day) => [day.date, day]));
  const days = [...saved.keys()].filter((day) => day <= date).sort();
  const newest = days.at(-1);
  if (!newest || newest < addDays(date, -MAX_DAYS_AHEAD)) return null;
  // The earliest saved day with a tick on it, or the newest one when none has.
  const start =
    days.find((day) => ticks.some((tick) => tick.date === day)) ?? newest;

  let day = applyTicks(saved.get(start) as RoutinesResponse, ticks);
  while (day.date < date) {
    const next = nextDay(day);
    const known = saved.get(next.date);
    // What was already done on a saved day stays done.
    const doneBefore: RoutineTickPayload[] = (known?.routines ?? [])
      .filter((routine) => routine.done === true)
      .map((routine) => ({
        routineId: routine.id,
        date: next.date,
        done: true,
      }));
    day = applyTicks(applyTicks(next, doneBefore), ticks);
  }
  return day;
}

const toTick = (row: OutboxRow): RoutineTickPayload =>
  row.payload as RoutineTickPayload;

/** A day's routines, with the ticks that are still waiting to upload. */
export async function readRoutinesForDay(
  date: string
): Promise<RoutinesResponse> {
  const startedUnder = accountGeneration();
  let answer: RoutinesResponse | null = null;
  let failure: unknown = null;
  try {
    answer = await fetchRoutinesForDay(date);
  } catch (error) {
    if (!serverMayBeDown(error)) throw error;
    failure = error;
  }
  const owner = await currentOwner(startedUnder);
  if (owner) {
    try {
      const ticks = (await waitingRows(owner, [ROUTINE_TICK]))
        .map(toTick)
        .filter((tick) => tick.date <= date);
      if (answer && ticks.length === 0) return answer;
      const saved = await savedDaysUpTo(
        owner.db,
        owner.serverConfig.id,
        CACHE_COLLECTIONS.routines,
        date
      );
      const day = routinesFromSaved(
        saved.map((doc) => doc.payload as RoutinesResponse),
        ticks,
        date
      );
      if (day) return day;
      if (answer) return applyTicks(answer, ticks);
    } catch {
      // Without the saved copy the server's answer, or its failure, stands.
    }
  }
  if (answer) return answer;
  throw failure;
}

/**
 * Ticks or unticks a routine, on the phone while there is no connection.
 * `serverConfig` is the server on screen when the tick was made: when another
 * one became active since, the tick is only sent there, never queued here.
 */
export function saveRoutineTick(
  tick: RoutineTickPayload,
  serverConfig: ServerConfig
): Promise<void> {
  const { routineId, date, done } = tick;
  const entityId = `${routineId}|${date}`;
  return sendOrQueue<void>({
    lane: `routine|${entityId}`,
    kinds: [ROUTINE_TICK],
    waitsBehind: (row) => row.entityId === entityId,
    replaces: { kind: ROUTINE_TICK, entityId },
    // Done stays done, however often it is said.
    repeatSafe: true,
    send: async () => {
      await setRoutineDone(routineId, date, done, serverConfig);
    },
    queue: async (owner) => {
      if (owner.serverConfig.id !== serverConfig.id) {
        throw new Error('The server changed before the tick was saved');
      }
      await queueChange(owner, {
        kind: ROUTINE_TICK,
        entityId,
        entryDate: date,
        payloadVersion: ROUTINE_TICK_VERSION,
        merge: () => ({ routineId, date, done }),
      });
    },
  });
}
