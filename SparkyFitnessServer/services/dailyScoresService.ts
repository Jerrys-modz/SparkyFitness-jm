import {
  addDays,
  allDayActivityLoad,
  computeDayStrain,
  daysInRange,
  dayWalkingLoad,
  mainSleepEntry,
  keepMostDetailedSleepEntries,
  LIGHT_WALK_STEPS_PER_MINUTE,
  sessionLoadParts,
  STRAIN_HISTORY_DAYS,
  todayInZone,
  workoutClockWindow,
  type DailyScoresDayPoint,
  type DailyScoresRangeResponse,
  type DailyScoresResponse,
  type HrSample,
  type SleepScorePart,
  type StepsIntervalSample,
  type TimeWindow,
} from '@workspace/shared';
import { log } from '../config/logging.js';
import reportService from './reportService.js';
import reportRepository from '../models/reportRepository.js';
import sleepRepository from '../models/sleepRepository.js';
import { explainSleepScore } from '../models/sleepScoreRepository.js';
import {
  getHealthMetricSamples,
  getWalkingStepsByDay,
} from '../models/genericHealthRepository.js';
import heartRateZoneService from './heartRateZoneService.js';
import { loadUserTimezone } from '../utils/timezoneLoader.js';

/**
 * Daily scores (#3776): Recovery, Strain and Sleep for one day, each 0 to 100
 * against the person's own history. Recovery is the readiness score, Sleep is
 * the stored Sparky sleep score of the day's main sleep, and Strain is worked
 * out here from the day's workouts and all-day heart rate. One part failing
 * leaves that score empty instead of failing the others.
 */

type SleepRowLike = {
  id: string;
  entry_date: string;
  bedtime: string | Date | null;
  duration_in_seconds: number | null;
  time_asleep_in_seconds?: number | null;
  sleep_score?: number | string | null;
  sparky_sleep_score?: number | string | null;
  source?: string | null;
};

const toNumber = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

async function getRecovery(
  userId: string,
  day: string
): Promise<DailyScoresResponse['recovery']> {
  const { readiness } = await reportService.buildFitnessFatigue(userId, day);
  const status =
    readiness.score !== null
      ? 'ok'
      : readiness.learning && readiness.learning.length > 0
        ? 'learning'
        : 'noData';
  return { score: readiness.score, status, readiness };
}

/**
 * All-day heart rate of each day from `startDay` to `endDay`: per day, the
 * provider with the most readings, with workout and sleep samples left out.
 */
async function getAllDayHeartRateByDay(
  userId: string,
  startDay: string,
  endDay: string
): Promise<Map<string, HrSample[]>> {
  const buckets = await getHealthMetricSamples(
    userId,
    userId,
    'heart_rate',
    startDay,
    endDay
  );
  const best = new Map<string, HrSample[]>();
  for (const bucket of buckets) {
    const day = String(bucket.entry_date).slice(0, 10);
    const samples: HrSample[] = [];
    for (const sample of bucket.samples) {
      if (!('bpm' in sample) || typeof sample.bpm !== 'number') continue;
      if (sample.ex || sample.sl) continue;
      samples.push({ t: sample.t, bpm: sample.bpm });
    }
    if (samples.length > (best.get(day)?.length ?? 0)) best.set(day, samples);
  }
  return best;
}

/**
 * Walking steps of each day from `startDay` to `endDay` (the provider that
 * counted the most steps that day, workout samples left out, only intervals
 * fast enough to earn walking load; one SQL aggregate shared with the training
 * load through `getWalkingStepsByDay`), and the days that provider counted any
 * steps on. One provider a day: a phone and a Garmin watch syncing the same
 * walk would otherwise both count it.
 */
async function getAllDayStepsByDay(
  userId: string,
  startDay: string,
  endDay: string
): Promise<{
  byDay: Map<string, StepsIntervalSample[]>;
  daysWithSteps: Set<string>;
}> {
  const days = await getWalkingStepsByDay(
    userId,
    startDay,
    endDay,
    LIGHT_WALK_STEPS_PER_MINUTE
  );
  return {
    byDay: new Map(days.map((row) => [row.day, row.samples])),
    daysWithSteps: new Set(
      days.filter((row) => row.totalSteps > 0).map((row) => row.day)
    ),
  };
}

