import { z } from 'zod';

/**
 * `/api/v2/garmin-records`: what Garmin Connect keeps beside the daily metrics
 * (personal records, badges, ECG and more). Owner-only and read-only: rows come
 * from the Garmin sync alone.
 */

const day = z.iso.date();
const amount = z.number();
const text = z.string().max(200);

/** Values of a Garmin answer without known field names, under Garmin's names. */
const plainFieldsSchema = z.object({
  fields: z.record(z.string(), z.union([z.number(), z.string()])),
});

const dataSchemas = {
  personal_record: z.object({
    type_id: z.number().int(),
    /** Seconds, metres, watts, grams or a count: see `garminRecordMeasure`. */
    value: z.number().positive(),
    label_key: text.optional(),
    activity_id: text.optional(),
    activity_name: text.optional(),
  }),
  badge: z.object({
    name: text,
    points: amount.optional(),
    /** How often it was earned. */
    times: amount.optional(),
  }),
  cycling_ftp: z.object({ watts: z.number().positive() }),
  power_curve: z.object({
    start_date: day,
    end_date: day,
    points: z
      .array(
        z.object({
          seconds: z.number().positive(),
          watts: z.number().positive(),
          date: day.optional(),
        })
      )
      .min(1)
      .max(2000),
  }),
  one_rep_max: z.object({ exercise: text, kg: z.number().positive() }),
  heat_altitude: z.object({
    heat_percent: amount.optional(),
    heat_trend: text.optional(),
    altitude_m: amount.optional(),
    altitude_trend: text.optional(),
    current_altitude_m: amount.optional(),
  }),
  running_tolerance: z.object({
    tolerance_m: amount.optional(),
    impact_load_m: amount.optional(),
    distance_m: amount.optional(),
  }),
  running_economy: plainFieldsSchema,
  jet_lag: plainFieldsSchema,
  lifestyle: z.object({
    name: text,
    category: text.optional(),
    done: z.boolean(),
    amounts: z
      .array(z.object({ name: text.nullable(), amount }))
      .max(50)
      .optional(),
  }),
  health_snapshot: z.object({
    /** The watch's own clock, without a zone. */
    started_local: text.optional(),
    metrics: z
      .array(
        z.object({
          type: text,
          avg: amount.optional(),
          min: amount.optional(),
          max: amount.optional(),
        })
      )
      .max(50),
  }),
  ecg: z.object({
    classification: text.optional(),
    heart_rate: amount.optional(),
    hrv_rmssd: amount.optional(),
    symptoms: z.array(text).max(50),
  }),
} as const;

export const ecgTraceSchema = z.object({
  /** Samples per second. */
  sample_rate: z.number().positive(),
  lead: text.nullable(),
  samples_mv: z.array(z.number()).min(1).max(20000),
});

const base = {
  /** Garmin's own identity of the thing: a type, a day or an id. */
  key: z.string().min(1).max(200),
  date: day.nullable(),
  time: z.iso.datetime({ offset: true }).nullable(),
};

const recordOf = <K extends keyof typeof dataSchemas>(kind: K) =>
  z.object({ ...base, kind: z.literal(kind), data: dataSchemas[kind] });

/** A record as SparkyFitnessGarmin sends it. */
export const garminRecordInputSchema = z.discriminatedUnion('kind', [
  recordOf('personal_record'),
  recordOf('badge'),
  recordOf('cycling_ftp'),
  recordOf('power_curve'),
  recordOf('one_rep_max'),
  recordOf('heat_altitude'),
  recordOf('running_tolerance'),
  recordOf('running_economy'),
  recordOf('jet_lag'),
  recordOf('lifestyle'),
  recordOf('health_snapshot'),
  recordOf('ecg'),
]);

/** A stored record. `has_detail` marks an ECG whose trace can be opened. */
export const garminRecordSchema = garminRecordInputSchema.and(
  z.object({ id: z.uuid(), has_detail: z.boolean() })
);

export const garminRecordsQuerySchema = z
  .object({ start: day, end: day })
  .refine((range) => range.start <= range.end, {
    message: 'start must not be after end',
    path: ['start'],
  });

export const garminRecordsResponseSchema = z.object({
  records: z.array(garminRecordSchema),
});

export const garminRecordsSummaryResponseSchema = z.object({
  total: z.number().int(),
});

export const garminEcgResponseSchema = z.object({
  record: garminRecordSchema,
  trace: ecgTraceSchema,
});

export type GarminRecordInput = z.infer<typeof garminRecordInputSchema>;
export type GarminRecordKind = GarminRecordInput['kind'];
export type GarminRecord = z.infer<typeof garminRecordSchema>;
export type GarminRecordOf<K extends GarminRecordKind> = Extract<
  GarminRecord,
  { kind: K }
>;
export type GarminRecordsQuery = z.infer<typeof garminRecordsQuerySchema>;
export type GarminRecordsResponse = z.infer<typeof garminRecordsResponseSchema>;
export type GarminRecordsSummaryResponse = z.infer<
  typeof garminRecordsSummaryResponseSchema
>;
export type EcgTrace = z.infer<typeof ecgTraceSchema>;
export type GarminEcgResponse = z.infer<typeof garminEcgResponseSchema>;
