import { z } from 'zod';
import { loadSportGroupSchema } from '../api/TrainingCalendar.api.zod.ts';

// A workout Garmin Coach scheduled, one row per user, workout and day.
export const garminCoachWorkoutsSchema = z.object({
  user_id: z.string(),
  workout_uuid: z.string(),
  workout_date: z.string(),
  name: z.string(),
  /** Null when Garmin did not say and the name does not tell. */
  sport: loadSportGroupSchema.nullable(),
  planned_minutes: z.number().int().positive().nullable(),
  is_hard: z.boolean(),
  synced_at: z.coerce.date(),
});

export const garminCoachWorkoutsInitializerSchema = garminCoachWorkoutsSchema
  .omit({ synced_at: true })
  .extend({ synced_at: z.coerce.date().optional() });

export type GarminCoachWorkouts = z.infer<typeof garminCoachWorkoutsSchema>;
export type GarminCoachWorkoutsInitializer = z.infer<
  typeof garminCoachWorkoutsInitializerSchema
>;
