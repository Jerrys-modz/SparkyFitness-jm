import * as Notifications from 'expo-notifications';

import { addNotificationResponseListener } from './notifications';
import { navigationRef } from '../components/ActiveWorkoutBar';
import { BODY_SIGNALS_KIND } from './bodySignalNotificationService';
import {
  belongsToOtherServer,
  currentServerId,
} from './notificationServerScope';
import { whenNavigationReady } from '../hooks/useQuickActions';

let lastHandledKey: string | null = null;

async function openDashboardIfTapped(
  response: Notifications.NotificationResponse
): Promise<boolean> {
  const data = response.notification.request.content.data;
  if (
    response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER ||
    data?.kind !== BODY_SIGNALS_KIND
  ) {
    return false;
  }
  const key = `${response.notification.request.identifier}:${response.notification.date}`;
  if (key === lastHandledKey) return true;
  lastHandledKey = key;
  const serverId = typeof data.serverId === 'string' ? data.serverId : null;
  if (belongsToOtherServer(serverId, await currentServerId())) return true;
  whenNavigationReady(() =>
    navigationRef.navigate('Tabs', { screen: 'Dashboard' })
  );
  return true;
}

/** Opens the Dashboard (where the body signals sit) when a body signals
 * notification is tapped, including the tap that launched the app. */
export function initBodySignalNotificationResponses(): () => void {
  const subscription = addNotificationResponseListener((response) => {
    void openDashboardIfTapped(response);
  });
  const last = Notifications.getLastNotificationResponse();
  if (last) {
    void openDashboardIfTapped(last).then((handled) => {
      if (handled) Notifications.clearLastNotificationResponse();
    });
  }
  return () => subscription.remove();
}
