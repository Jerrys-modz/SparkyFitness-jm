import { addDays, type PlanSlot } from '@workspace/shared';
import garminConnectService from '../integrations/garminconnect/garminConnectService.js';
import {
  coachWorkoutsAreFresh,
  replaceCoachWorkouts,
  type CoachWorkoutRow,
} from '../models/garminCoachRepository.js';
import { log } from '../config/logging.js';

/** How far ahead the plan is read. Coach adapts, so later days would change. */
const COACH_DAYS_AHEAD = 14;
/** The hourly sync reads the plan again after this long; Sync now always does. */
const COACH_REFRESH_HOURS = 6;

/**
 * Reads the coming Garmin Coach workouts into the training calendar. Never
 * throws: the plan is an extra, and the rest of the sync has already worked.
 */
export async function syncCoachWorkouts(
  userId: string,
  today: string,
  { scheduled }: { scheduled: boolean }
): Promise<void> {
  try {
    if (scheduled && (await coachWorkoutsAreFresh(userId, COACH_REFRESH_HOURS)))
      return;
    const { workouts, rest_days } =
      await garminConnectService.fetchCoachWorkouts(
        userId,
        today,
        addDays(today, COACH_DAYS_AHEAD)
      );
    await replaceCoachWorkouts(
      userId,
      today,
      workouts.map((w) => ({
        workout_uuid: w.uuid,
        workout_date: w.date,
        name: w.name,
        sport: w.sport,
        planned_minutes: w.minutes,
        is_hard: w.hard,
      })),
      rest_days.includes(today) || workouts.some((w) => w.date === today)
    );
  } catch (error) {
    log(
      'warn',
      `[garminService] Garmin Coach workouts were not read for user ${userId}: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

/** Garmin Coach workouts as the training calendar plans them. */
export function coachSlots(rows: readonly CoachWorkoutRow[]): PlanSlot[] {
  return rows.map((row) => ({
    id: `garminCoach:${row.workout_date}:${row.workout_uuid}`,
    day: row.workout_date,
    source: 'garminCoach',
    sport: row.sport ?? 'other',
    label: row.name,
    programId: null,
    workoutNumber: null,
    plannedMinutes: row.planned_minutes,
    // Nothing in the diary points at a Coach workout, so it is matched by its
    // day and sport.
    linkKeys: [],
    demanding: row.is_hard,
  }));
}
