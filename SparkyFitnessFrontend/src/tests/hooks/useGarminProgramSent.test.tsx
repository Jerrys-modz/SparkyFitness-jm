import { act, renderHook, waitFor } from '@testing-library/react';
import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { pushRunWeekToGarmin } from '@/api/Integrations/integrations';
import { useGarminProgramSentThrough } from '@/hooks/Integrations/useGarminProgramSent';
import { usePushRunWeekToGarminMutation } from '@/hooks/Integrations/useGarminWorkoutPush';
import { garminKeys } from '@/api/keys/integrations';

let mockStatus: { isLinked: boolean; accountKey?: string };
let mockProgram: { program_id: string; start_date: string | null } | null;
let mockActingOnBehalf = false;

jest.mock('@/api/Integrations/integrations', () => ({
  pushRunWeekToGarmin: jest.fn(),
}));
jest.mock('@/api/Settings/externalProviderService', () => ({
  fetchGarminStatus: async () => mockStatus,
}));
jest.mock('@/contexts/ActiveUserContext', () => ({
  useActiveUser: () => ({ isActingOnBehalf: mockActingOnBehalf }),
}));
jest.mock('@/hooks/Exercises/useRunProgram', () => ({
  useRunProgram: () => ({ program: mockProgram }),
}));
jest.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: jest.fn() }),
}));
jest.mock('react-i18next', () =>
  jest.requireActual('@/tests/mocks/reactI18next')
);

const sentDays = (...days: string[]) => ({
  status: 'pushed',
  workouts: days.map((date) => ({
    date,
    name: date,
    workoutId: 1,
    replaced: false,
  })),
});

const setup = () => {
  const client = new QueryClient();
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const view = renderHook(
    () => ({
      through: useGarminProgramSentThrough(),
      send: usePushRunWeekToGarminMutation('program'),
    }),
    { wrapper }
  );
  const ready = () =>
    waitFor(() =>
      expect(client.getQueryData(garminKeys.status)).toEqual(mockStatus)
    );
  const switchAccount = async (status: typeof mockStatus) => {
    mockStatus = status;
    await act(() => client.invalidateQueries({ queryKey: garminKeys.status }));
  };
  return { ...view, ready, switchAccount };
};

describe('the day a program was sent to Garmin through', () => {
  beforeEach(() => {
    window.localStorage.clear();
    mockStatus = { isLinked: true, accountKey: 'account-a' };
    mockProgram = { program_id: 'plan-1', start_date: '2026-12-01' };
    mockActingOnBehalf = false;
    (pushRunWeekToGarmin as jest.Mock).mockResolvedValue(
      sentDays('2026-12-08', '2026-12-20')
    );
  });

  it('belongs to the program and the linked account', async () => {
    const { result, rerender, ready, switchAccount } = setup();
    await ready();
    await act(() => result.current.send.mutateAsync(false));
    expect(result.current.through).toBe('2026-12-20');

    mockProgram = { program_id: 'plan-2', start_date: '2026-12-01' };
    rerender();
    expect(result.current.through).toBeNull();

    mockProgram = { program_id: 'plan-1', start_date: '2026-12-01' };
    rerender();
    expect(result.current.through).toBe('2026-12-20');

    const shows = (day: string | null) =>
      waitFor(() => expect(result.current.through).toBe(day));
    await switchAccount({ isLinked: true, accountKey: 'account-b' });
    await shows(null);
    await switchAccount({ isLinked: true, accountKey: 'account-a' });
    await shows('2026-12-20');
    await switchAccount({ isLinked: false });
    await shows(null);
  });

  it('is kept for the program the send started with', async () => {
    const { result, rerender, ready } = setup();
    await ready();
    let finish: (value: unknown) => void = () => undefined;
    (pushRunWeekToGarmin as jest.Mock).mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    let sending: Promise<unknown> = Promise.resolve();
    await act(async () => {
      sending = result.current.send.mutateAsync(false);
    });
    mockProgram = { program_id: 'plan-2', start_date: null };
    rerender();
    await act(async () => {
      finish(sentDays('2026-12-20'));
      await sending;
    });
    expect(result.current.through).toBeNull();
    mockProgram = { program_id: 'plan-1', start_date: '2026-12-01' };
    rerender();
    expect(result.current.through).toBe('2026-12-20');
  });

  it('ignores the older marker that named no program, and clears it', async () => {
    window.localStorage.setItem('garminProgramSentThrough', '2027-01-31');
    const { result, ready } = setup();
    await ready();
    expect(result.current.through).toBeNull();
    await act(() => result.current.send.mutateAsync(false));
    expect(result.current.through).toBe('2026-12-20');
    expect(window.localStorage.getItem('garminProgramSentThrough')).toBeNull();
  });

  it('is not shown while acting for someone else', async () => {
    const { result, rerender, ready } = setup();
    await ready();
    await act(() => result.current.send.mutateAsync(false));
    mockActingOnBehalf = true;
    rerender();
    expect(result.current.through).toBeNull();
  });
});
