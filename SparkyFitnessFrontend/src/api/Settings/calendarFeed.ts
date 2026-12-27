import { apiCall } from '@/api/api';
import type {
  CalendarFeedSettingsResponse,
  CreateCalendarFeedBody,
  CreateCalendarFeedResponse,
  UpdateCalendarFeedBody,
} from '@workspace/shared';

const PATH = '/v2/calendar-feed-settings';

export const getCalendarFeed = () =>
  apiCall<CalendarFeedSettingsResponse>(PATH);

/** Makes the link, or replaces it. The only answer that holds the link. */
export const createCalendarFeed = (body: CreateCalendarFeedBody) =>
  apiCall<CreateCalendarFeedResponse>(PATH, { method: 'POST', body });

export const updateCalendarFeed = (body: UpdateCalendarFeedBody) =>
  apiCall<CalendarFeedSettingsResponse>(PATH, { method: 'PATCH', body });

export const removeCalendarFeed = () =>
  apiCall<CalendarFeedSettingsResponse>(PATH, { method: 'DELETE' });
