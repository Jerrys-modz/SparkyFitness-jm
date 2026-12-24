import type { GarminTreadmillPace } from '@workspace/shared';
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
