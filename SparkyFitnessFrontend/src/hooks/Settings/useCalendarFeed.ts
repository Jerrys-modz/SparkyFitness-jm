import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CalendarFeedSettingsResponse } from '@workspace/shared';
import { calendarFeedKeys } from '@/api/keys/settings';
import {
  createCalendarFeed,
  getCalendarFeed,
  removeCalendarFeed,
  updateCalendarFeed,
} from '@/api/Settings/calendarFeed';

export const useCalendarFeed = (enabled: boolean) =>
  useQuery({
    queryKey: calendarFeedKeys.all,
    queryFn: getCalendarFeed,
    enabled,
  });

/**
 * Create, change and remove the calendar link. The link itself stays out of
 * the query cache: it is a password, and only the card that made it needs it.
 */
export const useCalendarFeedActions = () => {
  const queryClient = useQueryClient();
  const store = ({ feed, private_address }: CalendarFeedSettingsResponse) =>
    queryClient.setQueryData<CalendarFeedSettingsResponse>(
      calendarFeedKeys.all,
      { feed, private_address }
    );
  return {
    create: useMutation({
      mutationFn: createCalendarFeed,
      onSuccess: store,
      gcTime: 0,
    }),
    update: useMutation({ mutationFn: updateCalendarFeed, onSuccess: store }),
    remove: useMutation({ mutationFn: removeCalendarFeed, onSuccess: store }),
  };
};
