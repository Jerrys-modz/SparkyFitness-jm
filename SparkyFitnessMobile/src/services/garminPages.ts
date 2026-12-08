import type { GarminPagesTopic } from '../../modules/watch-connectivity';
import { useAppPreferencesStore } from '../stores/appPreferencesStore';
import { buildGarminPages } from '../utils/garminPages';

/**
 * The Garmin page choices as Settings → Garmin holds them now, for the
 * snapshot a push builds. `offFeatures` is the context's list of optional
 * features that are off, so their pages leave the watch.
 */
export function currentGarminPages(
  offFeatures: readonly string[] | null | undefined
): GarminPagesTopic {
  const { garminPageOrder, hiddenGarminPages } =
    useAppPreferencesStore.getState();
  return buildGarminPages(garminPageOrder, hiddenGarminPages, offFeatures);
}
