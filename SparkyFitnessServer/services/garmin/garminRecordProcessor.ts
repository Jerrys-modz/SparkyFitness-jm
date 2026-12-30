import {
  ecgTraceSchema,
  garminRecordInputSchema,
  instantToDay,
  type GarminRecordKind,
} from '@workspace/shared';
import { log } from '../../config/logging.js';
import { toMmolL } from '../../integrations/dexcom/dexcomDataProcessor.js';
import type { GarminRecordsPayload } from '../../integrations/garminconnect/garminConnectService.js';
import {
  saveGarminRecords,
  type GarminRecordToStore,
} from '../../models/garminRecordRepository.js';
import {
  upsertSamplesByDay,
  type FlatHealthSample,
} from '../healthMetricSampleWriter.js';

const COMPLETE_KINDS: readonly GarminRecordKind[] = [
  'personal_record',
  'badge',
];

/** The records that read as we expect; the rest are left out and counted. */
export function readGarminRecords(raw: unknown): {
  records: GarminRecordToStore[];
  skipped: number;
} {
  const items: unknown[] = Array.isArray(raw) ? raw : [];
  const records: GarminRecordToStore[] = [];
  for (const item of items) {
    const parsed = garminRecordInputSchema.safeParse(item);
    if (!parsed.success) continue;
    const trace = ecgTraceSchema.safeParse(
      (item as { detail?: unknown }).detail
    );
    records.push(
      parsed.data.kind === 'ecg' && trace.success
        ? { ...parsed.data, detail: trace.data }
        : parsed.data
    );
  }
  return { records, skipped: items.length - records.length };
}

function glucoseSamples(raw: unknown, timezone: string): FlatHealthSample[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap(
    (reading: { time?: unknown; value?: unknown; unit?: unknown }) => {
      const timestamp = new Date(String(reading?.time));
      const mmol = toMmolL(reading?.value, reading?.unit);
      if (Number.isNaN(timestamp.getTime()) || mmol === null) return [];
      return [
        {
          entry_date: instantToDay(timestamp, timezone),
          timestamp,
          device_name: 'Garmin Connect',
          mmol_l: mmol,
        },
      ];
    }
  );
}

/** Stores one answer of `/data/records`. */
export async function processGarminRecords(
  userId: string,
  payload: GarminRecordsPayload,
  timezone: string
): Promise<{ processedEntries: number }> {
  const { records, skipped } = readGarminRecords(payload.records);
  if (skipped > 0) {
    log(
      'warn',
      `[garminRecords] Left out ${skipped} Garmin record(s) with an unexpected shape for user ${userId}.`
    );
  }
  const complete = COMPLETE_KINDS.filter(
    (kind) =>
      payload.complete?.includes(kind) &&
      // A row left out above must not look like one Garmin dropped.
      skipped === 0
  );
  const saved = await saveGarminRecords(userId, records, complete);
  const glucose = glucoseSamples(payload.glucose, timezone);
  if (glucose.length > 0) {
    const times = glucose.map((sample) => sample.timestamp.getTime());
    await upsertSamplesByDay(
      userId,
      userId,
      'blood_glucose',
      'garmin',
      glucose,
      {
        mode: 'merge',
        window: { startMs: Math.min(...times), endMs: Math.max(...times) },
      }
    );
  }
  return { processedEntries: saved + glucose.length };
}
