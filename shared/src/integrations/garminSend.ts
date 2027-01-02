/** Why a send that had already put something on Garmin did not finish. */
export type GarminSendStopReason =
  | 'link_removed'
  | 'link_changed'
  | 'sign_in_needed'
  | 'rate_limited'
  | 'garmin_error';

/** What a finished send says about one workout, beyond that it is on Garmin. */
export interface GarminSentWorkoutNotes {
  /** Garmin had a workout of this name that Sparky did not send; it was left alone. */
  keptExisting?: boolean;
  /** A newer send of this workout was already on Garmin, so nothing changed. */
  superseded?: boolean;
}

/** Set on a send of several workouts that stopped after some were on Garmin. */
export interface GarminPartialSend {
  partial?: boolean;
  stoppedReason?: GarminSendStopReason;
  /** How many workouts are still to send. */
  remainingWorkouts?: number;
  /** Those workouts, with the days still to do. */
  notSent?: { name: string; dates: string[] }[];
}

/** One thing to tell the person after a send; each app words it. */
export type GarminSendNote =
  | { id: 'remaining'; count: number }
  | { id: 'stopped'; reason: GarminSendStopReason }
  | { id: 'skipped'; names: string[] }
  | { id: 'superseded' }
  | { id: 'keptExisting' };

/** What to say about a send besides what reached Garmin, most important first. */
export function garminSendNotes(
  result: GarminPartialSend & {
    workouts: GarminSentWorkoutNotes[];
    /** Workouts that cannot be sent at all. */
    skipped?: string[];
  }
): GarminSendNote[] {
  const notes: GarminSendNote[] = [];
  if (result.partial) {
    if (result.remainingWorkouts) {
      notes.push({ id: 'remaining', count: result.remainingWorkouts });
    }
    notes.push({
      id: 'stopped',
      reason: result.stoppedReason ?? 'garmin_error',
    });
  }
  if (result.skipped?.length) {
    notes.push({ id: 'skipped', names: result.skipped });
  }
  if (result.workouts.some((workout) => workout.superseded)) {
    notes.push({ id: 'superseded' });
  }
  if (result.workouts.some((workout) => workout.keptExisting)) {
    notes.push({ id: 'keptExisting' });
  }
  return notes;
}
