import { act, renderHook } from '@testing-library/react-native';
import Toast from 'react-native-toast-message';
import {
  useSendPresetToGarmin,
  useSendStrengthPlanToGarmin,
} from '../../src/hooks/useGarminWorkoutPush';
import {
  pushStrengthPlanToGarmin,
  pushStrengthWorkoutToGarmin,
} from '../../src/services/api/garminApi';
import { createQueryWrapper, createTestQueryClient } from './queryTestUtils';

jest.mock('../../src/services/api/garminApi', () => ({
  fetchGarminLinked: jest.fn(),
  pushRunWeekToGarmin: jest.fn(),
  pushRunWorkoutToGarmin: jest.fn(),
  pushStrengthPlanToGarmin: jest.fn(),
  pushStrengthWorkoutToGarmin: jest.fn(),
}));

const shown = (): string =>
  (Toast.show as jest.Mock).mock.calls[0]?.[0].text2 ?? '';

describe('what a finished send to Garmin says', () => {
  beforeEach(() => jest.clearAllMocks());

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
      const { result } = await renderHook(() => useSendPresetToGarmin(), {
        wrapper: createQueryWrapper(createTestQueryClient()),
      });
      await act(async () => {
        await result.current.mutateAsync({ presetId: '1', date: '2026-12-05' });
      });
      expect(shown().includes('It was left as it is')).toBe(
        keptExisting === true
      );
    }
  );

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
    const { result } = await renderHook(() => useSendStrengthPlanToGarmin(), {
      wrapper: createQueryWrapper(createTestQueryClient()),
    });
    await act(async () => {
      await result.current.mutateAsync('1');
    });
    const text = shown();
    expect(text).toContain('3 workouts are still to send');
    expect(text).toContain('Garmin asked to slow down');
    expect(text).toContain('Not sent: Carry day');
    expect(text).toContain('A newer send was already on Garmin');
    expect((Toast.show as jest.Mock).mock.calls[0]?.[0].text1).toBe(
      'Partly sent to Garmin Connect'
    );
  });
});
