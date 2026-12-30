import { z } from 'zod';

export const garminRecordsIdSchema = z.string();

export const garminRecordsSchema = z.object({
  id: garminRecordsIdSchema,
  user_id: z.string(),
  kind: z.string(),
  record_key: z.string(),
  entry_date: z.coerce.date().nullable(),
  recorded_at: z.coerce.date().nullable(),
  data: z.unknown(),
  detail: z.unknown().nullable(),
  source: z.string(),
  created_at: z.coerce.date(),
  updated_at: z.coerce.date(),
});

export const garminRecordsInitializerSchema = garminRecordsSchema.partial({
  id: true,
  entry_date: true,
  recorded_at: true,
  detail: true,
  source: true,
  created_at: true,
  updated_at: true,
});

export const garminRecordsMutatorSchema = garminRecordsSchema.partial();

export type GarminRecordsId = z.infer<typeof garminRecordsIdSchema>;
export type GarminRecords = z.infer<typeof garminRecordsSchema>;
export type GarminRecordsInitializer = z.infer<
  typeof garminRecordsInitializerSchema
>;
export type GarminRecordsMutator = z.infer<typeof garminRecordsMutatorSchema>;
