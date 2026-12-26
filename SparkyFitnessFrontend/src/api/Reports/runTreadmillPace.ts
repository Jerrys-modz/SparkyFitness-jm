import type { RunTreadmillPace } from '@workspace/shared';
import { apiCall } from '@/api/api';

export const getRunTreadmillPace = async (
  entryId: string
): Promise<RunTreadmillPace> =>
  apiCall(`/integrations/garmin/treadmill-pace/runs/${entryId}`, {
    method: 'GET',
  });

export const setRunTreadmillPace = async (
  entryId: string,
  secPerKm: number | null
): Promise<RunTreadmillPace> =>
  apiCall(`/integrations/garmin/treadmill-pace/runs/${entryId}`, {
    method: 'PUT',
    body: { secPerKm },
    suppressErrorToast: true,
  });
