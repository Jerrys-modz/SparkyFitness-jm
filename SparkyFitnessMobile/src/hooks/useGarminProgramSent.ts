import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery, type QueryClient } from '@tanstack/react-query';
import { garminProgramSentScope } from '@workspace/shared';
import { useRunProgram } from '../services/runProgramService';
import { useGarminLink } from './useGarminLink';

/** Before it was kept per program and account; there is no telling whose it was. */
const UNSCOPED_KEY = 'garminProgramSentThrough';
const storageKey = (scope: string) => `${UNSCOPED_KEY}:${scope}`;
const queryKey = (scope: string | null) =>
  ['garminProgramSentThrough', scope] as const;

/**
 * The active server, the linked Garmin account and the person's program, as
 * one key. Null while any of them is unknown or missing.
 */
export function useGarminProgramSentScope(): string | null {
  const { program } = useRunProgram();
  const { data: link } = useGarminLink();
  if (!link?.canSend || !link.serverId) return null;
  return garminProgramSentScope({
    serverId: link.serverId,
    accountKey: link.accountKey,
    program,
  });
}

/**
 * The last day (YYYY-MM-DD) of the current run program sent to the linked
 * Garmin account in one go, remembered on this phone only so the Diary stops
 * offering to send what is already on that calendar. Null when nothing was.
 */
export function useGarminProgramSentThrough(): string | null {
  const scope = useGarminProgramSentScope();
  const query = useQuery({
    queryKey: queryKey(scope),
    queryFn: async () =>
      scope ? await AsyncStorage.getItem(storageKey(scope)) : null,
    enabled: scope !== null,
    staleTime: Infinity,
  });
  return scope ? (query.data ?? null) : null;
}

/**
 * Remembers that the program was sent through `lastDay` (keeps the later day).
 * `scope` is the one from when the send started.
 */
export async function rememberProgramSentToGarmin(
  queryClient: QueryClient,
  scope: string | null,
  lastDay: string
): Promise<void> {
  if (!scope) return;
  const current = await AsyncStorage.getItem(storageKey(scope));
  const next = current && current > lastDay ? current : lastDay;
  await AsyncStorage.setItem(storageKey(scope), next);
  queryClient.setQueryData(queryKey(scope), next);
  await AsyncStorage.removeItem(UNSCOPED_KEY);
}
