import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CalendarFeedSettingsResponse } from '@workspace/shared';
import {
  createCalendarFeed,
  fetchCalendarFeed,
  removeCalendarFeed,
  updateCalendarFeed,
} from '../services/api/calendarFeedApi';
import { ApiError } from '../services/api/errors';
import { calendarFeedQueryKey } from './queryKeys';
import { useRefetchOnFocus } from './useRefetchOnFocus';

export function useCalendarFeed(enabled: boolean) {
  const query = useQuery({
    queryKey: calendarFeedQueryKey,
    queryFn: fetchCalendarFeed,
    enabled,
  });
  useRefetchOnFocus(query.refetch, enabled);
  const serverTooOld =
    query.error instanceof ApiError && query.error.statusCode === 404;
  return {
    settings: query.data,
    isLoading: query.isLoading,
    isError: query.isError && !serverTooOld,
    serverTooOld,
    refetch: query.refetch,
  };
}

/**
 * Create, change and remove the calendar link. The link itself stays out of
 * the query cache: it is a password, and only the screen that made it needs it.
 */
export function useCalendarFeedActions(onError: () => void) {
  const queryClient = useQueryClient();
  const onSuccess = ({ feed, private_address }: CalendarFeedSettingsResponse) =>
    queryClient.setQueryData<CalendarFeedSettingsResponse>(
      calendarFeedQueryKey,
      { feed, private_address }
    );
  return {
    create: useMutation({
      mutationFn: createCalendarFeed,
      onSuccess,
      onError,
      gcTime: 0,
    }),
    update: useMutation({
      mutationFn: updateCalendarFeed,
      onSuccess,
      onError,
    }),
    remove: useMutation({
      mutationFn: removeCalendarFeed,
      onSuccess,
      onError,
    }),
  };
}
