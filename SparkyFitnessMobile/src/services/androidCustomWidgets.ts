import AsyncStorage from '@react-native-async-storage/async-storage';
import type {
  EnergyUnit,
  WidgetAccent,
  WidgetDataSnapshot,
} from '@workspace/shared';
import { create, type StoreApi } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import i18n from '../localization/i18n';
import { useWidgetLayoutStore } from '../stores/widgetLayoutStore';
import type { DailySummary } from '../types/dailySummary';
import {
  buildAndroidWidgetPlans,
  type WidgetAccentColors,
} from './androidCustomWidgetPlan';
import { CalorieWidgetBridge } from './CalorieWidgetBridge';
import { buildWidgetDataSnapshot } from './widgetMetricSnapshot';

interface CustomWidgetDataState {
  /** The figures and charts last read, null until the Dashboard has loaded. */
  snapshot: WidgetDataSnapshot | null;
  /** The theme's accents, kept because a background refresh has no theme. */
  colors: Partial<Record<WidgetAccent, string>>;
}

/**
 * What the Android custom widgets are drawn from besides the saved layouts.
 * Kept on the phone so a background refresh, which reads only the day's
 * summary, still has the charts and the theme's colors.
 */
export const useCustomWidgetDataStore = create<CustomWidgetDataState>()(
  persist((): CustomWidgetDataState => ({ snapshot: null, colors: {} }), {
    name: '@SparkyFitness/android-custom-widgets',
    storage: createJSONStorage(() => AsyncStorage),
    version: 1,
  })
);

type Persisted = Pick<StoreApi<unknown>, 'getState'> & {
  persist: {
    hasHydrated: () => boolean;
    onFinishHydration: (listener: () => void) => () => void;
  };
};

function hydrated({ persist: store }: Persisted): Promise<void> {
  if (store.hasHydrated()) return Promise.resolve();
  return new Promise((resolve) => {
    const stop = store.onFinishHydration(() => {
      stop();
      resolve();
    });
  });
}

// A figure set before the stored copy is read would be replaced by it, and one
// read for an earlier account must not come back after a clear.
let dataVersion = 0;

async function writeData(
  change: (state: CustomWidgetDataState) => Partial<CustomWidgetDataState>
): Promise<void> {
  const version = dataVersion;
  await hydrated(useCustomWidgetDataStore);
  if (version === dataVersion) useCustomWidgetDataStore.setState(change);
}

export function setCustomWidgetData(snapshot: WidgetDataSnapshot): void {
  void writeData(() => ({ snapshot }));
}

export function setCustomWidgetColors(colors: WidgetAccentColors): void {
  // The theme is the phone's, so an account change does not drop it.
  void hydrated(useCustomWidgetDataStore).then(() =>
    useCustomWidgetDataStore.setState({ colors })
  );
}

/** Forgets the previous account's figures. */
export function clearCustomWidgetData(): void {
  dataVersion += 1;
  void writeData(() => ({ snapshot: null }));
}

/**
 * Takes a background refresh's day summary. It has no steps, sleep or weight,
 * so those stay while they are today's; charts and changes stay either way.
 */
export function refreshCustomWidgetData(
  summary: DailySummary,
  energyUnit: EnergyUnit,
  waterUnit: string | undefined
): Promise<void> {
  const fresh = buildWidgetDataSnapshot(
    summary,
    { waterUnit },
    energyUnit,
    Math.floor(Date.now() / 1000)
  );
  return writeData(({ snapshot: old }) => ({
    snapshot: {
      ...fresh,
      metrics: {
        ...(old?.date === fresh.date ? old.metrics : {}),
        ...fresh.metrics,
      },
      links: { ...old?.links, ...fresh.links },
      charts: old?.charts,
      changes: old?.changes,
    },
  }));
}

let lastPushed: string | null = null;

/**
 * Draws the saved layouts with the latest figures and hands them to the
 * widgets. Skipped when nothing they show changed, unless `force`d. Rejects
 * when the phone refused them, and the next call then sends them again.
 */
export async function pushCustomWidgets(force = false): Promise<void> {
  // Without a language there are no texts yet; the app pushes again once
  // it is set.
  if (!i18n.isInitialized) return;
  await Promise.all([
    hydrated(useWidgetLayoutStore),
    hydrated(useCustomWidgetDataStore),
  ]);
  const { snapshot, colors } = useCustomWidgetDataStore.getState();
  const json = JSON.stringify(
    buildAndroidWidgetPlans(
      useWidgetLayoutStore.getState().layouts,
      snapshot,
      colors as WidgetAccentColors,
      i18n.t
    )
  );
  // An account change erases the widgets' copy, so the same plans go again.
  const key = `${dataVersion}:${json}`;
  if (!force && key === lastPushed) return;
  lastPushed = key;
  try {
    await CalorieWidgetBridge.setCustomWidgets(json);
  } catch (error) {
    if (lastPushed === key) lastPushed = null;
    throw error;
  }
}
