import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  getGarminTreadmillPace,
  setGarminTreadmillPace,
} from '@/api/Settings/garminTreadmillPace';
import { useAuth } from '@/hooks/useAuth';

const garminTreadmillPaceKey = ['garminTreadmillPace'] as const;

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
