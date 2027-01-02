import { z } from 'zod';

// A synced Garmin run that may finish the run program's due workout and has not
// been checked yet, one row per diary entry. started_at is Garmin's local text.
export const garminWaitingProgramRunsSchema = z.object({
  exercise_entry_id: z.string(),
  user_id: z.string(),
  activity_name: z.string(),
  run_day: z.coerce.date(),
  started_at: z.string(),
  minutes: z.number(),
  created_at: z.coerce.date(),
});

export const garminWaitingProgramRunsInitializerSchema =
  garminWaitingProgramRunsSchema
    .omit({ created_at: true })
    .extend({ created_at: z.coerce.date().optional() });

export type GarminWaitingProgramRuns = z.infer<
  typeof garminWaitingProgramRunsSchema
>;
export type GarminWaitingProgramRunsInitializer = z.infer<
  typeof garminWaitingProgramRunsInitializerSchema
>;
