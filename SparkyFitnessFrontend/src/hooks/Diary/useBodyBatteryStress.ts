import { useMemo } from 'react';
import { buildBodyBatteryStressDay } from '@workspace/shared';
import {
  useDailyHealthMetrics,
  useHealthMetricSamples,
} from '@/hooks/useGenericHealth';
import { useKineticsClock } from '@/hooks/useKineticsClock';
import { zonedDayBounds } from '@/utils/kineticsTime';

/**
 * One day's Body Battery and stress from the watch, or null when no device sent
 * either. The Diary asks for it to decide whether the card has a place in the
 * grid.
 */
export const useBodyBatteryStress = (date: string) => {
  const { timeZone } = useKineticsClock();
  const { data: bodyBatteryRows } = useHealthMetricSamples(
    'body_battery',
    date
  );
  const { data: stressRows } = useHealthMetricSamples('stress', date);
  const { data: metrics } = useDailyHealthMetrics(date);

  return useMemo(() => {
    const bounds = zonedDayBounds(date, timeZone);
    if (!bounds) return null;
    return buildBodyBatteryStressDay(
      { bodyBatteryRows, stressRows, metrics },
      { day: date, ...bounds }
    );
  }, [bodyBatteryRows, stressRows, metrics, date, timeZone]);
};
