import React, { useMemo } from 'react';
import { NotSearchable } from '../components/SettingsTarget';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCSSVariable } from 'uniwind';

import { useActiveWorkoutBarPadding } from '../components/ActiveWorkoutBar';
import FeaturesOffNotice from '../components/FeaturesOffNotice';
import Icon from '../components/Icon';
import { ReorderSwitchList } from '../components/ReorderSwitchList';
import SegmentedControl from '../components/SegmentedControl';
import SettingsRow, { SettingsRowGroup } from '../components/SettingsRow';
import {
  HEALTH_TREND_LABELS,
  MAX_HEALTH_TREND_TILES,
} from '../constants/healthTrends';
import { useCustomReportList } from '../hooks/useCustomReports';
import { useMobileFeatures } from '../hooks/useMobileFeatures';
import { useServerConnection } from '../hooks/useServerConnection';
import { useScreenHeader } from '../hooks/useScreenHeader';
import { useNativeIOSHeadersActive } from '../services/nativeTabBarPreference';
import { useAppPreferencesStore } from '../stores/appPreferencesStore';
import type { RootStackScreenProps } from '../types/navigation';
import {
  resolveHealthTrendOrder,
  selectTrendsShownByFeature,
} from '../utils/healthTrendPreferences';
import {
  countLivePins,
  MAX_PINNED_CUSTOM_REPORTS,
  selectPinnedCustomReports,
} from '../utils/pinnedCustomReports';
import { mergeSubsetOrder } from '../utils/reorderUtils';

type HealthTrendsSettingsScreenProps =
  RootStackScreenProps<'HealthTrendsSettings'>;

