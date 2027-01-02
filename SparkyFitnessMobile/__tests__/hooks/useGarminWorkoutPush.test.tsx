import { act, renderHook } from '@testing-library/react-native';
import Toast from 'react-native-toast-message';
import { useSendPresetToGarmin } from '../../src/hooks/useGarminWorkoutPush';
import { pushStrengthWorkoutToGarmin } from '../../src/services/api/garminApi';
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

describe('a workout of the same name made on Garmin', () => {
  beforeEach(() => jest.clearAllMocks());

  it.each([true, undefined])(
    'is mentioned only when it was left alone (%s)',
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
});
