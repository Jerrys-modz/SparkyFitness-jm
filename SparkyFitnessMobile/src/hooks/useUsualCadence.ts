import { useMemo } from 'react';
import { usualCadence } from '@workspace/shared';
import { runFormTrend } from '../utils/runningForm';
import { useCardioSessions } from './useCardioSessions';

/**
 * The person's usual running cadence, from the same figures as the Running
 * form card: the average of their last ten outdoor and treadmill runs, or null
 * with fewer than three.
 */
export function useUsualCadence(enabled: boolean): number | null {
  const { sessions } = useCardioSessions('90d', enabled);
  return useMemo(
    () =>
      enabled
        ? usualCadence(runFormTrend(sessions).cadence?.values ?? [])
        : null,
    [enabled, sessions]
  );
}
