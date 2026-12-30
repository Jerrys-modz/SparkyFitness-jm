import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { HttpApiError } from '@/api/api';
import {
  downloadGarminActivityFile,
  getGarminEcg,
  getGarminRecords,
  getGarminRecordsTotal,
} from '@/api/Reports/garminRecordsApi';
import { reportKeys } from '@/api/keys/reports';
import { downloadBlob } from '@/components/share/shareImage';
import { useActiveUser } from '@/contexts/ActiveUserContext';
import { useToast } from '@/hooks/use-toast';

export function useGarminRecords(start: string, end: string) {
  const { activeUserId, isActingOnBehalf } = useActiveUser();
  return useQuery({
    queryKey: reportKeys.garminRecords(start, end, activeUserId ?? undefined),
    queryFn: () => getGarminRecords(start, end),
    enabled: !isActingOnBehalf,
  });
}

/**
 * Whether there is anything to show in Reports > Garmin. False for someone
 * acting for the owner, and on a server older than the route.
 */
export function useHasGarminRecords(): boolean {
  const { activeUserId, isActingOnBehalf } = useActiveUser();
  const { data } = useQuery({
    queryKey: reportKeys.garminRecordsTotal(activeUserId ?? undefined),
    queryFn: getGarminRecordsTotal,
    enabled: !isActingOnBehalf,
    retry: false,
  });
  return !isActingOnBehalf && (data ?? 0) > 0;
}

export function useGarminEcg(id: string) {
  const { activeUserId } = useActiveUser();
  return useQuery({
    queryKey: reportKeys.garminEcg(id, activeUserId ?? undefined),
    queryFn: () => getGarminEcg(id),
    // A recording never changes.
    staleTime: Infinity,
  });
}

export function useDownloadGarminActivityFile() {
  const { t } = useTranslation();
  const { toast } = useToast();
  return useMutation({
    mutationFn: downloadGarminActivityFile,
    onSuccess: (blob, workoutId) =>
      downloadBlob(blob, `garmin-${workoutId}.zip`),
    onError: (error) =>
      toast({
        title: t(
          'garminRecords.fileFailed',
          'Could not download the original file'
        ),
        description:
          error instanceof HttpApiError && error.status === 404
            ? t(
                'garminRecords.fileMissing',
                'Garmin has no original file for this workout.'
              )
            : t(
                'garminRecords.fileRetry',
                'Garmin did not answer as expected. Try again later.'
              ),
        variant: 'destructive',
      }),
  });
}
