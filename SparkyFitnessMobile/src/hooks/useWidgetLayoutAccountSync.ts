import { useCallback, useEffect } from 'react';

import { subscribeAccountChanged } from '../offline/events';
import { syncWidgetLayouts } from '../services/widgetLayoutAccountSync';
import { useWidgetLayoutStore } from '../stores/widgetLayoutStore';
import { useRefetchOnForeground } from './useRefetchOnForeground';

/** Several edits in a row go up together. */
const SEND_DELAY_MS = 1500;

/**
 * Keeps the custom widgets the same on this phone and on the account: when the app
 * opens or connects, on each return to it, after an account change, and soon after a
 * widget was edited or deleted here. Mounted once at the app root.
 */
export function useWidgetLayoutAccountSync(isConnected: boolean): void {
  const sync = useCallback(() => void syncWidgetLayouts(), []);
  useRefetchOnForeground(sync, isConnected);

  useEffect(() => {
    if (!isConnected) return;
    sync();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stopWatching = useWidgetLayoutStore.subscribe((state, previous) => {
      if (state.layouts === previous.layouts) return;
      clearTimeout(timer);
      timer = setTimeout(sync, SEND_DELAY_MS);
    });
    const stopAccount = subscribeAccountChanged(sync);
    return () => {
      clearTimeout(timer);
      stopWatching();
      stopAccount();
    };
  }, [isConnected, sync]);
}
