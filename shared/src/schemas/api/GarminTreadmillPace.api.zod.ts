import { z } from 'zod';
import {
  TREADMILL_PACE_MAX_SEC_PER_KM,
  TREADMILL_PACE_MIN_SEC_PER_KM,
} from '../../utils/treadmillPace.ts';

/** GET and PUT /api/integrations/garmin/treadmill-pace. Null is off. */
export const garminTreadmillPaceSchema = z.object({
  secPerKm: z
    .number()
    .min(TREADMILL_PACE_MIN_SEC_PER_KM)
    .max(TREADMILL_PACE_MAX_SEC_PER_KM)
    .nullable(),
});

export type GarminTreadmillPace = z.infer<typeof garminTreadmillPaceSchema>;

const pastTreadmillRunSchema = z.object({
  entryId: z.string(),
  day: z.string(),
  name: z.string(),
  /** Pace of the running laps, seconds per km; null when it was not known. */
  paceBefore: z.number().nullable(),
  paceAfter: z.number(),
  distanceKmBefore: z.number(),
  distanceKmAfter: z.number(),
});

/** GET .../treadmill-pace/past-runs: runs in the diary the pace would change. */
export const pastTreadmillRunsSchema = z.object({
  runs: z.array(pastTreadmillRunSchema),
});

/** POST .../treadmill-pace/past-runs: the runs the person confirmed. */
export const fixPastTreadmillRunsSchema = z.object({
  entryIds: z.array(z.uuid()).min(1).max(500),
  /** The pace the preview was made with, so a change since then is noticed. */
  secPerKm: z.number(),
});

export type PastTreadmillRun = z.infer<typeof pastTreadmillRunSchema>;
export type PastTreadmillRuns = z.infer<typeof pastTreadmillRunsSchema>;
export type FixPastTreadmillRunsRequest = z.infer<
  typeof fixPastTreadmillRunsSchema
>;

/** GET/PUT .../treadmill-pace/runs/:entryId: the belt pace of one run. */
export const runTreadmillPaceSchema = z.object({
  /** False when the entry is not a treadmill run a pace can be applied to. */
  available: z.boolean(),
  /** Null when the run keeps the watch's own distances. */
  secPerKm: z.number().nullable(),
});
export type RunTreadmillPace = z.infer<typeof runTreadmillPaceSchema>;