/**
 * Strain for each day from `start` to `end`. Reads the range plus the 90 days
 * before it once, then scores every day against its own 90-day history, so a
 * month of days costs the same few queries as one.
 */
async function getStrainRange(
  userId: string,
  start: string,
  end: string,
  timezone: string
): Promise<Map<string, DailyScoresResponse['strain']>> {
  const historyStart = addDays(start, -STRAIN_HISTORY_DAYS);
  const [sessions, zones, clocks, heartRateByDay, stepsByDay] =
    await Promise.all([
      reportRepository.getTrainingLoadSessions(userId, historyStart, end),
      heartRateZoneService.resolveZonesForUser(userId),
      // The day before the history too, for workouts that cross midnight.
      reportRepository.getWorkoutClocks(userId, addDays(historyStart, -1), end),
      getAllDayHeartRateByDay(userId, start, end).catch((error) => {
        log('warn', `Could not read all-day heart rate for ${userId}:`, error);
        return new Map<string, HrSample[]>();
      }),
      getAllDayStepsByDay(userId, historyStart, end).catch((error) => {
        log('warn', `Could not read all-day steps for ${userId}:`, error);
        return {
          byDay: new Map<string, StepsIntervalSample[]>(),
          daysWithSteps: new Set<string>(),
        };
      }),
    ]);

  const windows: TimeWindow[] = [];
  for (const clock of clocks) {
    const window = workoutClockWindow(clock, timezone);
    if (window) windows.push(window);
  }

  // Each day's workout load, and its muscular part, from its sessions.
  const workoutByDay = new Map<string, number>();
  const muscularByDay = new Map<string, number>();
  const effortAssumedDays = new Set<string>();
  const sessionDays = new Set<string>();
  for (const session of sessions) {
    const parts = sessionLoadParts(session, zones.floors);
    sessionDays.add(session.day);
    workoutByDay.set(
      session.day,
      (workoutByDay.get(session.day) ?? 0) + parts.load
    );
    muscularByDay.set(
      session.day,
      (muscularByDay.get(session.day) ?? 0) + parts.muscular
    );
    if (parts.muscular > 0 && session.effortAssumed)
      effortAssumedDays.add(session.day);
  }
  // A past day's load for the history: its workouts plus its walking outside
  // them (the same `dayWalkingLoad` the training load counts). Walking only:
  // 90 days of all-day heart rate is too much to read for a reference.
  const historyLoadByDay = new Map(workoutByDay);
  for (const [stepsDay, samples] of stepsByDay.byDay) {
    const walking = dayWalkingLoad(samples, windows);
    if (walking > 0)
      historyLoadByDay.set(
        stepsDay,
        (historyLoadByDay.get(stepsDay) ?? 0) + walking
      );
  }

  const result = new Map<string, DailyScoresResponse['strain']>();
  for (const day of daysInRange(start, end)) {
    const from = addDays(day, -STRAIN_HISTORY_DAYS);
    const history: number[] = [];
    for (const [historyDay, load] of historyLoadByDay) {
      if (historyDay >= from && historyDay < day) history.push(load);
    }
    const heartRate = heartRateByDay.get(day) ?? [];
    const steps = stepsByDay.byDay.get(day) ?? [];
    const allDay = allDayActivityLoad(heartRate, steps, zones.floors, windows);
    const strain = computeDayStrain({
      workoutLoad: workoutByDay.get(day) ?? 0,
      muscularLoad: muscularByDay.get(day) ?? 0,
      allDayLoad: allDay.heartRateLoad,
      walkingLoad: allDay.walkingLoad,
      history,
      hasData:
        sessionDays.has(day) ||
        heartRate.length >= 2 ||
        stepsByDay.daysWithSteps.has(day),
      effortAssumed: effortAssumedDays.has(day),
      briskWalkingMinutes: allDay.briskWalkingMinutes,
      lightWalkingMinutes: allDay.lightWalkingMinutes,
    });
    result.set(day, {
      score: strain.score,
      status: strain.status,
      level: strain.level,
      raw: strain.raw,
      anchor: strain.anchor,
      components: strain.components,
      effortAssumed: strain.effortAssumed,
      briskWalkingMinutes: strain.briskWalkingMinutes,
      lightWalkingMinutes: strain.lightWalkingMinutes,
    });
  }
  return result;
}

