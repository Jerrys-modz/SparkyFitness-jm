import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import {
  isBodySignalAlert,
  isFeatureEnabled,
  type BodySignalsResponse,
} from '@workspace/shared';
import { fetchDailyScores } from './api/reportsApi';
import { fetchFeatureChoices } from './api/featureChoicesApi';
import { addLog } from './LogService';
import { currentServerId } from './notificationServerScope';
import {
  BODY_SIGNALS_CHANNEL_ID,
  ensureBodySignalsChannel,
  hasNotificationPermission,
  notificationCopy,
} from './notifications';
import { useAppPreferencesStore } from '../stores/appPreferencesStore';
import { getTodayDate } from '../utils/dateUtils';

/** `data.kind` of a body signals notification. */
export const BODY_SIGNALS_KIND = 'body-signals';

const STATE_KEY_PREFIX = '@SparkyFitness/bodySignalNotifications:';
/** Only between these local hours: the alert is about last night. */
const MORNING_START_HOUR = 5;
const MORNING_END_HOUR = 12;

/** Whether `now` is in the morning window the notification may fire in. */
export function isBodySignalMorning(now: Date): boolean {
  const hour = now.getHours();
  return hour >= MORNING_START_HOUR && hour < MORNING_END_HOUR;
}

/** The notification text for an alert. Explanations never hold it back; they
 * are named in the body so the alert reads as believable or explained. */
export function bodySignalNotificationText(data: BodySignalsResponse): {
  title: string;
  body: string;
} {
  const title =
    data.level === 'veryUnusual'
      ? notificationCopy(
          'notifications.bodySignals.titleVeryUnusual',
          'Your body looks clearly different from usual'
        )
      : notificationCopy(
          'notifications.bodySignals.title',
          'Your body looks different from usual'
        );
  const body =
    data.explanations.length > 0
      ? notificationCopy(
          'notifications.bodySignals.bodyExplained',
          'Several overnight vitals moved away from your usual. Something you logged can explain it. Open to see.'
        )
      : notificationCopy(
          'notifications.bodySignals.body',
          'Several overnight vitals moved away from your usual. How do you feel?'
        );
  return { title, body };
}

/**
 * Shows one local notification on a morning when last night's body signals are
 * an alert: at most once per night and server, only while the `bodySignals`
 * feature is on in this app and its notification switch is on (off by
 * default). Runs from the background sync. Never prompts for permission and
 * never throws.
 */
export async function notifyBodySignals(
  now: Date = new Date()
): Promise<boolean> {
  try {
    const prefs = useAppPreferencesStore.getState();
    if (!prefs.notificationsEnabled || !prefs.bodySignalsNotificationsEnabled) {
      return false;
    }
    if (!isBodySignalMorning(now)) return false;
    if (!(await hasNotificationPermission())) return false;
    const serverId = await currentServerId();
    if (!serverId) return false;

    const choices = await fetchFeatureChoices();
    if (
      !isFeatureEnabled('bodySignals', 'mobile', {
        choices: choices?.feature_choices,
        cycleEnabled: null,
      })
    ) {
      return false;
    }

    const scores = await fetchDailyScores(getTodayDate());
    const signals = scores.bodySignals;
    if (!signals?.night || !isBodySignalAlert(signals.level)) return false;

    const stateKey = `${STATE_KEY_PREFIX}${serverId}`;
    if ((await AsyncStorage.getItem(stateKey)) === signals.night) return false;

    await ensureBodySignalsChannel();
    const { title, body } = bodySignalNotificationText(signals);
    await Notifications.scheduleNotificationAsync({
      identifier: `body_signals_${signals.night}`,
      content: {
        title,
        body,
        sound: true,
        data: { kind: BODY_SIGNALS_KIND, night: signals.night, serverId },
      },
      trigger:
        Platform.OS === 'android'
          ? { channelId: BODY_SIGNALS_CHANNEL_ID }
          : null,
    });
    await AsyncStorage.setItem(stateKey, signals.night);
    return true;
  } catch (error) {
    addLog(
      `Body signals notification check failed: ${error instanceof Error ? error.message : String(error)}`,
      'WARNING'
    );
    return false;
  }
}
