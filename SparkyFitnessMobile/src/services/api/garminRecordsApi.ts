import {
  garminEcgResponseSchema,
  garminRecordsResponseSchema,
  garminRecordsSummaryResponseSchema,
  type GarminEcgResponse,
  type GarminRecord,
} from '@workspace/shared';
import { apiFetch } from './apiClient';

const BASE = '/api/v2/garmin-records';
const serviceName = 'Garmin Records API';

export const fetchGarminRecords = async (
  start: string,
  end: string
): Promise<GarminRecord[]> =>
  garminRecordsResponseSchema.parse(
    await apiFetch<unknown>({
      endpoint: `${BASE}?${new URLSearchParams({ start, end })}`,
      serviceName,
      operation: 'fetch records',
    })
  ).records;

export const fetchGarminRecordsTotal = async (): Promise<number> =>
  garminRecordsSummaryResponseSchema.parse(
    await apiFetch<unknown>({
      endpoint: `${BASE}/summary`,
      serviceName,
      operation: 'count records',
    })
  ).total;

export const fetchGarminEcg = async (id: string): Promise<GarminEcgResponse> =>
  garminEcgResponseSchema.parse(
    await apiFetch<unknown>({
      endpoint: `${BASE}/ecg/${encodeURIComponent(id)}`,
      serviceName,
      operation: 'fetch ECG',
    })
  );
