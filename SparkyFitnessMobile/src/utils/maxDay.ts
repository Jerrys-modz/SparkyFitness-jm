import {
  bestGoodAttempt,
  isWarmupOrDropSetType,
  type CreatePresetSessionRequest,
  type ExerciseSessionResponse,
  type ExpectedMaxSet,
} from '@workspace/shared';
import { weightToKg } from './unitConversions';
import type { MaxDayLift, MaxDayUnit } from '../stores/maxDayStore';

/** One exercise's logged sets from its history, warm-ups left out. */
export function liftSetsFromHistory(
  sessions: readonly ExerciseSessionResponse[],
  exerciseId: string
): (ExpectedMaxSet & { maxDay: boolean })[] {
  return sessions.flatMap((session) => {
    const entries = session.type === 'preset' ? session.exercises : [session];
    const maxDay = session.type === 'preset' && session.is_max_day === true;
    const date = session.entry_date?.slice(0, 10) ?? '';
    return entries
      .filter((entry) => entry.exercise_id === exerciseId)
      .flatMap((entry) => entry.sets ?? [])
      .filter((set) => !isWarmupOrDropSetType(set.set_type))
      .map((set) => ({
        weightKg: set.weight ?? 0,
        reps: set.reps ?? 0,
        date,
        maxDay,
      }));
  });
}

/** The heaviest lift made on a max day, or null. */
export function testedMaxFromSets(
  sets: readonly (ExpectedMaxSet & { maxDay: boolean })[]
): ExpectedMaxSet | null {
  let best: ExpectedMaxSet | null = null;
  for (const set of sets) {
    if (!set.maxDay || set.reps < 1) continue;
    if (!best || set.weightKg > best.weightKg) best = set;
  }
  return best;
}

/** The sum of the best made lift of each movement, in the day's unit. */
export function maxDayTotal(lifts: readonly MaxDayLift[]): number {
  return lifts.reduce(
    (sum, lift) => sum + (bestGoodAttempt(lift.attempts) ?? 0),
    0
  );
}

/**
 * The finished workout for a max day. A miss is saved with 0 reps and no
 * weight, only a note, so no record, volume or progression can count it.
 * Lifts with no attempt are left out.
 */
export function buildMaxDaySession(options: {
  id: string;
  name: string;
  date: string;
  finishedAt: string;
  unit: MaxDayUnit;
  lifts: readonly MaxDayLift[];
  missedNote: (weight: number) => string;
}): CreatePresetSessionRequest {
  const { id, name, date, finishedAt, unit, lifts, missedNote } = options;
  return {
    id,
    name,
    entry_date: date,
    source: 'sparky',
    is_max_day: true,
    finished_at: finishedAt,
    exercises: lifts
      .filter((lift) => lift.attempts.length > 0)
      .map((lift, index) => ({
        exercise_id: lift.exerciseId,
        sort_order: index,
        duration_minutes: 0,
        sets: lift.attempts.map((attempt, setIndex) => {
          const missed = attempt.result === 'missed';
          return {
            set_number: setIndex + 1,
            set_type: 'normal',
            reps: missed ? 0 : 1,
            weight: missed ? null : weightToKg(attempt.weight, unit),
            notes: missed ? missedNote(attempt.weight) : null,
            completed_at: finishedAt,
          };
        }),
      })),
  };
}
