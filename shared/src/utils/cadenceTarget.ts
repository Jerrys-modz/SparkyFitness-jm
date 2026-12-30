/**
 * Which cadence to aim for with the cadence beat, worked out from the person's
 * own runs. There is no ideal number for everyone (180 is a myth): the target
 * is a small step above their usual, because a sudden big change can make legs
 * sore. Every cadence here is steps per minute counted with both feet.
 */

/** The range a target can be set to by hand. */
export const MIN_CADENCE_TARGET = 120;
export const MAX_CADENCE_TARGET = 220;

/** Runs averaged for the usual cadence, and the fewest that say anything. */
export const CADENCE_BASELINE_RUNS = 10;
export const MIN_CADENCE_BASELINE_RUNS = 3;

/** The first target, and the most ever suggested, above the first baseline. */
const FIRST_STEP = 1.05;
const MAX_RISE = 1.1;
/** How much each later offer adds. */
const NEXT_STEP = 1.025;

/** Runs near the target before a higher one is offered. */
export const CADENCE_RUNS_BEFORE_OFFER = 4;
/** How close the average with the beat on has to be to count as near. */
const NEAR_TARGET = 0.03;

const inRange = (cadence: number): boolean =>
  cadence >= MIN_CADENCE_TARGET && cadence <= MAX_CADENCE_TARGET;

/** A whole target inside the allowed range. */
export const clampCadenceTarget = (cadence: number): number =>
  Math.min(
    MAX_CADENCE_TARGET,
    Math.max(MIN_CADENCE_TARGET, Math.round(cadence))
  );

/**
 * The usual cadence: the average of the last ten runs that measured one, or
 * null with fewer than three. `cadences` is oldest first.
 */
export function usualCadence(cadences: readonly number[]): number | null {
  const recent = cadences
    .filter((value) => Number.isFinite(value) && value > 0)
    .slice(-CADENCE_BASELINE_RUNS);
  if (recent.length < MIN_CADENCE_BASELINE_RUNS) return null;
  return Math.round(
    recent.reduce((sum, value) => sum + value, 0) / recent.length
  );
}

/**
 * The first target for a usual cadence, 5% above it. Null when that falls
 * outside the range a target can have, which means the usual is not a running
 * cadence (a watch that counted one foot, say).
 */
export function firstCadenceTarget(usual: number): number | null {
  const target = Math.round(usual * FIRST_STEP);
  return inRange(target) ? target : null;
}

/** The highest target ever suggested to someone who began at `firstUsual`. */
export const cadenceCeiling = (firstUsual: number): number =>
  Math.min(MAX_CADENCE_TARGET, Math.floor(firstUsual * MAX_RISE));

/** Whether a run's average with the beat on counts as a run near the target. */
export const isNearCadenceTarget = (
  average: number | null,
  target: number
): boolean =>
  average != null && Math.abs(average - target) <= target * NEAR_TARGET;

/**
 * The next target to offer, about 2.5% higher, or null when it is too early
 * (fewer than four runs near this one) or the person is already 10% above
 * where they began.
 */
export function nextCadenceTarget({
  target,
  runsNearTarget,
  firstUsual,
}: {
  target: number;
  runsNearTarget: number;
  /** Their usual cadence when they first used the beat; null when unknown. */
  firstUsual: number | null;
}): number | null {
  if (firstUsual == null || runsNearTarget < CADENCE_RUNS_BEFORE_OFFER) {
    return null;
  }
  const next = Math.min(
    Math.round(target * NEXT_STEP),
    cadenceCeiling(firstUsual)
  );
  return next > target ? next : null;
}
