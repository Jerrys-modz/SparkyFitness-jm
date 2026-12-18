import { act, renderHook } from '@testing-library/react-native';
import type { PresetSessionResponse } from '@workspace/shared';
import type { WatchContextPayload } from '../../modules/watch-connectivity';
import { useGarminWorkoutFeed } from '../../src/hooks/useGarminWorkoutFeed';
import {
  getGarminWorkoutTopic,
  rememberGarminPush,
} from '../../src/services/garminWorkoutFeed';
import {
  __resetActiveWorkoutStoreForTests,
  useActiveWorkoutStore,
} from '../../src/stores/activeWorkoutStore';

jest.mock('../../modules/watch-connectivity', () => ({
  __esModule: true,
  default: { isSupported: jest.fn(() => false) },
}));

const mockPublish = jest.fn(() => Promise.resolve());
jest.mock('../../src/services/garminSync', () => ({
  ...jest.requireActual('../../src/services/garminSync'),
  getGarminSync: () => ({ publish: mockPublish }),
}));

jest.mock('../../src/hooks/usePreferences', () => ({
  usePreferences: () => ({ preferences: { default_weight_unit: 'lbs' } }),
}));

const context = {
  pushedAt: 1,
  today: '2026-12-05',
  history: [],
  ackedClientIds: [],
  failedClientIds: [],
  energyUnit: 'kcal',
  workoutServerId: 'server-1',
} as unknown as WatchContextPayload;

function makeSession(): PresetSessionResponse {
  return {
    type: 'preset',
    id: 'session-1',
    name: 'Legs',
    exercises: [
      {
        id: 'entry-1',
        exercise_id: 'ex-1',
        exercise_snapshot: { id: 'ex-1', name: 'Squat' },
        superset_group: null,
        sets: [
          {
            id: 101,
            set_number: 1,
            set_type: 'normal',
            reps: 5,
            weight: 100,
            duration: null,
            distance: null,
            rest_time: 120,
            notes: null,
            rpe: null,
          },
        ],
      },
    ],
  } as unknown as PresetSessionResponse;
}

describe('useGarminWorkoutFeed', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    __resetActiveWorkoutStoreForTests();
    rememberGarminPush(context, 4);
  });

  it('publishes the live session with the last context push', () => {
    renderHook(() => useGarminWorkoutFeed(true));
    mockPublish.mockClear();

    act(() => {
      useActiveWorkoutStore.getState().startWorkout(makeSession());
    });

    expect(mockPublish).toHaveBeenCalledTimes(1);
    const [snapshot, epoch] = mockPublish.mock.calls[0] as unknown as [
      { topics: { workout?: { active: boolean; unit?: string } } },
      number,
    ];
    expect(epoch).toBe(4);
    expect(snapshot.topics.workout).toMatchObject({
      active: true,
      sessionId: 'session-1',
      unit: 'lb',
    });
    expect(getGarminWorkoutTopic()).toMatchObject({ active: true });
  });

  it('clears the watch when the workout ends', () => {
    renderHook(() => useGarminWorkoutFeed(true));
    act(() => {
      useActiveWorkoutStore.getState().startWorkout(makeSession());
    });
    mockPublish.mockClear();

    act(() => {
      useActiveWorkoutStore.getState().clearWorkout();
    });

    expect(mockPublish).toHaveBeenCalledTimes(1);
    const [snapshot] = mockPublish.mock.calls[0] as unknown as [
      { topics: { workout?: unknown } },
    ];
    expect(snapshot.topics.workout).toEqual({ active: false });
  });

  it('tells the watch to drop its recording when the workout is discarded', () => {
    renderHook(() => useGarminWorkoutFeed(true));
    act(() => {
      useActiveWorkoutStore.getState().startWorkout(makeSession());
    });
    mockPublish.mockClear();

    act(() => {
      useActiveWorkoutStore.getState().clearWorkout({ discarded: true });
    });

    expect(mockPublish).toHaveBeenCalledTimes(1);
    const [snapshot] = mockPublish.mock.calls[0] as unknown as [
      { topics: { workout?: unknown } },
    ];
    expect(snapshot.topics.workout).toEqual({
      active: false,
      discarded: true,
    });
  });

  it('does nothing while Garmin is off', () => {
    renderHook(() => useGarminWorkoutFeed(false));
    act(() => {
      useActiveWorkoutStore.getState().startWorkout(makeSession());
    });
    expect(mockPublish).not.toHaveBeenCalled();
  });
});
