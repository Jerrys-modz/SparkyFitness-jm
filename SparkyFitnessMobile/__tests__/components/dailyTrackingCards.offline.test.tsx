/**
 * The Dashboard's daily tracking cards with the REAL hooks and a REAL saved
 * database: only the network is down. Mocked-hook tests cannot show that what
 * the phone saved reaches these cards, nor that a tap on one is kept.
 */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import MedicationsCard from '../../src/components/MedicationsCard';
import RoutinesCard from '../../src/components/RoutinesCard';
import { queryClient } from '../../src/hooks/queryClient';
import { serverConfigsQueryKey } from '../../src/hooks/queryKeys';
import { apiFetch } from '../../src/services/api/apiClient';
import { putCacheRows } from '../../src/offline/cacheStore';
import { setServerKnownUnreachable } from '../../src/offline/connection';
import { refreshDailyTracking } from '../../src/offline/dailyTracking';
import { __setOfflineDbForTests } from '../../src/offline/db';
import { listUnconfirmedOutbox } from '../../src/offline/outbox';
import {
  IDENTITY_COLLECTION,
  IDENTITY_KEY,
} from '../../src/offline/syncEngine';
import type { OfflineDb } from '../../src/offline/types';
import { useDiaryDateStore } from '../../src/stores/diaryDateStore';
import { getTodayDate } from '../../src/utils/dateUtils';
import { DailyTrackingServer } from '../helpers/dailyTrackingServer';
import { createTestDb } from '../helpers/offlineTestDb';

jest.mock('../../src/services/LogService', () => ({ addLog: jest.fn() }));
jest.mock('../../src/services/storage', () => ({
  ...jest.requireActual('../../src/services/storage'),
  getActiveServerConfigId: jest.fn(async () => 's1'),
  getActiveServerConfig: jest.fn(async () => ({
    id: 's1',
    url: 'https://one',
  })),
}));
jest.mock('../../src/services/api/apiClient', () => ({
  apiFetch: jest.fn(),
  normalizeUrl: (url: string) => url,
}));
jest.mock('../../src/services/api/healthDataApi', () => ({
  ...jest.requireActual('../../src/services/api/healthDataApi'),
  checkServerConnection: jest.fn(async () => false),
}));
jest.mock('../../src/hooks/useServerConfigs', () => ({
  useServerConfigs: () => ({
    activeConfig: { id: 's1', url: 'https://one' },
    isLoading: false,
  }),
}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useFocusEffect: jest.fn(),
}));

const TODAY = getTodayDate();
const navigation = { navigate: jest.fn() } as unknown as React.ComponentProps<
  typeof MedicationsCard
>['navigation'];

describe('daily tracking cards with the server away', () => {
  let db: OfflineDb & { close(): void };

  beforeEach(async () => {
    db = await createTestDb();
    __setOfflineDbForTests(db);
    await putCacheRows(db, 's1', IDENTITY_COLLECTION, [
      { key: IDENTITY_KEY, payload: { id: 'u1' } },
    ]);
    const server = new DailyTrackingServer();
    server.medications = [
      {
        id: '22222222-2222-4222-8222-222222222222',
        name: 'Iron',
        display_name: null,
        is_active: true,
        schedules: [
          {
            id: 's-1',
            schedule_type_id: 'daily',
            time_of_day: '08:00',
            active: true,
          },
        ],
      },
    ];
    (apiFetch as jest.Mock).mockImplementation(server.answer);
    // The stand-in has no routes for some parts; the rest is saved.
    await refreshDailyTracking(db, 's1').catch(() => undefined);
    server.link = 'offline';
    setServerKnownUnreachable(true);
    queryClient.setQueryData(serverConfigsQueryKey, {
      activeConfig: { id: 's1', url: 'https://one' },
    });
    useDiaryDateStore.setState({ selectedDate: TODAY });
  });

  afterEach(() => {
    setServerKnownUnreachable(false);
    queryClient.clear();
    __setOfflineDbForTests(null);
    db.close();
  });

  const show = (card: React.ReactElement) =>
    render(
      <QueryClientProvider client={queryClient}>{card}</QueryClientProvider>
    );
  const waiting = async () =>
    (await listUnconfirmedOutbox(db, 's1')).map((row) => row.kind);

  it('lists the due medication', async () => {
    const screen = show(<MedicationsCard navigation={navigation} />);
    expect(await screen.findByText(/Iron/)).toBeTruthy();
  });

  it('keeps a tick on a routine', async () => {
    const screen = show(<RoutinesCard variant="card" selectedDate={TODAY} />);
    fireEvent.press(await screen.findByText('Stretch'));
    await waitFor(async () => {
      expect(await waiting()).toEqual(['routine.tick']);
    });
    expect(await screen.findByLabelText('Stretch, done')).toBeTruthy();
  });
});
