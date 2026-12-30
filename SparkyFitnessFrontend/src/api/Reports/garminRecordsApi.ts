import { apiCall } from '@/api/api';
import {
  garminEcgResponseSchema,
  garminRecordsResponseSchema,
  garminRecordsSummaryResponseSchema,
  type GarminEcgResponse,
  type GarminRecord,
} from '@workspace/shared';

const BASE = '/v2/garmin-records';

export const getGarminRecords = async (
  start: string,
  end: string
): Promise<GarminRecord[]> => {
  const response = await apiCall(BASE, {
    method: 'GET',
    params: { start, end },
    // The report shows its own error with a retry.
    suppressErrorToast: true,
  });
  return garminRecordsResponseSchema.parse(response).records;
};

export const getGarminRecordsTotal = async (): Promise<number> => {
  const response = await apiCall(`${BASE}/summary`, {
    method: 'GET',
    suppressErrorToast: true,
  });
  return garminRecordsSummaryResponseSchema.parse(response).total;
};

export const getGarminEcg = async (id: string): Promise<GarminEcgResponse> => {
  const response = await apiCall(`${BASE}/ecg/${id}`, {
    method: 'GET',
    suppressErrorToast: true,
  });
  return garminEcgResponseSchema.parse(response);
};

/** The ZIP Garmin keeps of a synced workout, fetched from Garmin now. */
export const downloadGarminActivityFile = (workoutId: string): Promise<Blob> =>
  apiCall(`${BASE}/activity-file/${workoutId}`, {
    method: 'GET',
    responseType: 'blob',
    suppressErrorToast: true,
  });