async function getStrain(
  userId: string,
  day: string,
  timezone: string
): Promise<DailyScoresResponse['strain']> {
  const strain = (await getStrainRange(userId, day, day, timezone)).get(day);
  if (!strain) throw new Error(`No strain worked out for ${day}`);
  return strain;
}

async function getSleep(
  userId: string,
  day: string
): Promise<DailyScoresResponse['sleep']> {
  const rows = (await sleepRepository.getSleepEntriesByUserIdAndDateRange(
    userId,
    day,
    day
  )) as SleepRowLike[];
  const main = mainSleepOf(rows);
  if (!main) {
    return {
      score: null,
      status: 'noData',
      scoreSource: null,
      sparkyScore: null,
      parts: [],
      needHours: null,
      deviceScore: null,
      source: null,
    };
  }
  const explained = await explainSleepScore(userId, main.id).catch(() => null);
  // Headline the stored `sparky_sleep_score` so the ring agrees with the Sleep
  // report, Compare and coaches; `explained` only supplies the breakdown parts.
  const sparky = toNumber(main.sparky_sleep_score) ?? explained?.score ?? null;
  const device = toNumber(main.sleep_score);
  const deviceScore = device !== null && device > 0 ? device : null;
  // The device's own score is the headline when it gave one.
  const score = deviceScore ?? sparky;
  const parts: SleepScorePart[] = explained?.parts ?? [];
  return {
    score,
    status: score === null ? 'noData' : 'ok',
    parts,
    needHours: explained?.needHours ?? null,
    scoreSource:
      deviceScore !== null ? 'device' : sparky !== null ? 'sparky' : null,
    sparkyScore: sparky,
    deviceScore,
    source: main.source ?? null,
  };
}

/** The day's main sleep among its rows, a night two sources recorded counted once. */
function mainSleepOf(rows: SleepRowLike[]): SleepRowLike | null {
  return mainSleepEntry(
    keepMostDetailedSleepEntries(
      rows as unknown as Parameters<typeof keepMostDetailedSleepEntries>[0]
    ) as unknown as Parameters<typeof mainSleepEntry>[0]
  ) as unknown as SleepRowLike | null;
}

/** The headline sleep score of a night: the device's own, else Sparky's stored one. */
function headlineSleepScore(main: SleepRowLike): DailyScoresDayPoint['sleep'] {
  const device = toNumber(main.sleep_score);
  if (device !== null && device > 0)
    return { score: device, scoreSource: 'device' };
  const sparky = toNumber(main.sparky_sleep_score);
  return sparky !== null
    ? { score: sparky, scoreSource: 'sparky' }
    : { score: null, scoreSource: null };
}

/** Each day's headline sleep score from `start` to `end`, from one read of the stored nights. */
async function getSleepRange(
  userId: string,
  start: string,
  end: string
): Promise<Map<string, DailyScoresDayPoint['sleep']>> {
  const rows = (await sleepRepository.getSleepEntriesByUserIdAndDateRange(
    userId,
    start,
    end
  )) as SleepRowLike[];
  const byDay = new Map<string, SleepRowLike[]>();
  for (const row of rows) {
    const day = String(row.entry_date).slice(0, 10);
    byDay.set(day, [...(byDay.get(day) ?? []), row]);
  }
  const result = new Map<string, DailyScoresDayPoint['sleep']>();
  for (const [day, dayRows] of byDay) {
    const main = mainSleepOf(dayRows);
    if (main) result.set(day, headlineSleepScore(main));
  }
  return result;
}

