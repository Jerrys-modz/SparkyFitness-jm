import * as Notifications from 'expo-notifications';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { BodySignalsResponse } from '@workspace/shared';

import {
  BODY_SIGNALS_KIND,
  bodySignalNotificationText,
  isBodySignalMorning,
  notifyBodySignals,
} from '../../src/services/bodySignalNotificationService';
import { initializeI18n } from '../../src/localization/i18n';
import { useAppPreferencesStore } from '../../src/stores/appPreferencesStore';

const mockFetchScores = jest.fn();
const mockFetchChoices = jest.fn();
const mockHasPermission = jest.fn();
const mockServerId = jest.fn();
jest.mock('../../src/services/api/reportsApi', () => ({
  fetchDailyScores: (...args: unknown[]) => mockFetchScores(...args),
}));
jest.mock('../../src/services/api/featureChoicesApi', () => ({
  fetchFeatureChoices: () => mockFetchChoices(),
}));
jest.mock('../../src/services/notificationServerScope', () => ({
  currentServerId: () => mockServerId(),
}));
jest.mock('../../src/services/notifications', () => ({
  BODY_SIGNALS_CHANNEL_ID: 'body-signals',
  ensureBodySignalsChannel: jest.fn(),
  hasNotificationPermission: () => mockHasPermission(),
  notificationCopy: (_key: string, defaultValue: string) => defaultValue,
}));

const mockSchedule = Notifications.scheduleNotificationAsync as jest.Mock;

const MORNING = new Date(2026, 11, 16, 7, 30);
const EVENING = new Date(2026, 11, 16, 19, 0);

const signals = (
  overrides: Partial<BodySignalsResponse> = {}
): BodySignalsResponse => ({
  level: 'unusual',
  night: '2026-12-16',
  signals: [],
  learning: [],
  raisedCount: 2,
  nightsInARow: 1,
  explanations: [],
  ...overrides,
});

beforeAll(async () => {
  await initializeI18n('en');
});

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  mockHasPermission.mockResolvedValue(true);
  mockServerId.mockResolvedValue('server-1');
  mockFetchChoices.mockResolvedValue({
    feature_choices: { mobile: { bodySignals: true } },
  });
  mockFetchScores.mockResolvedValue({ bodySignals: signals() });
  await useAppPreferencesStore.persist.rehydrate();
  useAppPreferencesStore.setState({
    notificationsEnabled: true,
    bodySignalsNotificationsEnabled: true,
  });
});

describe('notifyBodySignals', () => {
  it('is off by default', () => {
    expect(
      useAppPreferencesStore.getInitialState().bodySignalsNotificationsEnabled
    ).toBe(false);
  });

  it('notifies once for a morning alert', async () => {
    await expect(notifyBodySignals(MORNING)).resolves.toBe(true);
    expect(mockSchedule).toHaveBeenCalledTimes(1);
    expect(mockSchedule.mock.calls[0][0].content.data).toEqual({
      kind: BODY_SIGNALS_KIND,
      night: '2026-12-16',
      serverId: 'server-1',
    });

    await expect(notifyBodySignals(MORNING)).resolves.toBe(false);
    expect(mockSchedule).toHaveBeenCalledTimes(1);
  });

  it('stays quiet outside the morning, on an ordinary night, or with the switch or feature off', async () => {
    await expect(notifyBodySignals(EVENING)).resolves.toBe(false);

    mockFetchScores.mockResolvedValueOnce({
      bodySignals: signals({ level: 'normal' }),
    });
    await expect(notifyBodySignals(MORNING)).resolves.toBe(false);

    mockFetchChoices.mockResolvedValueOnce({ feature_choices: { mobile: {} } });
    await expect(notifyBodySignals(MORNING)).resolves.toBe(false);

    useAppPreferencesStore.setState({ bodySignalsNotificationsEnabled: false });
    await expect(notifyBodySignals(MORNING)).resolves.toBe(false);

    expect(mockSchedule).not.toHaveBeenCalled();
  });

  it('never throws when the scores cannot be read', async () => {
    mockFetchScores.mockRejectedValueOnce(new Error('offline'));
    await expect(notifyBodySignals(MORNING)).resolves.toBe(false);
  });
});

describe('bodySignalNotificationText', () => {
  it('still alerts when something logged can explain it, and says so', () => {
    const text = bodySignalNotificationText(
      signals({ explanations: [{ kind: 'alcohol', grams: 28 }] })
    );
    expect(text.body).toContain('Something you logged can explain it');
  });

  it('reads the morning window', () => {
    expect(isBodySignalMorning(MORNING)).toBe(true);
    expect(isBodySignalMorning(EVENING)).toBe(false);
  });
});
