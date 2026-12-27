import type {
  CalendarFeedSettingsResponse,
  CreateCalendarFeedBody,
  CreateCalendarFeedResponse,
  UpdateCalendarFeedBody,
} from '@workspace/shared';
import { apiFetch } from './apiClient';

const SERVICE = 'Calendar Link API';
const ROOT = '/api/v2/calendar-feed-settings';

export const fetchCalendarFeed = () =>
  apiFetch<CalendarFeedSettingsResponse>({
    endpoint: ROOT,
    serviceName: SERVICE,
    operation: 'fetch calendar link settings',
  });

/** Makes the link, or replaces it. The only answer that holds the link. */
export const createCalendarFeed = (body: CreateCalendarFeedBody) =>
  apiFetch<CreateCalendarFeedResponse>({
    endpoint: ROOT,
    serviceName: SERVICE,
    operation: 'create calendar link',
    method: 'POST',
    body,
  });

export const updateCalendarFeed = (body: UpdateCalendarFeedBody) =>
  apiFetch<CalendarFeedSettingsResponse>({
    endpoint: ROOT,
    serviceName: SERVICE,
    operation: 'update calendar link',
    method: 'PATCH',
    body,
  });

export const removeCalendarFeed = () =>
  apiFetch<CalendarFeedSettingsResponse>({
    endpoint: ROOT,
    serviceName: SERVICE,
    operation: 'remove calendar link',
    method: 'DELETE',
  });
