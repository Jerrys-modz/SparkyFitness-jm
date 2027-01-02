import { useQuery } from '@tanstack/react-query';
import { fetchGarminLink } from '../services/api/garminApi';
import { garminLinkedQueryKey } from './queryKeys';

/** The person's Garmin link on the active server, shared by everything that asks. */
export const useGarminLink = () =>
  useQuery({
    queryKey: garminLinkedQueryKey,
    queryFn: fetchGarminLink,
    retry: false,
    staleTime: 5 * 60 * 1000,
  });