/** How many days of Recovery are worked out at once for a range. */
const RECOVERY_RANGE_CONCURRENCY = 4;

/**
 * Recovery for each day. Readiness is worked out for one day at a time (its
 * own week of nights against the 60 before it), so this runs that per day, a
 * few at a time.
 */
async function getRecoveryRange(
  userId: string,
  days: string[]
): Promise<Map<string, DailyScoresDayPoint['recovery']>> {
  const result = new Map<string, DailyScoresDayPoint['recovery']>();
  const queue = [...days];
  const worker = async () => {
    for (let day = queue.shift(); day; day = queue.shift()) {
      const recovery = await settle(
        `recovery ${day}`,
        userId,
        () => getRecovery(userId, day),
        null
      );
      if (recovery)
        result.set(day, { score: recovery.score, status: recovery.status });
    }
  };
  await Promise.all(
    Array.from(
      { length: Math.min(RECOVERY_RANGE_CONCURRENCY, days.length) },
      worker
    )
  );
  return result;
}

async function settle<T>(
  label: string,
  userId: string,
  work: () => Promise<T>,
  fallback: T
): Promise<T> {
  try {
    return await work();
  } catch (error) {
    log('warn', `Daily scores: ${label} failed for user ${userId}:`, error);
    return fallback;
  }
}

async function getDailyScores(
  userId: string,
  date?: string
): Promise<DailyScoresResponse> {
  const timezone = await loadUserTimezone(userId);
  const day = date ?? todayInZone(timezone);
  const [recovery, strain, sleep] = await Promise.all([
    settle('recovery', userId, () => getRecovery(userId, day), {
      score: null,
      status: 'noData' as const,
      readiness: {
        score: null,
        level: 'noData' as const,
        factors: {},
        weakest: null,
      },
    }),
    settle('strain', userId, () => getStrain(userId, day, timezone), {
      score: null,
      status: 'noData' as const,
      level: 'noData' as const,
      raw: 0,
      anchor: 0,
      components: { cardio: 0, muscular: 0, allDay: 0 },
      effortAssumed: false,
    }),
    settle('sleep', userId, () => getSleep(userId, day), {
      score: null,
      status: 'noData' as const,
      scoreSource: null,
      sparkyScore: null,
      parts: [],
      needHours: null,
      deviceScore: null,
      source: null,
    }),
  ]);
  return { date: day, recovery, strain, sleep };
}

/**
 * The headline Recovery, Strain and Sleep scores for each day from `start` to
 * `end` (at most `DAILY_SCORES_RANGE_MAX_DAYS`), for the trend charts. A part
 * that fails leaves its scores empty, as for one day.
 */
async function getDailyScoresRange(
  userId: string,
  start: string,
  end: string
): Promise<DailyScoresRangeResponse> {
  const timezone = await loadUserTimezone(userId);
  const days = daysInRange(start, end);
  const [recovery, strain, sleep] = await Promise.all([
    getRecoveryRange(userId, days),
    settle(
      'strain range',
      userId,
      () => getStrainRange(userId, start, end, timezone),
      new Map<string, DailyScoresResponse['strain']>()
    ),
    settle(
      'sleep range',
      userId,
      () => getSleepRange(userId, start, end),
      new Map<string, DailyScoresDayPoint['sleep']>()
    ),
  ]);
  return {
    start,
    end,
    days: days.map((date) => {
      const dayStrain = strain.get(date);
      return {
        date,
        recovery: recovery.get(date) ?? { score: null, status: 'noData' },
        strain: dayStrain
          ? { score: dayStrain.score, status: dayStrain.status }
          : { score: null, status: 'noData' },
        sleep: sleep.get(date) ?? { score: null, scoreSource: null },
      };
    }),
  };
}

export { getDailyScores, getDailyScoresRange };
export default { getDailyScores, getDailyScoresRange };
