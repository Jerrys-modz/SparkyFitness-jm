/**
 * Attempts, warm-ups and the next weight for a max day or meet day. Weights are
 * in the day's own unit, which need not be the account's: kilo plates at a
 * meet, pound plates at home.
 *
 * The percentages are common coaching practice, not controlled research.
 */

import { epleyOneRepMaxKg } from './exerciseLoad.ts';

export const ATTEMPT_STYLES = {
  safe: [88, 93, 97],
  normal: [91, 96, 100],
  push: [92, 97, 102],
} as const;
export type AttemptStyle = keyof typeof ATTEMPT_STYLES;

/** The smallest jump that can be loaded on a bar, per unit. */
export const ATTEMPT_STEP = { kg: 2.5, lbs: 5 } as const;

/** Warm-ups worked back from the first attempt. Few reps on purpose. */
export const MAX_DAY_WARMUPS = [
  { percent: 40, reps: 5 },
  { percent: 55, reps: 3 },
  { percent: 70, reps: 2 },
  { percent: 80, reps: 1 },
  { percent: 90, reps: 1 },
] as const;

export const DEFAULT_ATTEMPT_REST_SEC = 240;

/** An estimate from longer sets, or from long ago, is too far off to plan on. */
export const EXPECTED_MAX_MAX_REPS = 5;
export const EXPECTED_MAX_WINDOW_DAYS = 42;

export type AttemptResult = 'good' | 'hard' | 'missed';

export interface Attempt {
  weight: number;
  result: AttemptResult;
}

/** `weight` lowered to a whole step. */
export function roundDownToStep(weight: number, step: number): number {
  // The tolerance keeps 180 from becoming 177.5 through float noise.
  const steps = Math.floor(weight / step + 1e-9);
  return Math.round(steps * step * 1000) / 1000;
}

/** The three planned attempts for an expected max, never under `minWeight`. */
export function planAttempts(
  expectedMax: number,
  style: AttemptStyle,
  step: number,
  minWeight = 0
): number[] {
  if (!(expectedMax > 0) || !(step > 0)) return [];
  return ATTEMPT_STYLES[style].map((percent) =>
    Math.max(minWeight, roundDownToStep((expectedMax * percent) / 100, step))
  );
}

export interface MaxDayWarmup {
  weight: number;
  reps: number;
}

/**
 * Warm-ups before the first attempt. A step that rounds to the same weight as
 * the one before, or up to the attempt itself, is left out.
 */
export function planMaxDayWarmups(
  firstAttempt: number,
  step: number,
  minWeight = 0
): MaxDayWarmup[] {
  if (!(firstAttempt > 0) || !(step > 0)) return [];
  const warmups: MaxDayWarmup[] = [];
  for (const { percent, reps } of MAX_DAY_WARMUPS) {
    const weight = Math.max(
      minWeight,
      roundDownToStep((firstAttempt * percent) / 100, step)
    );
    if (weight <= 0 || weight >= firstAttempt) continue;
    if (weight === warmups[warmups.length - 1]?.weight) continue;
    warmups.push({ weight, reps });
  }
  return warmups;
}

/**
 * The weight to load next on one lift, or null when its attempts are done.
 * After a miss nothing heavier than the missed weight is ever suggested.
 */
export function suggestNextAttempt(
  planned: readonly number[],
  done: readonly Attempt[],
  step: number
): number | null {
  if (done.length >= planned.length) return null;
  const last = done[done.length - 1];
  if (!last) return planned[0] ?? null;
  if (last.result === 'missed') return last.weight;

  const target = Math.max(planned[done.length] ?? last.weight, last.weight);
  const next =
    last.result === 'good'
      ? target
      : Math.max(
          last.weight,
          roundDownToStep((last.weight + target) / 2, step)
        );
  const missed = done
    .filter((attempt) => attempt.result === 'missed')
    .map((attempt) => attempt.weight);
  return Math.min(next, ...missed);
}

/** The heaviest attempt that was made, or null when all were missed. */
export function bestGoodAttempt(done: readonly Attempt[]): number | null {
  const good = done
    .filter((attempt) => attempt.result !== 'missed')
    .map((attempt) => attempt.weight);
  return good.length > 0 ? Math.max(...good) : null;
}

export interface ExpectedMaxSet {
  weightKg: number;
  reps: number;
  /** Calendar day, `YYYY-MM-DD`. */
  date: string;
}

export interface ExpectedMax extends ExpectedMaxSet {
  oneRepMaxKg: number;
}

/**
 * The best estimate from sets of 1 to 5 reps dated `sinceDay` or later, with
 * the set it came from. A single counts as itself. Null when there is no such
 * set: the lifter is asked for a number instead.
 */
export function expectedMaxFromSets(
  sets: readonly ExpectedMaxSet[],
  sinceDay: string
): ExpectedMax | null {
  let best: ExpectedMax | null = null;
  for (const set of sets) {
    if (set.date < sinceDay || !(set.weightKg > 0)) continue;
    if (set.reps < 1 || set.reps > EXPECTED_MAX_MAX_REPS) continue;
    const oneRepMaxKg =
      set.reps === 1 ? set.weightKg : epleyOneRepMaxKg(set.weightKg, set.reps);
    if (!best || oneRepMaxKg > best.oneRepMaxKg) {
      best = { ...set, oneRepMaxKg };
    }
  }
  return best;
}
