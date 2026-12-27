import {
  addDays,
  computeHealthAge,
  HEALTH_AGE_WINDOWS,
  todayInZone,
  weekStartOf,
  type HealthAgeData,
  type HealthAgeDayValue,
  type HealthAgeResponse,
  type HealthAgeSex,
} from '@workspace/shared';
import {
  getHealthAgeRows,
  type HealthAgeRows,
} from '../models/healthAgeRepository.js';
import userRepository from '../models/userRepository.js';
import { loadFirstDayOfWeek } from '../utils/firstDayOfWeek.js';
import { loadUserTimezone } from '../utils/timezoneLoader.js';

const MINUTES_PER_DAY = 1440;

/**
 * Apple's exercise time arrives in HealthKit's preferred unit (minutes) under
 * a category labelled "seconds". A figure longer than a day can only be seconds.
 */
const appleMinutes = (value: number): number =>
  value > MINUTES_PER_DAY ? value / 60 : value;

/**
 * One exercise figure a day: device intensity minutes, else Apple's exercise
 * time. With neither anywhere in `from`..`to`, logged workout time, where a day
 * counts as zero only if it has steps.
 */
export function resolveExerciseMinutes(
  rows: Pick<
    HealthAgeRows,
    'steps' | 'intensityMinutes' | 'appleExercise' | 'workoutMinutes'
  >,
  from: string,
  to: string
): { series: HealthAgeDayValue[]; fromWorkouts: boolean } {
  const within = (d: HealthAgeDayValue) => d.day >= from && d.day <= to;
  const device = new Map<string, number>();
  for (const d of rows.appleExercise.filter(within)) {
    device.set(d.day, appleMinutes(d.value));
  }
  for (const d of rows.intensityMinutes.filter(within)) {
    device.set(d.day, d.value);
  }
  if (device.size > 0) {
    return {
      series: [...device].map(([day, value]) => ({ day, value })),
      fromWorkouts: false,
    };
  }
  const workouts = new Map(
    rows.workoutMinutes.filter(within).map((d) => [d.day, d.value])
  );
  // No workout ever logged in the window is missing data, not zero exercise.
  if (workouts.size === 0) return { series: [], fromWorkouts: false };
  for (const d of rows.steps.filter(within)) {
    if (!workouts.has(d.day)) workouts.set(d.day, 0);
  }
  return {
    series: [...workouts].map(([day, value]) => ({ day, value })),
    fromWorkouts: true,
  };
}

/** The pure part: every week's figure from one read of the rows. */
export function buildHealthAge(input: {
  rows: HealthAgeRows;
  dateOfBirth: string | null;
  gender: unknown;
  /** Last day of each week wanted, oldest first. */
  weekEnds: string[];
}): HealthAgeResponse {
  const { rows, weekEnds } = input;
  const sex: HealthAgeSex | null =
    input.gender === 'male' || input.gender === 'female' ? input.gender : null;
  const weeks = weekEnds.map((asOf) => {
    const exercise = resolveExerciseMinutes(
      rows,
      addDays(asOf, 1 - HEALTH_AGE_WINDOWS.exercise.days),
      asOf
    );
    const data: HealthAgeData = {
      dateOfBirth: input.dateOfBirth,
      sex,
      steps: rows.steps,
      exercise: exercise.series,
      vo2Max: rows.vo2Max,
      restingHeartRate: rows.restingHeartRate,
      hrv: rows.appleHrv,
      hasOtherHrv: rows.hasOtherHrv,
      sleepScore: rows.sleepScore,
      hba1c: rows.hba1c,
      ldl: rows.ldl,
      pregnancies: rows.pregnancies,
    };
    return {
      result: computeHealthAge(data, asOf),
      fromWorkouts: exercise.fromWorkouts,
    };
  });
  const current = weeks[weeks.length - 1];
  if (!current) throw new Error('Health age needs at least one week');
  return {
    ...current.result,
    exerciseFromWorkouts: current.fromWorkouts,
    history: weeks.map(({ result }) => ({
      asOf: result.asOf,
      healthAge: result.healthAge,
      difference: result.difference,
    })),
  };
}

/** The signed-in person's health age as of their last finished week. */
async function getHealthAge(
  userId: string,
  weeks: number
): Promise<HealthAgeResponse> {
  const [timezone, firstDayOfWeek, profile] = await Promise.all([
    loadUserTimezone(userId),
    loadFirstDayOfWeek(userId),
    userRepository.getUserProfile(userId),
  ]);
  const lastWeekEnd = addDays(
    weekStartOf(todayInZone(timezone), firstDayOfWeek),
    -1
  );
  const weekEnds = Array.from({ length: weeks }, (_, i) =>
    addDays(lastWeekEnd, -7 * (weeks - 1 - i))
  );
  const oldest = weekEnds[0] ?? lastWeekEnd;
  const rows = await getHealthAgeRows(
    userId,
    addDays(oldest, 1 - HEALTH_AGE_WINDOWS.steps.days),
    lastWeekEnd,
    addDays(oldest, 1 - HEALTH_AGE_WINDOWS.ldl.days)
  );
  return buildHealthAge({
    rows,
    dateOfBirth: profile?.date_of_birth ?? null,
    gender: profile?.gender,
    weekEnds,
  });
}

export default { getHealthAge };
