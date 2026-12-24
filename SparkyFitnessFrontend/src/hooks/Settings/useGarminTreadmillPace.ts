import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  fixPastTreadmillRuns,
  getGarminTreadmillPace,
  getPastTreadmillRuns,
  setGarminTreadmillPace,
} from '@/api/Settings/garminTreadmillPace';
import { useAuth } from '@/hooks/useAuth';

const garminTreadmillPaceKey = ['garminTreadmillPace'] as const;
const pastTreadmillRunsKey = ['pastTreadmillRuns'] as const;

export const useGarminTreadmillPace = (enabled: boolean) => {
  const { user } = useAuth();
  return useQuery({
    queryKey: garminTreadmillPaceKey,
    queryFn: getGarminTreadmillPace,
    enabled: enabled && !!user,
    retry: false,
  });
};

export const useSetGarminTreadmillPaceMutation = () => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (secPerKm: number | null) => setGarminTreadmillPace(secPerKm),
    onSuccess: (saved) =>
      queryClient.setQueryData(garminTreadmillPaceKey, saved),
    meta: {
      errorMessage: t(
        'integrations.garminTreadmillPaceError',
        'Could not save the treadmill pace.'
      ),
    },
  });
};

export const usePastTreadmillRuns = (secPerKm: number) =>
  useQuery({
    queryKey: [...pastTreadmillRunsKey, secPerKm],
    queryFn: getPastTreadmillRuns,
    retry: false,
  });

export const useFixPastTreadmillRunsMutation = () => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fixPastTreadmillRuns,
    // Paces feed the diary, the reports, best efforts and the coaches.
    onSuccess: () => queryClient.invalidateQueries(),
    meta: {
      successMessage: t(
        'integrations.garminPastRunsDone',
        'Your past treadmill runs are fixed.'
      ),
      errorMessage: t(
        'integrations.garminPastRunsError',
        'Could not fix the runs. Nothing was changed.'
      ),
    },
  });
};
