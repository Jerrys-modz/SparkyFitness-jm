import { useQuery } from '@tanstack/react-query';
import { getHealthAge } from '@/api/Reports/healthAgeApi';
import { reportKeys } from '@/api/keys/reports';
import { useActiveUser } from '@/contexts/ActiveUserContext';

export function useHealthAge() {
  const { activeUserId } = useActiveUser();
  return useQuery({
    queryKey: reportKeys.healthAge(activeUserId ?? undefined),
    queryFn: getHealthAge,
    // Worked out from entries that change on other screens.
    staleTime: 0,
  });
}
