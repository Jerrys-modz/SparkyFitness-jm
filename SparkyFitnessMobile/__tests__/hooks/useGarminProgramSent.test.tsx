import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { useGarminProgramSentThrough } from '../../src/hooks/useGarminProgramSent';
import { useSendRunWeekToGarmin } from '../../src/hooks/useGarminWorkoutPush';
import {
  pushRunWeekToGarmin,
  type GarminLink,
} from '../../src/services/api/garminApi';
import { garminLinkedQueryKey } from '../../src/hooks/queryKeys';
import { createQueryWrapper, createTestQueryClient } from './queryTestUtils';

let mockProgram: { program_id: string; start_date: string | null } | null;
const mockLink: GarminLink = {
  canSend: true,
  accountKey: 'account-a',
  serverId: 'server-1',
};

jest.mock('../../src/services/api/garminApi', () => ({
  fetchGarminLink: jest.fn(async () => mockLink),
  pushRunWeekToGarmin: jest.fn(),
}));
jest.mock('../../src/services/runProgramService', () => ({
  useRunProgram: () => ({ program: mockProgram }),
}));
jest.mock('../../src/hooks/useRefetchOnFocus', () => ({
  useRefetchOnFocus: jest.fn(),
}));

const setup = async () => {
  const client = createTestQueryClient();
  client.setQueryData(garminLinkedQueryKey, mockLink);
  const view = await renderHook(
    () => ({
      through: useGarminProgramSentThrough(),
      send: useSendRunWeekToGarmin('program'),
    }),
    { wrapper: createQueryWrapper(client) }
  );
  const link = async (change: Partial<GarminLink>) => {
    await act(async () => {
      client.setQueryData(garminLinkedQueryKey, { ...mockLink, ...change });
    });
  };
  const shows = (day: string | null) =>
    waitFor(() => expect(view.result.current.through).toBe(day));
  return { ...view, link, shows };
};

beforeEach(async () => {
  await AsyncStorage.clear();
  mockProgram = { program_id: 'plan-1', start_date: '2026-12-01' };
  jest.mocked(pushRunWeekToGarmin).mockResolvedValue({
    status: 'pushed',
    workouts: [
      { date: '2026-12-20', name: 'a', workoutId: 1, replaced: false },
    ],
  });
});

describe('the day a program was sent to Garmin through', () => {
  it('belongs to the program, the linked account and the server', async () => {
    const { result, rerender, link, shows } = await setup();
    await act(async () => {
      await result.current.send.mutateAsync(false);
    });
    await shows('2026-12-20');

    await link({ accountKey: 'account-b' });
    await shows(null);
    await link({ serverId: 'server-2' });
    await shows(null);
    await link({ canSend: false });
    await shows(null);
    await link({});
    await shows('2026-12-20');

    mockProgram = { program_id: 'plan-2', start_date: '2026-12-01' };
    await rerender(undefined);
    await shows(null);
  });

  it('is kept for the account the send started with', async () => {
    const { result, link, shows } = await setup();
    let finish: () => void = () => undefined;
    jest.mocked(pushRunWeekToGarmin).mockReturnValue(
      new Promise((resolve) => {
        finish = () =>
          resolve({
            status: 'pushed',
            workouts: [
              { date: '2026-12-20', name: 'a', workoutId: 1, replaced: false },
            ],
          });
      })
    );
    let sending: Promise<unknown> = Promise.resolve();
    await act(async () => {
      sending = result.current.send.mutateAsync(false);
    });
    await link({ accountKey: 'account-b' });
    await act(async () => {
      finish();
      await sending;
    });
    await shows(null);
    await link({});
    await shows('2026-12-20');
  });

  it('ignores the older marker that named no program, and clears it', async () => {
    await AsyncStorage.setItem('garminProgramSentThrough', '2027-01-31');
    const { result, shows } = await setup();
    await shows(null);
    await act(async () => {
      await result.current.send.mutateAsync(false);
    });
    await shows('2026-12-20');
    await waitFor(async () =>
      expect(await AsyncStorage.getItem('garminProgramSentThrough')).toBeNull()
    );
  });
});
