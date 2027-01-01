import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  getGarminCourseFeatures,
  getGarminCourses,
  getGarminMultiDayActivities,
  pushOneRepMaxesToGarmin,
} from '@/api/Integrations/garminAccount';
import { garminKeys } from '@/api/keys/integrations';
import { useAuth } from '@/hooks/useAuth';

// Read live from Garmin, which limits how often an account may be asked.
const GARMIN_STALE_MS = 60 * 60 * 1000;

export const usePushOneRepMaxesMutation = () => {
  const { t } = useTranslation();
  return useMutation({
    mutationFn: pushOneRepMaxesToGarmin,
    meta: {
      errorMessage: t(
        'integrations.garminOneRepMaxError',
        'Could not send your one-rep maxes to Garmin.'
      ),
    },
  });
};

export const useGarminCourses = (enabled: boolean) => {
  const userId = useAuth().user?.activeUserId;
  return useQuery({
    queryKey: garminKeys.courses(userId),
    queryFn: getGarminCourses,
    enabled,
    retry: false,
  });
};

export const useGarminCourseFeatures = (
  courseId: number | null,
  enabled: boolean
) => {
  const userId = useAuth().user?.activeUserId;
  return useQuery({
    queryKey: garminKeys.courseFeatures(courseId ?? 0, userId),
    queryFn: () => getGarminCourseFeatures(courseId ?? 0),
    enabled: enabled && courseId !== null,
    staleTime: GARMIN_STALE_MS,
    retry: false,
  });
};

export const useGarminMultiDayActivities = (enabled: boolean) => {
  const userId = useAuth().user?.activeUserId;
  return useQuery({
    queryKey: garminKeys.multiDay(userId),
    queryFn: getGarminMultiDayActivities,
    enabled,
    staleTime: GARMIN_STALE_MS,
    retry: false,
  });
};