const HealthTrendsSettingsScreen: React.FC<HealthTrendsSettingsScreenProps> = ({
  navigation,
}) => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const textSecondary = useCSSVariable('--color-text-secondary') as string;
  const activeWorkoutBarPadding = useActiveWorkoutBarPadding('stack');
  const usesNativeHeader = useNativeIOSHeadersActive();

  const healthTrendOrder = useAppPreferencesStore((s) => s.healthTrendOrder);
  const hiddenHealthTrends = useAppPreferencesStore(
    (s) => s.hiddenHealthTrends
  );
  const setHealthTrendOrder = useAppPreferencesStore(
    (s) => s.setHealthTrendOrder
  );
  const setHealthTrendHidden = useAppPreferencesStore(
    (s) => s.setHealthTrendHidden
  );

  const layout = useAppPreferencesStore((s) => s.healthTrendsLayout);
  const setLayout = useAppPreferencesStore((s) => s.setHealthTrendsLayout);
  const tileKeys = useAppPreferencesStore((s) => s.healthTrendTiles);
  const setTile = useAppPreferencesStore((s) => s.setHealthTrendTile);
  const showReportsLink = useAppPreferencesStore(
    (s) => s.healthTrendsShowReportsLink
  );
  const setShowReportsLink = useAppPreferencesStore(
    (s) => s.setHealthTrendsShowReportsLink
  );
  const showRangeControl = useAppPreferencesStore(
    (s) => s.healthTrendsShowRangeControl
  );
  const setShowRangeControl = useAppPreferencesStore(
    (s) => s.setHealthTrendsShowRangeControl
  );

  const pinnedCustomReportIds = useAppPreferencesStore(
    (s) => s.pinnedCustomReportIds
  );
  const setCustomReportPinned = useAppPreferencesStore(
    (s) => s.setCustomReportPinned
  );
  const moveCustomReportPin = useAppPreferencesStore(
    (s) => s.moveCustomReportPin
  );

  const { isEnabled: isFeatureOn } = useMobileFeatures();
  const { isConnected } = useServerConnection();
  const { reports: customReports } = useCustomReportList({
    enabled: isConnected,
  });
  const knownReportIds = useMemo(
    () => customReports.map((report) => report.id),
    [customReports]
  );
  const activeReportIds = useMemo(
    () =>
      selectPinnedCustomReports(customReports, pinnedCustomReportIds).map(
        (report) => report.id
      ),
    [customReports, pinnedCustomReportIds]
  );
  const pinLimitReached =
    countLivePins(pinnedCustomReportIds, knownReportIds) >=
    MAX_PINNED_CUSTOM_REPORTS;

  const orderedKeys = useMemo(
    () => resolveHealthTrendOrder(healthTrendOrder),
    [healthTrendOrder]
  );
  // The graphs of features turned off in Settings → Features are left out, as the
  // Dashboard leaves them out; their place and switch are kept for when the feature
  // comes back.
  const items = useMemo(
    () =>
      selectTrendsShownByFeature(orderedKeys, isFeatureOn).map((key) => ({
        key,
        label: HEALTH_TREND_LABELS[key](t),
      })),
    [orderedKeys, isFeatureOn, t]
  );

  const header = useScreenHeader({
    title: t('screens.healthTrendsSettings', { defaultValue: 'Health Trends' }),
    left: { kind: 'back' },
  });

  return (
    <View className="flex-1 bg-background">
      {header}
      <ScrollView
        contentContainerStyle={{
          padding: 16,
          paddingTop: 16,
          paddingBottom: insets.bottom + 80 + activeWorkoutBarPadding,
        }}
        contentInsetAdjustmentBehavior={
          usesNativeHeader ? 'automatic' : 'never'
        }
      >
        <Text className="text-text-secondary text-sm mb-4">
          {t('healthTrendsSettings.description', {
            defaultValue:
              'Drag a graph by its handle to reorder it. Toggle off to hide it from your Dashboard.',
          })}
        </Text>

        <NotSearchable reason="part of Health Trends">
          <Text className="text-text-primary text-lg font-semibold mb-2">
            {t('healthTrendsSettings.layout', { defaultValue: 'Layout' })}
          </Text>
          <SegmentedControl
            segments={[
              {
                key: 'pager',
                label: t('healthTrendsSettings.layoutPager', {
                  defaultValue: 'Swipe',
                }),
              },
              {
                key: 'tiles',
                label: t('healthTrendsSettings.layoutTiles', {
                  defaultValue: 'Tiles',
                }),
              },
            ]}
            activeKey={layout}
            onSelect={setLayout}
          />
        </NotSearchable>

        {layout === 'tiles' && (
          <View className="mt-4">
            <Text className="text-text-secondary text-sm mb-2">
              {t('healthTrendsSettings.tilesDescription', {
                defaultValue: 'Choose up to {{max}} graphs to show as tiles.',
                max: MAX_HEALTH_TREND_TILES,
              })}
            </Text>
            <View className="flex-row flex-wrap">
              {items.map(({ key, label }) => {
                const isTile = tileKeys.includes(key);
                const isFull =
                  !isTile && tileKeys.length >= MAX_HEALTH_TREND_TILES;
                return (
                  <Pressable
                    key={key}
                    testID={`health-trend-tile-toggle-${key}`}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: isTile, disabled: isFull }}
                    disabled={isFull}
                    onPress={() => setTile(key, !isTile)}
                    className={`px-3 py-2 mr-2 mb-2 rounded-full border ${
                      isTile
                        ? 'bg-accent-primary border-accent-primary'
                        : 'bg-raised border-border-subtle'
                    } ${isFull ? 'opacity-40' : ''}`}
                  >
                    <Text
                      className={`text-sm font-medium ${
                        isTile ? 'text-white' : 'text-text-primary'
                      }`}
                    >
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}

        <Text className="text-text-primary text-lg font-semibold mt-4 mb-2">
          {t('healthTrendsSettings.graphs', { defaultValue: 'Graphs' })}
        </Text>
        <ReorderSwitchList
          items={items}
          testIDPrefix="health-trend"
          isEnabled={(key) => !hiddenHealthTrends.includes(key)}
          onToggle={(key, enabled) => setHealthTrendHidden(key, !enabled)}
          // A drag in the shortened list is merged back into the full order, so the
          // hidden graphs keep their places.
          onReorder={(reordered) =>
            setHealthTrendOrder(mergeSubsetOrder(orderedKeys, reordered))
          }
          reorderA11yLabel={(name) =>
            t('healthTrendsSettings.reorder', {
              defaultValue: 'Reorder {{name}}',
              name,
            })
          }
          reorderA11yHint={t('healthTrendsSettings.reorderHint', {
            defaultValue: 'Reorder this graph in your Dashboard health trends',
          })}
        />
        {customReports.length > 0 && (
          <NotSearchable reason="your own charts">
            <SettingsRowGroup
              className="mt-4"
              title={t('healthTrendsSettings.customCharts', {
                defaultValue: 'Custom charts',
              })}
              subtitle={t('healthTrendsSettings.customChartsHint', {
                defaultValue:
                  'Your custom charts, shown after the graphs above in the order pinned. Pin up to {{max}}.',
                max: MAX_PINNED_CUSTOM_REPORTS,
              })}
            >
              {customReports.map((report) => {
                const pinnedIndex = pinnedCustomReportIds.indexOf(report.id);
                const pinned = pinnedIndex !== -1;
                const inactive = pinned && !activeReportIds.includes(report.id);
                return (
                  <SettingsRow
                    key={report.id}
                    title={report.name}
                    subtitle={
                      inactive
                        ? t('healthTrendsSettings.customChartInactive', {
                            defaultValue:
                              'Not shown: {{max}} other charts are already on the Dashboard.',
                            max: MAX_PINNED_CUSTOM_REPORTS,
                          })
                        : undefined
                    }
                    testID={`custom-report-pin-row-${report.id}`}
                    rightAccessory={
                      <View className="flex-row items-center gap-2">
                        {pinned ? (
                          <>
                            <Pressable
                              testID={`custom-report-up-${report.id}`}
                              accessibilityRole="button"
                              accessibilityLabel={t(
                                'healthTrendsSettings.moveEarlier',
                                {
                                  defaultValue: 'Move {{name}} earlier',
                                  name: report.name,
                                }
                              )}
                              disabled={pinnedIndex === 0}
                              hitSlop={8}
                              style={{ opacity: pinnedIndex === 0 ? 0.3 : 1 }}
                              onPress={() => moveCustomReportPin(report.id, -1)}
                            >
                              <Icon
                                name="chevron-up"
                                size={20}
                                color={textSecondary}
                              />
                            </Pressable>
                            <Pressable
                              testID={`custom-report-down-${report.id}`}
                              accessibilityRole="button"
                              accessibilityLabel={t(
                                'healthTrendsSettings.moveLater',
                                {
                                  defaultValue: 'Move {{name}} later',
                                  name: report.name,
                                }
                              )}
                              disabled={
                                pinnedIndex === pinnedCustomReportIds.length - 1
                              }
                              hitSlop={8}
                              style={{
                                opacity:
                                  pinnedIndex ===
                                  pinnedCustomReportIds.length - 1
                                    ? 0.3
                                    : 1,
                              }}
                              onPress={() => moveCustomReportPin(report.id, 1)}
                            >
                              <Icon
                                name="chevron-down"
                                size={20}
                                color={textSecondary}
                              />
                            </Pressable>
                          </>
                        ) : null}
                        <Switch
                          accessibilityLabel={report.name}
                          testID={`custom-report-pin-${report.id}`}
                          value={pinned}
                          disabled={!pinned && pinLimitReached}
                          onValueChange={(value) =>
                            setCustomReportPinned(
                              report.id,
                              value,
                              knownReportIds
                            )
                          }
                        />
                      </View>
                    }
                  />
                );
              })}
            </SettingsRowGroup>
          </NotSearchable>
        )}
        <Text className="text-text-primary text-lg font-semibold mt-4 mb-2">
          {t('healthTrendsSettings.display', { defaultValue: 'Display' })}
        </Text>
        <NotSearchable reason="part of Health Trends">
          <SettingsRowGroup>
            <SettingsRow
              title={t('healthTrendsSettings.showRangeControl', {
                defaultValue: 'Range selector',
              })}
              subtitle={t('healthTrendsSettings.showRangeControlSubtitle', {
                defaultValue: 'Show 7d, 30d and 90d above the graphs',
              })}
              rightAccessory={
                <Switch
                  testID="health-trends-range-switch"
                  accessibilityLabel={t(
                    'healthTrendsSettings.showRangeControl',
                    {
                      defaultValue: 'Range selector',
                    }
                  )}
                  value={showRangeControl}
                  onValueChange={setShowRangeControl}
                />
              }
            />
            <SettingsRow
              title={t('healthTrendsSettings.showReportsLink', {
                defaultValue: 'Reports link',
              })}
              subtitle={t('healthTrendsSettings.showReportsLinkSubtitle', {
                defaultValue: 'Show a Reports link beside the heading',
              })}
              rightAccessory={
                <Switch
                  testID="health-trends-reports-switch"
                  accessibilityLabel={t(
                    'healthTrendsSettings.showReportsLink',
                    {
                      defaultValue: 'Reports link',
                    }
                  )}
                  value={showReportsLink}
                  onValueChange={setShowReportsLink}
                />
              }
            />
          </SettingsRowGroup>
        </NotSearchable>
        {items.length < orderedKeys.length && (
          <FeaturesOffNotice
            className="mt-4"
            onManage={
              isConnected
                ? () => navigation.navigate('FeatureSettings')
                : undefined
            }
          />
        )}
      </ScrollView>
    </View>
  );
};

export default HealthTrendsSettingsScreen;
