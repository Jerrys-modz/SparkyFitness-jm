import type {
  FixPastTreadmillRunsRequest,
  GarminTreadmillPace,
  PastTreadmillRuns,
} from '@workspace/shared';
import { apiCall } from '@/api/api';

export const getGarminTreadmillPace = async (): Promise<GarminTreadmillPace> =>
  apiCall('/integrations/garmin/treadmill-pace', { method: 'GET' });

export const setGarminTreadmillPace = async (
  secPerKm: number | null
): Promise<GarminTreadmillPace> =>
  apiCall('/integrations/garmin/treadmill-pace', {
    method: 'PUT',
    body: { secPerKm },
    suppressErrorToast: true,
  });

export const getPastTreadmillRuns = async (): Promise<PastTreadmillRuns> =>
  apiCall('/integrations/garmin/treadmill-pace/past-runs', { method: 'GET' });

export const fixPastTreadmillRuns = async (
  body: FixPastTreadmillRunsRequest
): Promise<{ fixed: number }> =>
  apiCall('/integrations/garmin/treadmill-pace/past-runs', {
    method: 'POST',
    body,
    suppressErrorToast: true,
  });
