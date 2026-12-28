import {
  widgetLayoutsResponseSchema,
  type SyncWidgetLayoutsBody,
  type WidgetLayoutsResponse,
} from '@workspace/shared';

import type { ServerConfig } from '../storage';
import { apiFetch } from './apiClient';

const SERVICE = 'Widget Layouts API';

/** Both take the server they were read for: a switch midway must not redirect them. */
export async function fetchWidgetLayouts(
  serverConfig: ServerConfig
): Promise<WidgetLayoutsResponse> {
  return widgetLayoutsResponseSchema.parse(
    await apiFetch<unknown>({
      endpoint: '/api/v2/widget-layouts',
      serviceName: SERVICE,
      operation: 'fetch widgets',
      serverConfig,
    })
  );
}

export async function sendWidgetLayouts(
  serverConfig: ServerConfig,
  body: SyncWidgetLayoutsBody
): Promise<WidgetLayoutsResponse> {
  return widgetLayoutsResponseSchema.parse(
    await apiFetch<unknown>({
      endpoint: '/api/v2/widget-layouts/sync',
      serviceName: SERVICE,
      operation: 'save widgets',
      method: 'POST',
      body,
      serverConfig,
    })
  );
}
