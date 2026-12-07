import type {
  GarminWorkoutTopic,
  WatchContextPayload,
} from '../../modules/watch-connectivity';
import { stableJson } from './garminSync';

/**
 * What the Garmin snapshot needs besides the context: the strength session
 * live on the phone. The workout changes between context pushes (a set is
 * logged, a plan edited), so it is held here, and `useGarminWorkoutFeed`
 * republishes the last context with the new topic when it changes. Plain
 * module state, because the snapshot is built from two unrelated events.
 */
let workout: GarminWorkoutTopic | undefined;
let lastPush: { context: WatchContextPayload; epoch: number } | null = null;

/** The workout topic the next snapshot carries, or undefined before any. */
export function getGarminWorkoutTopic(): GarminWorkoutTopic | undefined {
  return workout;
}

/** Remembers the context push the snapshot was last built from. */
export function rememberGarminPush(
  context: WatchContextPayload,
  epoch: number
): void {
  lastPush = { context, epoch };
}

export function lastGarminPush(): {
  context: WatchContextPayload;
  epoch: number;
} | null {
  return lastPush;
}

/** Stores `next` and says whether it differs from what was held. */
export function setGarminWorkoutTopic(next: GarminWorkoutTopic): boolean {
  if (workout !== undefined && stableJson(workout) === stableJson(next)) {
    return false;
  }
  workout = next;
  return true;
}
