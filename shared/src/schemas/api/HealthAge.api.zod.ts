/**
 * `GET /api/v2/reports/health-age?weeks=`: the signed-in person's own health
 * age as of the last finished week, and earlier weeks for the trend. Worked out
 * on read and stored nowhere. Ids and numbers only, never sentences.
 */
import { z } from 'zod';
import { HEALTH_AGE_METRICS } from '../../utils/healthAge.ts';

export const HEALTH_AGE_MAX_WEEKS = 52;
export const HEALTH_AGE_DEFAULT_WEEKS = 12;

export const healthAgeQuerySchema = z.object({
  weeks: z.coerce
    .number()
    .int()
    .min(1)
    .max(HEALTH_AGE_MAX_WEEKS)
    .default(HEALTH_AGE_DEFAULT_WEEKS),
});

const metric = z.enum(HEALTH_AGE_METRICS);

export const healthAgeResponseSchema = z.object({
  status: z.enum(['ok', 'missing', 'underAge', 'overAge', 'pregnancy']),
  /** Last day of the last finished week. */
  asOf: z.string(),
  age: z.number().int().nullable(),
  healthAge: z.number().nullable(),
  difference: z.number().nullable(),
  sexAveraged: z.boolean(),
  /** True when exercise minutes came from logged workouts, not a device. */
  exerciseFromWorkouts: z.boolean(),
  parts: z.array(
    z.object({
      id: metric,
      value: z.number().nullable(),
      typical: z.number().nullable(),
      years: z.number().nullable(),
      reason: z
        .enum(['noData', 'notEnoughDays', 'hrvNotSdnn', 'unknownUnit'])
        .nullable(),
      days: z.number().int().nonnegative(),
    })
  ),
  missing: z.array(z.union([z.literal('dateOfBirth'), metric])),
  nextStep: z
    .object({
      metric: z.enum(['steps', 'exercise', 'sleepScore']),
      from: z.number(),
      to: z.number(),
      years: z.number(),
    })
    .nullable(),
  /** Oldest first, the current week last. */
  history: z.array(
    z.object({
      asOf: z.string(),
      healthAge: z.number().nullable(),
      difference: z.number().nullable(),
    })
  ),
});

export type HealthAgeResponse = z.infer<typeof healthAgeResponseSchema>;
