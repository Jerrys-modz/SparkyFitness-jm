import { isDayString, normalizeEnergyUnit } from '@workspace/shared';

import type {
  GarminGoalNutrient,
  GarminFastingTopic,
  GarminGoalsTopic,
  GarminSleepTopic,
  GarminSnapshotPayload,
  GarminExerciseTopic,
  GarminMedicationsTopic,
  GarminPagesTopic,
  GarminTrendTopic,
  GarminStepsTopic,
  GarminWaterTopic,
  GarminWeightTopic,
  GarminWorkoutTopic,
  WatchContextPayload,
  WatchGoalNutrientPayload,
} from '../../modules/watch-connectivity';

/**
 * The Garmin watch app's snapshot, projected from the context the Apple Watch
 * and Wear OS get (`agent-docs/garmin.md`, "Protocol"). Pure: the time and the
 * day come from the context, so the same push always gives the same snapshot.
 *
 * Connect IQ messages never carry null, so a value that is missing is left
 * out of the dictionary rather than sent as null or undefined.
 */
export function buildGarminSnapshot(
  context: WatchContextPayload,
  workout?: GarminWorkoutTopic,
  pages?: GarminPagesTopic
): GarminSnapshotPayload {
  return {
    pushedAt: context.pushedAt,
    today: context.today,
    owner:
      typeof context.workoutServerId === 'string'
        ? context.workoutServerId
        : '',
    topics: {
      goals: goalsTopic(context),
      ...(workout ? { workout } : {}),
      ...optional('water', waterTopic(context)),
      ...optional('fasting', fastingTopic(context)),
      ...optional('steps', stepsTopic(context)),
      ...optional('weight', weightTopic(context)),
      ...optional('sleep', sleepTopic(context)),
      ...optional('exercise', exerciseTopic(context)),
      ...optional('meds', medicationsTopic(context)),
      ...optional('trend', trendTopic(context)),
      ...(pages ? { pages } : {}),
    },
  };
}

/** The most containers the Water page is sent (a message holds 8 KB). */
export const GARMIN_WATER_MAX_CONTAINERS = 4;
const GARMIN_CONTAINER_NAME_MAX = 16;

function optional<K extends string, T>(
  key: K,
  topic: T | null
): Partial<Record<K, T>> {
  return topic ? ({ [key]: topic } as Record<K, T>) : {};
}

/**
 * Water for today. The phone blanks `waterConsumedMl` when it crosses
 * midnight, so a missing figure leaves the topic out and the watch keeps
 * showing its not-synced state rather than yesterday's total.
 */
function waterTopic(context: WatchContextPayload): GarminWaterTopic | null {
  if (!isFiniteNumber(context.waterConsumedMl) || !isDayString(context.today)) {
    return null;
  }
  const containers = (context.containers ?? [])
    .filter(
      (c) =>
        typeof c.name === 'string' &&
        Number.isInteger(c.id) &&
        isFiniteNumber(c.servingVolumeMl) &&
        c.servingVolumeMl > 0
    )
    .sort(
      (a, b) =>
        Number(b.isPrimary === true) - Number(a.isPrimary === true) ||
        Number(b.isQuickAdd === true) - Number(a.isQuickAdd === true)
    )
    .slice(0, GARMIN_WATER_MAX_CONTAINERS)
    .map((c) => ({
      id: c.id,
      name: Array.from(c.name).slice(0, GARMIN_CONTAINER_NAME_MAX).join(''),
      ml: wholeNumber(c.servingVolumeMl),
    }));
  const unit = context.waterDisplayUnit;
  return {
    day: context.today,
    consumedMl: wholeNumber(context.waterConsumedMl),
    ...(isFiniteNumber(context.waterGoalMl) && context.waterGoalMl > 0
      ? { goalMl: wholeNumber(context.waterGoalMl) }
      : {}),
    unit: unit === 'oz' || unit === 'liter' ? unit : 'ml',
    containers,
  };
}

