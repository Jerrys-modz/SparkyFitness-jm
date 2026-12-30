import { useQuery } from '@tanstack/react-query';
import {
  fetchGarminEcg,
  fetchGarminRecords,
  fetchGarminRecordsTotal,
} from '../services/api/garminRecordsApi';
import {
  garminEcgQueryKey,
  garminRecordsQueryKey,
  garminRecordsTotalQueryKey,
} from './queryKeys';

export function useGarminRecords(start: string, end: string) {
  return useQuery({
    queryKey: garminRecordsQueryKey(start, end),
    queryFn: () => fetchGarminRecords(start, end),
  });
}

/** Whether Reports links to the Garmin records; false on an older server. */
export function useHasGarminRecords(enabled: boolean): boolean {
  const { data } = useQuery({
    queryKey: garminRecordsTotalQueryKey,
    queryFn: fetchGarminRecordsTotal,
    enabled,
    retry: false,
  });
  return (data ?? 0) > 0;
}

export function useGarminEcg(id: string) {
  return useQuery({
    queryKey: garminEcgQueryKey(id),
    queryFn: () => fetchGarminEcg(id),
  });
}
