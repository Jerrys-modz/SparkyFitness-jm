import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { runWatchNumbers } from '@workspace/shared';
import { fetchExerciseEntry } from '../services/api/exerciseStatsApi';
import { getTodayDate, normalizeDate } from '../utils/dateUtils';
import { recentRuns } from '../utils/runVideo';
import { cardioSessionDetailQueryKey } from './queryKeys';
import { useCardioSessions } from './useCardioSessions';

/**
 * The newest runs, and what the watch measured on the picked one. A run logged
 * today is picked at first, since a video is usually from the same day.
 */
export function useRunWatchNumbers() {
  const { sessions, distanceUnit } = useCardioSessions('30d');
  const runs = useMemo(() => recentRuns(sessions), [sessions]);
  const [picked, setPicked] = useState<string | null | undefined>(undefined);
  const newest = runs[0];
  const fromToday =
    newest && normalizeDate(newest.entryDate) === getTodayDate()
      ? newest.id
      : null;
  const runId = picked === undefined ? fromToday : picked;

  const entry = useQuery({
    queryKey: cardioSessionDetailQueryKey('entry', runId ?? ''),
    queryFn: () => fetchExerciseEntry(runId ?? ''),
    enabled: runId !== null,
  });
  const watch = useMemo(
    () =>
      runId !== null && entry.data
        ? runWatchNumbers({ ...entry.data, cadence: entry.data.avg_cadence })
        : null,
    [runId, entry.data]
  );

  return {
    runs,
    runId,
    setRunId: setPicked,
    watch,
    distanceUnit,
    /** The picked run loaded, and no watch measured its form. */
    nothingMeasured: runId !== null && entry.isSuccess && watch === null,
    isError: runId !== null && entry.isError,
  };
}