/** Times go as epoch seconds: a Connect IQ number is 32 bits. */
function fastingTopic(context: WatchContextPayload): GarminFastingTopic | null {
  if (context.fastKnown !== true) return null;
  const fast = context.fast;
  if (!fast || !isFiniteNumber(fast.startedAt)) return { known: true };
  return {
    known: true,
    fast: {
      startedAt: Math.floor(fast.startedAt / 1000),
      ...(isFiniteNumber(fast.targetEndAt)
        ? { targetEndAt: Math.floor(fast.targetEndAt / 1000) }
        : {}),
      ...(typeof fast.label === 'string' && fast.label.length > 0
        ? { label: Array.from(fast.label).slice(0, 20).join('') }
        : {}),
    },
  };
}

function stepsTopic(context: WatchContextPayload): GarminStepsTopic | null {
  const steps = context.steps;
  if (
    !steps ||
    steps.day !== context.today ||
    !isFiniteNumber(steps.count) ||
    !isDayString(steps.day)
  ) {
    return null;
  }
  const goal = isFiniteNumber(context.stepGoal) ? context.stepGoal : 0;
  return {
    day: steps.day,
    count: wholeNumber(Math.max(0, steps.count)),
    goal: wholeNumber(Math.max(0, goal)),
  };
}

function weightTopic(context: WatchContextPayload): GarminWeightTopic | null {
  if (!isDayString(context.today)) return null;
  const todayKg = positiveKg(context.todayWeightKg);
  const lastKg = positiveKg(context.lastWeightKg);
  if (todayKg === null && lastKg === null) return null;
  return {
    day: context.today,
    ...(todayKg !== null ? { todayKg } : {}),
    ...(lastKg !== null ? { lastKg } : {}),
    unit: context.weightUnit === 'lbs' ? 'lb' : 'kg',
  };
}

/** Two decimals of kg, or null when absent or not a weight. */
function positiveKg(value: number | null | undefined): number | null {
  return isFiniteNumber(value) && value > 0
    ? Math.round(value * 100) / 100
    : null;
}

/** The most dose slots, sessions and trend days the watch is sent. */
export const GARMIN_MEDICATIONS_MAX = 8;
export const GARMIN_SESSIONS_MAX = 4;
export const GARMIN_TREND_DAYS = 14;

const minutes = (seconds: number | null | undefined): number | null =>
  isFiniteNumber(seconds) && seconds >= 0 ? Math.round(seconds / 60) : null;

function sleepTopic(context: WatchContextPayload): GarminSleepTopic | null {
  const sleep = context.sleep;
  if (!sleep || sleep.day !== context.today || !isDayString(sleep.day)) {
    return null;
  }
  const total = minutes(sleep.totalSeconds);
  if (total === null || total === 0) return null;
  const put = <K extends keyof GarminSleepTopic>(
    key: K,
    value: GarminSleepTopic[K] | null
  ): Partial<GarminSleepTopic> => (value === null ? {} : { [key]: value });
  const whole = (v: number | null | undefined): number | null =>
    isFiniteNumber(v) && v > 0 ? Math.round(v) : null;
  const text = (v: string): string | null =>
    typeof v === 'string' && v.length > 0 ? v : null;
  return {
    day: sleep.day,
    totalMin: total,
    ...put('inBedMin', minutes(sleep.timeInBedSeconds)),
    ...put('score', whole(sleep.sleepScore)),
    ...put('bedtime', text(sleep.bedtime)),
    ...put('wakeTime', text(sleep.wakeTime)),
    ...put('deepMin', minutes(sleep.deepSeconds)),
    ...put('remMin', minutes(sleep.remSeconds)),
    ...put('lightMin', minutes(sleep.lightSeconds)),
    ...put('awakeMin', minutes(sleep.awakeSeconds)),
    ...put('restingHr', whole(sleep.restingHeartRate)),
    ...put('hrvMs', whole(sleep.hrvMs)),
    ...put('spo2', whole(sleep.spo2)),
    ...put('napMin', minutes(sleep.napSeconds) || null),
  };
}

function exerciseTopic(
  context: WatchContextPayload
): GarminExerciseTopic | null {
  const ex = context.exerciseSummary;
  if (!ex || ex.day !== context.today || !isDayString(ex.day)) return null;
  const n = (v: number) =>
    isFiniteNumber(v) ? wholeNumber(Math.max(0, v)) : 0;
  return {
    day: ex.day,
    minutes: n(ex.minutes),
    minutesGoal: n(ex.minutesGoal),
    calories: n(ex.calories),
    caloriesGoal: n(ex.caloriesGoal),
    sessions: (ex.sessions ?? [])
      .filter((s) => typeof s.name === 'string')
      .slice(0, GARMIN_SESSIONS_MAX)
      .map((s) => ({
        name: Array.from(s.name).slice(0, 20).join(''),
        min: n(s.durationMinutes),
        kcal: n(s.calories),
      })),
  };
}

