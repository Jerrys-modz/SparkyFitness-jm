import { useSyncExternalStore } from 'react';
import { useQuery } from '@tanstack/react-query';
import { garminProgramSentScope } from '@workspace/shared';
import { garminKeys } from '@/api/keys/integrations';
import { fetchGarminStatus } from '@/api/Settings/externalProviderService';
import { useActiveUser } from '@/contexts/ActiveUserContext';
import { useRunProgram } from '@/hooks/Exercises/useRunProgram';

/** Before it was kept per program and account; there is no telling whose it was. */
const UNSCOPED_KEY = 'garminProgramSentThrough';
const storageKey = (scope: string) => `${UNSCOPED_KEY}:${scope}`;
const listeners = new Set<() => void>();

const read = (scope: string | null): string | null => {
  if (!scope) return null;
  try {
    return window.localStorage.getItem(storageKey(scope));
  } catch {
    return null;
  }
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
};

/**
 * The person's own program and linked Garmin account, as one key. Null while
 * either is unknown or missing, and while acting for someone else.
 */
export const useGarminProgramSentScope = (): string | null => {
  const { isActingOnBehalf } = useActiveUser();
  const { program } = useRunProgram(!isActingOnBehalf);
  const { data: garmin } = useQuery({
    queryKey: garminKeys.status,
    queryFn: fetchGarminStatus,
    enabled: !isActingOnBehalf,
  });
  if (isActingOnBehalf || !garmin?.isLinked) return null;
  return garminProgramSentScope({ accountKey: garmin.accountKey, program });
};

/**
 * The last day (YYYY-MM-DD) of the current run program sent to the linked
 * Garmin account in one go, remembered in this browser only so the Diary stops
 * offering to send what is already on that calendar. Null when nothing was.
 */
export const useGarminProgramSentThrough = (): string | null => {
  const scope = useGarminProgramSentScope();
  return useSyncExternalStore(
    subscribe,
    () => read(scope),
    () => null
  );
};

/**
 * Remembers that the program was sent through `lastDay` (keeps the later day).
 * `scope` is the one from when the send started.
 */
export const rememberProgramSentToGarmin = (
  scope: string | null,
  lastDay: string
): void => {
  if (!scope) return;
  const current = read(scope);
  const next = current && current > lastDay ? current : lastDay;
  try {
    window.localStorage.setItem(storageKey(scope), next);
    window.localStorage.removeItem(UNSCOPED_KEY);
  } catch {
    return;
  }
  listeners.forEach((listener) => listener());
};
