import { useQuery } from '@tanstack/react-query';
import {
  buildBodyBatteryStressDay,
  dayToUtcRange,
  isValidTimeZone,
} from '@workspace/shared';
import { useMemo } from 'react';

import { fetchBodyBatteryStress } from '../services/api/healthSamplesApi';
import { getDeviceTimezone } from '../utils/dateUtils';
import { usePreferences } from './usePreferences';
import { bodyBatteryStressQueryKey } from './queryKeys';
import { useRefetchOnFocus } from './useRefetchOnFocus';

/**
 * One day's Body Battery and stress from the watch, or null when no device sent
 * either. The server files readings by day in the profile time zone, so the
 * day's edges and `timeZone` for its clock labels are that zone's.
 */
export function useBodyBatteryStress(date: string, enabled = true) {
  const { preferences } = usePreferences();
  const profileZone = preferences?.timezone;
  const timeZone =
    profileZone && isValidTimeZone(profileZone)
      ? profileZone
      : getDeviceTimezone();
  const { data, refetch } = useQuery({
    queryKey: bodyBatteryStressQueryKey(date),
    queryFn: () => fetchBodyBatteryStress(date),
    enabled,
  });
  useRefetchOnFocus(refetch, enabled);

  const day = useMemo(() => {
    if (!data) return null;
    const { start, end } = dayToUtcRange(date, timeZone);
    return buildBodyBatteryStressDay(data, {
      day: date,
      startMs: start.getTime(),
      endMs: end.getTime(),
    });
  }, [data, date, timeZone]);

  return { day, timeZone };
}