function medicationsTopic(
  context: WatchContextPayload
): GarminMedicationsTopic | null {
  if (!Array.isArray(context.medications) || !isDayString(context.today)) {
    return null;
  }
  const cut = (v: string, max: number) => Array.from(v).slice(0, max).join('');
  return {
    day: context.today,
    skip: context.medicationSkip === true,
    doses: context.medications
      .filter(
        (d) =>
          typeof d.medicationId === 'string' &&
          typeof d.scheduleId === 'string' &&
          typeof d.name === 'string'
      )
      .slice(0, GARMIN_MEDICATIONS_MAX)
      .map((d) => ({
        medicationId: d.medicationId,
        scheduleId: d.scheduleId,
        name: cut(d.name, 20),
        ...(d.detail ? { detail: cut(d.detail, 16) } : {}),
        ...(d.time ? { time: cut(d.time, 10) } : {}),
        status: d.status,
        ...(d.supplement ? { supplement: true } : {}),
      })),
  };
}

function trendTopic(context: WatchContextPayload): GarminTrendTopic | null {
  const points = (context.history ?? [])
    .filter((p) => isDayString(p.day) && positiveKg(p.weightKg) !== null)
    .slice(-GARMIN_TREND_DAYS)
    .map((p) => ({ day: p.day, kg: positiveKg(p.weightKg) as number }));
  if (points.length < 2) return null;
  return { unit: context.weightUnit === 'lbs' ? 'lb' : 'kg', points };
}

function goalsTopic(context: WatchContextPayload): GarminGoalsTopic {
  const energyUnit = normalizeEnergyUnit(context.energyUnit);
  const { caloriesConsumed, caloriesBurned, caloriesRemaining } = context;
  // The phone blanks the calorie figures when it cannot vouch for today (a
  // push that crossed midnight), which is the only day signal the context
  // has. A watch given no `day` shows its not-synced state rather than a
  // confident zero or yesterday's numbers.
  if (
    !isFiniteNumber(caloriesConsumed) ||
    !isFiniteNumber(caloriesBurned) ||
    !isFiniteNumber(caloriesRemaining) ||
    !isDayString(context.today)
  ) {
    return { energyUnit };
  }
  return {
    energyUnit,
    day: context.today,
    consumed: wholeNumber(caloriesConsumed),
    burned: wholeNumber(caloriesBurned),
    remaining: wholeNumber(caloriesRemaining),
    progress: fraction(context.calorieGoalProgress),
    nutrients: (context.goalNutrients ?? []).flatMap((row) => {
      const nutrient = goalNutrient(row);
      return nutrient ? [nutrient] : [];
    }),
  };
}

/**
 * A row missing its key, label or amount is skipped rather than drawn as a
 * zero, as the Apple Watch does. A goal of 0 is no goal, and so is one that
 * rounds to 0: the watch would otherwise draw a bar against nothing.
 */
function goalNutrient(
  row: WatchGoalNutrientPayload
): GarminGoalNutrient | null {
  if (
    typeof row.key !== 'string' ||
    typeof row.label !== 'string' ||
    !isFiniteNumber(row.consumed)
  ) {
    return null;
  }
  const goal = isFiniteNumber(row.goal) ? wholeNumber(row.goal) : 0;
  const base = {
    key: row.key,
    label: row.label,
    unit: typeof row.unit === 'string' ? row.unit : '',
    consumed: wholeNumber(row.consumed),
  };
  return goal > 0
    ? { ...base, goal, progress: fraction(row.progress) }
    : { ...base, progress: 0 };
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** Rounded, with -0 (from rounding a small negative) sent as 0. */
function wholeNumber(value: number): number {
  const rounded = Math.round(value);
  return rounded === 0 ? 0 : rounded;
}

/** 0...1, and 0 when absent. The phone clamps already; this keeps it so. */
function fraction(value: number | null | undefined): number {
  if (!isFiniteNumber(value)) return 0;
  return Math.min(1, Math.max(0, value));
}
