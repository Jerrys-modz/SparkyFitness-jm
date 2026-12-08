import type { ChoiceFeatureKey } from '@workspace/shared';

import type { GarminPagesTopic } from '../../modules/watch-connectivity';
import {
  GARMIN_PAGE_FEATURES,
  GARMIN_PAGE_KEYS,
  type GarminPageKey,
} from '../constants/garminPages';
import { resolveKeyOrder } from './reorderUtils';

/**
 * The page order and hidden pages the Garmin watch is sent: the wearer's
 * choices in Settings → Garmin, plus the pages of features that are off. The
 * stored setting is not changed, so turning a feature back on brings its page
 * back where it was. Never every page: when nothing would be left, Goals
 * shows.
 */
export function buildGarminPages(
  order: readonly GarminPageKey[],
  hidden: readonly GarminPageKey[],
  offFeatures:
    readonly ChoiceFeatureKey[] | readonly string[] | null | undefined
): GarminPagesTopic {
  const off = new Set<string>(offFeatures ?? []);
  const folded = new Set<GarminPageKey>(hidden);
  for (const page of GARMIN_PAGE_KEYS) {
    const feature = GARMIN_PAGE_FEATURES[page];
    if (feature !== undefined && off.has(feature)) folded.add(page);
  }
  if (GARMIN_PAGE_KEYS.every((page) => folded.has(page)))
    folded.delete('goals');
  return {
    order: resolveKeyOrder([...order], GARMIN_PAGE_KEYS),
    hidden: GARMIN_PAGE_KEYS.filter((page) => folded.has(page)),
  };
}
