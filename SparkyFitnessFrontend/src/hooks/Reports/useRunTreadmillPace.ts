import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  getRunTreadmillPace,
  setRunTreadmillPace,
} from '@/api/Reports/runTreadmillPace';

const runTreadmillPaceKey = (entryId: string) =>
  ['runTreadmillPace', entryId] as const;

export const useRunTreadmillPace = (entryId: string, enabled: boolean) =>
  useQuery({
    queryKey: runTreadmillPaceKey(entryId),
    queryFn: () => getRunTreadmillPace(entryId),
    enabled,
    retry: false,
  });

export const useSetRunTreadmillPaceMutation = (entryId: string) => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (secPerKm: number | null) =>
      setRunTreadmillPace(entryId, secPerKm),
    onSuccess: (saved) => {
      queryClient.setQueryData(runTreadmillPaceKey(entryId), saved);
      // Paces feed the diary, the reports, best efforts and the coaches.
      return queryClient.invalidateQueries();
    },
    meta: {
      errorMessage: t(
        'reports.activityReport.beltPaceError',
        'Could not use this pace. Check that it fits the distance of the run.'
      ),
    },
  });
};
