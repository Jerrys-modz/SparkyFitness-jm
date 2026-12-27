import {
  healthAgeResponseSchema,
  type HealthAgeResponse,
} from '@workspace/shared';
import { apiFetch } from './apiClient';

export const fetchHealthAge = async (): Promise<HealthAgeResponse> =>
  healthAgeResponseSchema.parse(
    await apiFetch<unknown>({
      endpoint: '/api/v2/reports/health-age',
      serviceName: 'Health Age API',
      operation: 'fetch health age',
    })
  );
