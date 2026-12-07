import type {
  GarminWorkoutExercise,
  GarminWorkoutSet,
  GarminWorkoutTopic,
  WatchPlannedSetPayload,
  WatchWorkoutStartPayload,
} from '../../modules/watch-connectivity';

/** Exercise names are cut to this many characters; a Forerunner line is short. */
export const GARMIN_WORKOUT_NAME_MAX = 24;

/**
 * Most sets one message carries. A Connect IQ message holds about 8 KB and a
 * set costs roughly 70 bytes with its ids, so this leaves room for the names, the goals topic and the
 * envelope. A longer session is cut and flagged `truncated`.
 */
export const GARMIN_WORKOUT_MAX_SETS = 60;

/** The topic that clears the watch's copy: no session is live. */
export const GARMIN_NO_WORKOUT: GarminWorkoutTopic = { active: false };

/**
 * The Garmin Workout topic, projected from the plan the Apple Watch and
 * Wear OS get (`buildWatchWorkoutStartPayload`), so every watch shows the
 * same targets and rest as the phone's own screen. Pure; a missing value is
 * left out, never sent as null.
 */
export function buildGarminWorkoutTopic(
  plan: WatchWorkoutStartPayload | null | undefined,
  options: { unit?: 'kg' | 'lb' } = {}
): GarminWorkoutTopic {
  if (!plan || !plan.sessionId) return GARMIN_NO_WORKOUT;

  let remaining = GARMIN_WORKOUT_MAX_SETS;
  let truncated = false;
  const exercises: GarminWorkoutExercise[] = [];
  for (const exercise of plan.exercises) {
    const sets: GarminWorkoutSet[] = [];
    for (const set of exercise.sets) {
      if (remaining === 0) {
        truncated = true;
        break;
      }
      sets.push(garminSet(set));
      remaining -= 1;
    }
    if (sets.length > 0) {
      exercises.push({
        id: exercise.exerciseEntryId,
        name: shortName(exercise.name),
        ...(typeof exercise.supersetRun === 'number'
          ? { ss: exercise.supersetRun }
          : {}),
        sets,
      });
    }
  }

  const sent = new Set(exercises.flatMap((e) => e.sets.map((s) => s.id)));
  const natural = exercises.flatMap((e) => e.sets.map((s) => s.id));
  const order = plan.setOrder.filter((id) => sent.has(id));
  const sameOrder =
    order.length === natural.length &&
    order.every((id, i) => id === natural[i]);

  const startedAt = plan.startedAt ? Date.parse(plan.startedAt) : NaN;
  return {
    active: true,
    sessionId: plan.sessionId,
    name: shortName(plan.workoutName),
    ...(options.unit ? { unit: options.unit } : {}),
    ...(Number.isFinite(startedAt) ? { startedAt } : {}),
    exercises,
    ...(sameOrder ? {} : { order }),
    ...(truncated ? { truncated: true } : {}),
  };
}

function garminSet(set: WatchPlannedSetPayload): GarminWorkoutSet {
  const out: GarminWorkoutSet = {
    id: set.setId,
    restSec: wholeSeconds(set.restAfterSeconds ?? set.restSeconds),
  };
  if (isNumber(set.targetReps)) out.reps = Math.round(set.targetReps);
  if (isNumber(set.targetWeightKg)) {
    out.weightKg = Math.round(set.targetWeightKg * 100) / 100;
  }
  if (set.timed && isNumber(set.targetDurationSec)) {
    out.seconds = Math.round(set.targetDurationSec);
  }
  if (set.carry) out.kind = 'carry';
  else if (set.setType && set.setType !== 'normal') out.kind = set.setType;
  return out;
}

function shortName(name: string): string {
  const trimmed = name.trim();
  return trimmed.length <= GARMIN_WORKOUT_NAME_MAX
    ? trimmed
    : `${trimmed.slice(0, GARMIN_WORKOUT_NAME_MAX - 1)}…`;
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function wholeSeconds(value: number | null | undefined): number {
  return isNumber(value) && value > 0 ? Math.round(value) : 0;
}
