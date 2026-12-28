import {
  widgetMetricHistory,
  widgetReportSourceKey,
  type WidgetLayout,
  type WidgetLayoutMetric,
} from '@workspace/shared';
import { Platform } from 'react-native';

import { customMetricLabel } from '../constants/customReportMetrics';
import i18n from '../localization/i18n';
import { accountGeneration } from '../offline/accountGeneration';
import { useWidgetLayoutStore } from '../stores/widgetLayoutStore';
import {
  mergeServerWidgets,
  widgetChangesToSend,
} from '../utils/widgetLayoutMerge';
import { ApiError } from './api/errors';
import { fetchWidgetLayouts, sendWidgetLayouts } from './api/widgetLayoutsApi';
import { addLog } from './LogService';
import { getActiveServerConfig } from './storage';

// Keeps the widgets on this phone and the ones on the account the same, so one an
// AI assistant made shows up here and one built here can be changed by it.

/** Servers from before widgets were kept on the account, for this run of the app. */
const unsupportedServers = new Set<string>();

/**
 * Names the numbers of a widget made outside the app: the widget itself only knows
 * the names of the built-in ones.
 */
export function nameWidgetNumbers(layout: WidgetLayout): WidgetLayout {
  const named = (metrics: WidgetLayoutMetric[]) =>
    metrics.map((m) => {
      if (m.name || widgetReportSourceKey(m.metric) === null) return m;
      const source = widgetMetricHistory(m.metric);
      return source?.kind === 'metric'
        ? { ...m, name: customMetricLabel(source.metric, i18n.t) }
        : m;
    });
  return {
    ...layout,
    metrics: named(layout.metrics),
    ...(layout.sections
      ? {
          sections: layout.sections.map((section) => ({
            ...section,
            metrics: named(section.metrics),
          })),
        }
      : {}),
  };
}

/** The saved widgets are read from storage after launch; before that the list looks empty. */
function storeReady(): Promise<void> {
  const { persist } = useWidgetLayoutStore;
  if (persist.hasHydrated()) return Promise.resolve();
  return new Promise((resolve) => {
    const stop = persist.onFinishHydration(() => {
      stop();
      resolve();
    });
  });
}

async function syncOnce(): Promise<void> {
  await storeReady();
  const generation = accountGeneration();
  const serverConfig = await getActiveServerConfig();
  if (!serverConfig || unsupportedServers.has(serverConfig.id)) return;
  try {
    let server = await fetchWidgetLayouts(serverConfig);
    if (accountGeneration() !== generation) return;
    const changes = widgetChangesToSend(
      useWidgetLayoutStore.getState(),
      server
    );
    if (changes.layouts.length > 0 || changes.deleted.length > 0) {
      server = await sendWidgetLayouts(serverConfig, {
        accountId: server.accountId,
        ...changes,
      });
      if (accountGeneration() !== generation) return;
    }
    // Against the list as it is now: it may have been edited meanwhile.
    useWidgetLayoutStore.setState((state) =>
      mergeServerWidgets(state, server, nameWidgetNumbers)
    );
  } catch (error) {
    if (error instanceof ApiError && error.statusCode === 404) {
      unsupportedServers.add(serverConfig.id);
      return;
    }
    // The phone keeps its widgets and tries again next time.
    addLog(`[customWidget] Widgets not synced: ${error}`, 'WARNING');
  }
}

let running: Promise<void> | null = null;
let runAgain = false;

/**
 * Syncs this phone's widgets with the account. iPhone only, as the builder is. Never
 * rejects. A call during a sync makes it run once more, so no change is missed.
 */
export function syncWidgetLayouts(): Promise<void> {
  if (Platform.OS !== 'ios') return Promise.resolve();
  if (running) {
    runAgain = true;
    return running;
  }
  running = (async () => {
    try {
      do {
        runAgain = false;
        await syncOnce();
      } while (runAgain);
    } catch (error) {
      addLog(`[customWidget] Widget sync failed: ${error}`, 'WARNING');
    } finally {
      running = null;
    }
  })();
  return running;
}
