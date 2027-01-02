import { act, renderHook } from '@testing-library/react';
import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  pushRunWeekToGarmin,
  pushStrengthPlanToGarmin,
  pushStrengthWorkoutToGarmin,
} from '@/api/Integrations/integrations';
import {
  usePushRunWeekToGarminMutation,
  usePushStrengthPlanToGarminMutation,
  usePushStrengthWorkoutToGarminMutation,
} from '@/hooks/Integrations/useGarminWorkoutPush';

const mockToast = jest.fn();

jest.mock('@/api/Integrations/integrations', () => ({
  pushRunWeekToGarmin: jest.fn(),
  pushRunWorkoutToGarmin: jest.fn(),
  pushStrengthPlanToGarmin: jest.fn(),
  pushStrengthWorkoutToGarmin: jest.fn(),
}));
jest.mock('@/api/Settings/externalProviderService', () => ({
  fetchGarminStatus: jest.fn(),
}));
jest.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: mockToast }),
}));
jest.mock('react-i18next', () =>
  jest.requireActual('@/tests/mocks/reactI18next')
);

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>
    {children}
  </QueryClientProvider>
);

const shown = (): string => mockToast.mock.calls[0]?.[0].description;

describe('what a finished send to Garmin says', () => {
  beforeEach(() => mockToast.mockReset());

  it.each([true, undefined])(
    'mentions a same-name workout only when it was left alone (%s)',
    async (keptExisting) => {
      (pushStrengthWorkoutToGarmin as jest.Mock).mockResolvedValue({
        status: 'pushed',
        workoutId: 1,
        date: '2026-12-05',
        name: 'Push A',
        exercises: 1,
        unmatched: [],
        keptExisting,
      });
      const { result } = renderHook(
        () => usePushStrengthWorkoutToGarminMutation(),
        { wrapper }
      );
      await act(() =>
        result.current.mutateAsync({ presetId: 1, date: '2026-12-05' })
      );
      expect(shown().includes('It was left as it is')).toBe(
        keptExisting === true
      );
    }
  );

  it('mentions it once for a week of runs', async () => {
    const run = { workoutId: 1, replaced: false, keptExisting: true };
    (pushRunWeekToGarmin as jest.Mock).mockResolvedValue({
      status: 'pushed',
      workouts: [
        { ...run, date: '2026-12-05', name: 'a' },
        { ...run, date: '2026-12-06', name: 'b' },
      ],
    });
    const { result } = renderHook(() => usePushRunWeekToGarminMutation(), {
      wrapper,
    });
    await act(() => result.current.mutateAsync(false));
    expect(shown().split('It was left as it is')).toHaveLength(2);
  });

  it('says what is left when Garmin stopped part way', async () => {
    (pushStrengthPlanToGarmin as jest.Mock).mockResolvedValue({
      status: 'pushed',
      from: '2026-12-05',
      to: '2026-12-06',
      workouts: [
        {
          name: 'A',
          workoutId: 1,
          days: 2,
          replaced: false,
          unmatched: [],
          superseded: true,
        },
      ],
      skipped: ['Carry day'],
      partial: true,
      stoppedReason: 'rate_limited',
      remainingWorkouts: 3,
      notSent: [],
    });
    const { result } = renderHook(() => usePushStrengthPlanToGarminMutation(), {
      wrapper,
    });
    await act(() => result.current.mutateAsync({ planId: 1 }));
    const text = shown();
    expect(text).toContain('3 workouts are still to send');
    expect(text).toContain('Garmin asked to slow down');
    expect(text).toContain('Not sent: Carry day');
    expect(text).toContain('A newer send was already on Garmin');
    expect(mockToast.mock.calls[0]?.[0].title).toBe(
      'Partly sent to Garmin Connect'
    );
  });
});
