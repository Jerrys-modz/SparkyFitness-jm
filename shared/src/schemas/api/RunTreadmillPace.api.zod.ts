import { z } from 'zod';
import {
  TREADMILL_PACE_MAX_SEC_PER_KM,
  TREADMILL_PACE_MIN_SEC_PER_KM,
} from '../../utils/treadmillPace.ts';

/** Body of PUT /api/integrations/garmin/treadmill-pace/runs/:entryId. */
export const setRunTreadmillPaceSchema = z.object({
  secPerKm: z
    .number()
    .min(TREADMILL_PACE_MIN_SEC_PER_KM)
    .max(TREADMILL_PACE_MAX_SEC_PER_KM)
    .nullable(),
});

/** Answer of GET and PUT: the belt pace of one run. */
export const runTreadmillPaceSchema = z.object({
  /** False when the entry is not a treadmill run a pace can be applied to. */
  available: z.boolean(),
  /** Null when the run keeps the watch's own distances. */
  secPerKm: z.number().nullable(),
});
export type RunTreadmillPace = z.infer<typeof runTreadmillPaceSchema>;
