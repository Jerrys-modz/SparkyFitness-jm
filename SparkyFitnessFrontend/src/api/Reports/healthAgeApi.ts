import { apiCall } from '@/api/api';
import {
  healthAgeResponseSchema,
  type HealthAgeResponse,
} from '@workspace/shared';

export const getHealthAge = async (): Promise<HealthAgeResponse> => {
  const response = await apiCall('/v2/reports/health-age', {
    method: 'GET',
    // The card shows its own error.
    suppressErrorToast: true,
  });
  return healthAgeResponseSchema.parse(response);
};
