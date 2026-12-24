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
