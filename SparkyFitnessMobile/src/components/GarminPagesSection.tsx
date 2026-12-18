import React, { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Text } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { isShownByFeature } from '@workspace/shared';

import {
  GARMIN_PAGE_FEATURES,
  GARMIN_PAGE_KEYS,
  GARMIN_PAGE_LABELS,
  type GarminPageKey,
} from '../constants/garminPages';
import { useMobileFeatures } from '../hooks/useMobileFeatures';
import { useServerConnection } from '../hooks/useServerConnection';
import { useAppPreferencesStore } from '../stores/appPreferencesStore';
import type { RootStackParamList } from '../types/navigation';
import { mergeSubsetOrder, resolveKeyOrder } from '../utils/reorderUtils';
import FeaturesOffNotice from './FeaturesOffNotice';
import { ReorderSwitchList } from './ReorderSwitchList';

/**
 * Which pages the Garmin watch app shows and in what order. Kept apart from
 * the Apple Watch and Wear OS page settings: the Garmin app has pages of its
 * own (Sleep, Weight trend) and ships them to the watch as the `pages` topic.
 */
export const GarminPagesSection: React.FC = () => {
  const { t } = useTranslation();
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { isConnected } = useServerConnection();
  const { isEnabled: isFeatureOn } = useMobileFeatures();

  const garminPageOrder = useAppPreferencesStore((s) => s.garminPageOrder);
  const hiddenGarminPages = useAppPreferencesStore((s) => s.hiddenGarminPages);
  const setGarminPageOrder = useAppPreferencesStore(
    (s) => s.setGarminPageOrder
  );
  const setGarminPageHidden = useAppPreferencesStore(
    (s) => s.setGarminPageHidden
  );

  const orderedPages = useMemo(
    () => resolveKeyOrder(garminPageOrder, GARMIN_PAGE_KEYS),
    [garminPageOrder]
  );
  const pageItems = useMemo(
    () =>
      orderedPages
        .filter((key) =>
          isShownByFeature(GARMIN_PAGE_FEATURES[key], isFeatureOn)
        )
        .map((key) => ({ key, label: GARMIN_PAGE_LABELS[key](t) })),
    [orderedPages, isFeatureOn, t]
  );
  const shownCount = pageItems.filter(
    ({ key }) => !hiddenGarminPages.includes(key)
  ).length;
  const reorder = useCallback(
    (order: GarminPageKey[]) =>
      setGarminPageOrder(mergeSubsetOrder(orderedPages, order)),
    [orderedPages, setGarminPageOrder]
  );

  return (
    <>
      <Text className="text-text-primary text-base font-semibold mt-6 mb-1">
        {t('garminSettings.pagesTitle', { defaultValue: 'Pages' })}
      </Text>
      <Text className="text-text-secondary text-sm mb-4">
        {t('garminSettings.pagesDescription', {
          defaultValue:
            'Drag a page by its handle to change the order you swipe through them on your watch. Toggle a page off to hide it. Changes reach the watch the next time you open the app there. The Workout page still appears while a workout is running.',
        })}
      </Text>
      <ReorderSwitchList
        items={pageItems}
        testIDPrefix="garmin-page"
        isEnabled={(key) => !hiddenGarminPages.includes(key)}
        isSwitchDisabled={(key) =>
          !hiddenGarminPages.includes(key) && shownCount <= 1
        }
        onToggle={(key, enabled) => setGarminPageHidden(key, !enabled)}
        onReorder={reorder}
        reorderA11yLabel={(name) =>
          t('garminSettings.pagesReorder', {
            defaultValue: 'Reorder {{name}}',
            name,
          })
        }
        reorderA11yHint={t('garminSettings.pagesReorderHint', {
          defaultValue: 'Changes where this page sits on your watch',
        })}
      />
      {pageItems.length < orderedPages.length && (
        <FeaturesOffNotice
          className="mt-3"
          onManage={
            isConnected
              ? () => navigation.navigate('FeatureSettings')
              : undefined
          }
        />
      )}
    </>
  );
};
