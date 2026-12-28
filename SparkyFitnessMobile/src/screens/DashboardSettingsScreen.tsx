import {
  SettingsTarget,
  SettingsTargetScrollView,
  NotSearchable,
} from '../components/SettingsTarget';
import React, { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCSSVariable } from 'uniwind';

import { useActiveWorkoutBarPadding } from '../components/ActiveWorkoutBar';
import DashboardCardReorderList from '../components/DashboardCardReorderList';
import DashboardNutrientPicker from '../components/DashboardNutrientPicker';
import FeaturesOffNotice from '../components/FeaturesOffNotice';
import Icon from '../components/Icon';
import SettingsRow, { SettingsRowGroup } from '../components/SettingsRow';
import Switch from '../components/ui/Switch';
import { isShownByFeature } from '@workspace/shared';
import {
  DASHBOARD_CARD_FEATURES,
  DASHBOARD_CARD_SUBTITLES,
  DASHBOARD_CARD_TITLES,
  type DashboardCardKey,
} from '../constants/dashboardCards';
import {
  DASHBOARD_TABS,
  DASHBOARD_TAB_LABELS,
  homeTabOf,
  resolveHomeTabCards,
  resolveSummaryCards,
  withoutTabsOnlyCards,
} from '../constants/dashboardTabs';
import { useServerConnection } from '../hooks';
import { useScreenHeader } from '../hooks/useScreenHeader';
import { useDiscreetMode } from '../hooks/useDiscreetMode';
import { useMobileFeatures } from '../hooks/useMobileFeatures';
import { useNativeIOSHeadersActive } from '../services/nativeTabBarPreference';
import { useAppPreferencesStore } from '../stores/appPreferencesStore';
import type { RootStackScreenProps } from '../types/navigation';
import { resolveDashboardCardOrder } from '../utils/dashboardCardPreferences';
import { mergeSubsetOrder } from '../utils/reorderUtils';

type DashboardSettingsScreenProps = RootStackScreenProps<'DashboardSettings'>;

const DashboardSettingsScreen: React.FC<DashboardSettingsScreenProps> = ({
  navigation,
}) => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const activeWorkoutBarPadding = useActiveWorkoutBarPadding('stack');
  const usesNativeHeader = useNativeIOSHeadersActive();
  const { isEnabled: isFeatureOn } = useMobileFeatures();
  const { discreetMode } = useDiscreetMode();

  const calorieRingCardVisible = useAppPreferencesStore(
    (s) => s.calorieRingCardVisible
  );
  const setCalorieRingCardVisible = useAppPreferencesStore(
    (s) => s.setCalorieRingCardVisible
  );
  const macrosCardVisible = useAppPreferencesStore((s) => s.macrosCardVisible);
  const setMacrosCardVisible = useAppPreferencesStore(
    (s) => s.setMacrosCardVisible
  );
  const exerciseCardVisible = useAppPreferencesStore(
    (s) => s.exerciseCardVisible
  );
  const setExerciseCardVisible = useAppPreferencesStore(
    (s) => s.setExerciseCardVisible
  );
  const fastingCardVisible = useAppPreferencesStore(
    (s) => s.fastingCardVisible
  );
  const setFastingCardVisible = useAppPreferencesStore(
    (s) => s.setFastingCardVisible
  );
  const cycleCardVisible = useAppPreferencesStore((s) => s.cycleCardVisible);
  const setCycleCardVisible = useAppPreferencesStore(
    (s) => s.setCycleCardVisible
  );
  const hydrationCardVisible = useAppPreferencesStore(
    (s) => s.hydrationCardVisible
  );
  const setHydrationCardVisible = useAppPreferencesStore(
    (s) => s.setHydrationCardVisible
  );
  const caffeineCardVisible = useAppPreferencesStore(
    (s) => s.caffeineCardVisible
  );
  const setCaffeineCardVisible = useAppPreferencesStore(
    (s) => s.setCaffeineCardVisible
  );
  const bloodAlcoholCardVisible = useAppPreferencesStore(
    (s) => s.bloodAlcoholCardVisible
  );
  const setBloodAlcoholCardVisible = useAppPreferencesStore(
    (s) => s.setBloodAlcoholCardVisible
  );
  const askSparkyVisible = useAppPreferencesStore((s) => s.askSparkyVisible);
  const setAskSparkyVisible = useAppPreferencesStore(
    (s) => s.setAskSparkyVisible
  );
  const medicationsCardVisible = useAppPreferencesStore(
    (s) => s.medicationsCardVisible
  );
  const setMedicationsCardVisible = useAppPreferencesStore(
    (s) => s.setMedicationsCardVisible
  );
  const symptomsCardVisible = useAppPreferencesStore(
    (s) => s.symptomsCardVisible
  );
  const setSymptomsCardVisible = useAppPreferencesStore(
    (s) => s.setSymptomsCardVisible
  );
  const moodCardVisible = useAppPreferencesStore((s) => s.moodCardVisible);
  const setMoodCardVisible = useAppPreferencesStore(
    (s) => s.setMoodCardVisible
  );
  const progressPhotosCardVisible = useAppPreferencesStore(
    (s) => s.progressPhotosCardVisible
  );
  const setProgressPhotosCardVisible = useAppPreferencesStore(
    (s) => s.setProgressPhotosCardVisible
  );
  const healthTrendsCardVisible = useAppPreferencesStore(
    (s) => s.healthTrendsCardVisible
  );
  const setHealthTrendsCardVisible = useAppPreferencesStore(
    (s) => s.setHealthTrendsCardVisible
  );
  const mindfulnessCardVisible = useAppPreferencesStore(
    (s) => s.mindfulnessCardVisible
  );
  const setMindfulnessCardVisible = useAppPreferencesStore(
    (s) => s.setMindfulnessCardVisible
  );
  const oralCareCardVisible = useAppPreferencesStore(
    (s) => s.oralCareCardVisible
  );
  const setOralCareCardVisible = useAppPreferencesStore(
    (s) => s.setOralCareCardVisible
  );
  const routinesCardVisible = useAppPreferencesStore(
    (s) => s.routinesCardVisible
  );
  const setRoutinesCardVisible = useAppPreferencesStore(
    (s) => s.setRoutinesCardVisible
  );
  const labResultsCardVisible = useAppPreferencesStore(
    (s) => s.labResultsCardVisible
  );
  const setLabResultsCardVisible = useAppPreferencesStore(
    (s) => s.setLabResultsCardVisible
  );
  const challengesCardVisible = useAppPreferencesStore(
    (s) => s.challengesCardVisible
  );
  const setChallengesCardVisible = useAppPreferencesStore(
    (s) => s.setChallengesCardVisible
  );
  const milestonesCardVisible = useAppPreferencesStore(
    (s) => s.milestonesCardVisible
  );
  const setMilestonesCardVisible = useAppPreferencesStore(
    (s) => s.setMilestonesCardVisible
  );
  const trainingLoadCardVisible = useAppPreferencesStore(
    (s) => s.trainingLoadCardVisible
  );
  const setTrainingLoadCardVisible = useAppPreferencesStore(
    (s) => s.setTrainingLoadCardVisible
  );
  const dailyScoresCardVisible = useAppPreferencesStore(
    (s) => s.dailyScoresCardVisible
  );
  const setDailyScoresCardVisible = useAppPreferencesStore(
    (s) => s.setDailyScoresCardVisible
  );
  const bodyBatteryStressCardVisible = useAppPreferencesStore(
    (s) => s.bodyBatteryStressCardVisible
  );
  const setBodyBatteryStressCardVisible = useAppPreferencesStore(
    (s) => s.setBodyBatteryStressCardVisible
  );

  const activityRingsCardVisible = useAppPreferencesStore(
    (s) => s.activityRingsCardVisible
  );
  const setActivityRingsCardVisible = useAppPreferencesStore(
    (s) => s.setActivityRingsCardVisible
  );
  const workoutsCardVisible = useAppPreferencesStore(
    (s) => s.workoutsCardVisible
  );
  const setWorkoutsCardVisible = useAppPreferencesStore(
    (s) => s.setWorkoutsCardVisible
  );
  const mealsCardVisible = useAppPreferencesStore((s) => s.mealsCardVisible);
  const setMealsCardVisible = useAppPreferencesStore(
    (s) => s.setMealsCardVisible
  );
  const sleepCardVisible = useAppPreferencesStore((s) => s.sleepCardVisible);
  const setSleepCardVisible = useAppPreferencesStore(
    (s) => s.setSleepCardVisible
  );
  const readinessCardVisible = useAppPreferencesStore(
    (s) => s.readinessCardVisible
  );
  const setReadinessCardVisible = useAppPreferencesStore(
    (s) => s.setReadinessCardVisible
  );
  const stepsCardVisible = useAppPreferencesStore((s) => s.stepsCardVisible);
  const setStepsCardVisible = useAppPreferencesStore(
    (s) => s.setStepsCardVisible
  );
  const heartRateCardVisible = useAppPreferencesStore(
    (s) => s.heartRateCardVisible
  );
  const setHeartRateCardVisible = useAppPreferencesStore(
    (s) => s.setHeartRateCardVisible
  );

  const dashboardCardOrder = useAppPreferencesStore(
    (s) => s.dashboardCardOrder
  );
  const setDashboardCardOrder = useAppPreferencesStore(
    (s) => s.setDashboardCardOrder
  );

  const dashboardTabsEnabled = useAppPreferencesStore(
    (s) => s.dashboardTabsEnabled
  );
  const setDashboardTabsEnabled = useAppPreferencesStore(
    (s) => s.setDashboardTabsEnabled
  );
  const dashboardTabCardOrders = useAppPreferencesStore(
    (s) => s.dashboardTabCardOrders
  );
  const setDashboardTabCardOrder = useAppPreferencesStore(
    (s) => s.setDashboardTabCardOrder
  );
  const savedSummaryCards = useAppPreferencesStore(
    (s) => s.dashboardSummaryCards
  );
  const setDashboardSummaryCards = useAppPreferencesStore(
    (s) => s.setDashboardSummaryCards
  );
  const accentColor = useCSSVariable('--color-accent-primary') as string;

  const orderedCards = useMemo(
    () => resolveDashboardCardOrder(dashboardCardOrder),
    [dashboardCardOrder]
  );
  // The cards of features turned off in Settings → Features are left out, as
  // the Dashboard leaves them out; their place and switch are kept for when
  // the feature comes back.
  const withoutOffFeatures = useCallback(
    (keys: DashboardCardKey[]) =>
      keys.filter((key) =>
        isShownByFeature(DASHBOARD_CARD_FEATURES[key], isFeatureOn)
      ),
    [isFeatureOn]
  );
  const visibleCards = useMemo(
    () => withoutOffFeatures(orderedCards),
    [orderedCards, withoutOffFeatures]
  );

  const cardVisibilityMap: Record<DashboardCardKey, boolean> = {
    calorieRing: calorieRingCardVisible,
    askSparky: askSparkyVisible,
    macros: macrosCardVisible,
    exercise: exerciseCardVisible,
    hydration: hydrationCardVisible,
    caffeine: caffeineCardVisible,
    bloodAlcohol: bloodAlcoholCardVisible,
    fasting: fastingCardVisible,
    cycle: cycleCardVisible,
    medications: medicationsCardVisible,
    symptoms: symptomsCardVisible,
    mood: moodCardVisible,
    progressPhotos: progressPhotosCardVisible,
    healthTrends: healthTrendsCardVisible,
    mindfulness: mindfulnessCardVisible,
    oralCare: oralCareCardVisible,
    routines: routinesCardVisible,
    labResults: labResultsCardVisible,
    challenges: challengesCardVisible,
    milestones: milestonesCardVisible,
    trainingLoad: trainingLoadCardVisible,
    dailyScores: dailyScoresCardVisible,
    activityRings: activityRingsCardVisible,
    workouts: workoutsCardVisible,
    meals: mealsCardVisible,
    sleep: sleepCardVisible,
    readiness: readinessCardVisible,
    steps: stepsCardVisible,
    heartRate: heartRateCardVisible,
    // It lives on Summary, where being on the list is its switch.
    pinnedMetrics: true,
    bodyBatteryStress: bodyBatteryStressCardVisible,
  };

  const setCardVisibility = useCallback(
    (key: DashboardCardKey, isVisible: boolean) => {
      switch (key) {
        case 'calorieRing':
          setCalorieRingCardVisible(isVisible);
          break;
        case 'askSparky':
          setAskSparkyVisible(isVisible);
          break;
        case 'macros':
          setMacrosCardVisible(isVisible);
          break;
        case 'exercise':
          setExerciseCardVisible(isVisible);
          break;
        case 'hydration':
          setHydrationCardVisible(isVisible);
          break;
        case 'caffeine':
          setCaffeineCardVisible(isVisible);
          break;
        case 'bloodAlcohol':
          setBloodAlcoholCardVisible(isVisible);
          break;
        case 'fasting':
          setFastingCardVisible(isVisible);
          break;
        case 'cycle':
          setCycleCardVisible(isVisible);
          break;
        case 'medications':
          setMedicationsCardVisible(isVisible);
          break;
        case 'symptoms':
          setSymptomsCardVisible(isVisible);
          break;
        case 'mood':
          setMoodCardVisible(isVisible);
          break;
        case 'progressPhotos':
          setProgressPhotosCardVisible(isVisible);
          break;
        case 'healthTrends':
          setHealthTrendsCardVisible(isVisible);
          break;
        case 'mindfulness':
          setMindfulnessCardVisible(isVisible);
          break;
        case 'oralCare':
          setOralCareCardVisible(isVisible);
          break;
        case 'routines':
          setRoutinesCardVisible(isVisible);
          break;
        case 'labResults':
          setLabResultsCardVisible(isVisible);
          break;
        case 'challenges':
          setChallengesCardVisible(isVisible);
          break;
        case 'milestones':
          setMilestonesCardVisible(isVisible);
          break;
        case 'trainingLoad':
          setTrainingLoadCardVisible(isVisible);
          break;
        case 'dailyScores':
          setDailyScoresCardVisible(isVisible);
          break;
        case 'activityRings':
          setActivityRingsCardVisible(isVisible);
          break;
        case 'workouts':
          setWorkoutsCardVisible(isVisible);
          break;
        case 'meals':
          setMealsCardVisible(isVisible);
          break;
        case 'sleep':
          setSleepCardVisible(isVisible);
          break;
        case 'readiness':
          setReadinessCardVisible(isVisible);
          break;
        case 'steps':
          setStepsCardVisible(isVisible);
          break;
        case 'heartRate':
          setHeartRateCardVisible(isVisible);
          break;
        case 'bodyBatteryStress':
          setBodyBatteryStressCardVisible(isVisible);
          break;
      }
    },
    [
      setCalorieRingCardVisible,
      setAskSparkyVisible,
      setMacrosCardVisible,
      setExerciseCardVisible,
      setHydrationCardVisible,
      setCaffeineCardVisible,
      setBloodAlcoholCardVisible,
      setFastingCardVisible,
      setCycleCardVisible,
      setMedicationsCardVisible,
      setSymptomsCardVisible,
      setMoodCardVisible,
      setProgressPhotosCardVisible,
      setHealthTrendsCardVisible,
      setMindfulnessCardVisible,
      setOralCareCardVisible,
      setRoutinesCardVisible,
      setLabResultsCardVisible,
      setChallengesCardVisible,
      setMilestonesCardVisible,
      setTrainingLoadCardVisible,
      setDailyScoresCardVisible,
      setActivityRingsCardVisible,
      setWorkoutsCardVisible,
      setMealsCardVisible,
      setSleepCardVisible,
      setReadinessCardVisible,
      setStepsCardVisible,
      setHeartRateCardVisible,
      setBodyBatteryStressCardVisible,
    ]
  );

  const summaryCards = useMemo(
    () => resolveSummaryCards(savedSummaryCards),
    [savedSummaryCards]
  );
  const visibleSummaryCards = useMemo(
    () => withoutOffFeatures(summaryCards),
    [summaryCards, withoutOffFeatures]
  );
  // Cards that could join Summary, offered under it with an Add button.
  const summaryCandidates = visibleCards.filter(
    (key) => homeTabOf(key) !== null && !summaryCards.includes(key)
  );

  // Discreet mode (assumed until the cycle settings load) never names cycle.
  const cardTitle = (key: DashboardCardKey): string =>
    key === 'cycle' && discreetMode
      ? t('dashboardSettings.wellness', { defaultValue: 'Wellness' })
      : DASHBOARD_CARD_TITLES[key](t);
  const cardSubtitle = (key: DashboardCardKey): string =>
    DASHBOARD_CARD_SUBTITLES[key](t);
  // A card's own switch is on its home tab, so Summary says where that is.
  const homeTabSubtitle = (
    key: DashboardCardKey,
    onSummary: boolean
  ): string => {
    const home = homeTabOf(key);
    if (home === null || home === 'summary') return cardSubtitle(key);
    const tab = DASHBOARD_TAB_LABELS[home](t);
    if (!cardVisibilityMap[key]) {
      return t('dashboardSettings.turnedOffOnTab', {
        defaultValue: 'Turned off on {{tab}}',
        tab,
      });
    }
    return onSummary
      ? t('dashboardSettings.alsoOnTab', {
          defaultValue: 'Also on {{tab}}',
          tab,
        })
      : t('dashboardSettings.fromTab', {
          defaultValue: 'From {{tab}}',
          tab,
        });
  };
  const configureCard = (key: DashboardCardKey) => {
    switch (key) {
      case 'healthTrends':
        return () => navigation.navigate('HealthTrendsSettings');
      case 'activityRings':
        return () => navigation.navigate('ActivityRingsSettings');
      case 'pinnedMetrics':
        return () => navigation.navigate('PinnedMetricsSettings');
      default:
        return undefined;
    }
  };

  const { isConnected } = useServerConnection();

  const renderSingleList = () => (
    <>
      <Text className="text-text-secondary text-sm mb-4">
        {t('dashboardSettings.description', {
          defaultValue:
            'Drag a card by its handle to reorder your Dashboard. Toggle off to hide cards you do not use.',
        })}
      </Text>
      <View className="mb-6">
        <DashboardCardReorderList
          cards={withoutTabsOnlyCards(visibleCards)}
          testIDPrefix="dashboard-card"
          title={cardTitle}
          subtitle={cardSubtitle}
          isEnabled={(key) => cardVisibilityMap[key]}
          onToggle={setCardVisibility}
          onReorder={(order) =>
            setDashboardCardOrder(mergeSubsetOrder(orderedCards, order))
          }
          onConfigure={configureCard}
        />
      </View>
    </>
  );

  const renderSummarySection = () => (
    <>
      {visibleSummaryCards.length > 0 && (
        <DashboardCardReorderList
          cards={visibleSummaryCards}
          testIDPrefix="dashboard-summary-card"
          title={cardTitle}
          subtitle={(key) => homeTabSubtitle(key, true)}
          // Every row here is on Summary; its switch takes it off Summary only.
          isEnabled={() => true}
          onToggle={(key) =>
            setDashboardSummaryCards(summaryCards.filter((k) => k !== key))
          }
          onReorder={(order) =>
            setDashboardSummaryCards(mergeSubsetOrder(summaryCards, order))
          }
          // The other cards are set up on their own tab.
          onConfigure={(key) =>
            homeTabOf(key) === 'summary' ? configureCard(key) : undefined
          }
        />
      )}
      {summaryCandidates.length > 0 && (
        <NotSearchable reason="the cards of the dashboard layout">
          <SettingsRowGroup
            className="mt-4"
            title={t('dashboardSettings.addToSummary', {
              defaultValue: 'Add to Summary',
            })}
          >
            {summaryCandidates.map((key) => (
              <SettingsRow
                key={key}
                title={cardTitle(key)}
                subtitle={homeTabSubtitle(key, false)}
                rightAccessory={
                  <Pressable
                    testID={`dashboard-summary-add-${key}`}
                    onPress={() =>
                      setDashboardSummaryCards([...summaryCards, key])
                    }
                    accessibilityRole="button"
                    accessibilityLabel={t(
                      'dashboardSettings.addCardToSummary',
                      {
                        defaultValue: 'Add {{name}} to Summary',
                        name: cardTitle(key),
                      }
                    )}
                    hitSlop={8}
                    className="min-h-11 flex-row items-center"
                  >
                    <Icon name="add-circle" size={18} color={accentColor} />
                    <Text className="text-accent-primary font-medium ml-1">
                      {t('dashboardSettings.add', { defaultValue: 'Add' })}
                    </Text>
                  </Pressable>
                }
              />
            ))}
          </SettingsRowGroup>
        </NotSearchable>
      )}
    </>
  );

  const renderTabSections = () => (
    <>
      <NotSearchable reason="the cards of the dashboard layout">
        <SettingsRowGroup>
          <SettingsRow
            title={DASHBOARD_CARD_TITLES.askSparky(t)}
            subtitle={t('dashboardSettings.askSparkyOnEveryTab', {
              defaultValue: 'At the top of every tab',
            })}
            rightAccessory={
              <Switch
                testID="dashboard-ask-sparky-switch"
                accessibilityLabel={DASHBOARD_CARD_TITLES.askSparky(t)}
                value={askSparkyVisible}
                onValueChange={setAskSparkyVisible}
              />
            }
          />
        </SettingsRowGroup>
      </NotSearchable>
      <Text className="text-text-secondary text-sm mb-4">
        {t('dashboardSettings.tabsDescription', {
          defaultValue:
            'Drag a card by its handle to reorder its tab. Toggle off to hide it everywhere. Summary repeats the cards you pick from the other tabs.',
        })}
      </Text>
      {DASHBOARD_TABS.map((tab) => {
        const tabCards =
          tab === 'summary'
            ? []
            : resolveHomeTabCards(
                tab,
                dashboardTabCardOrders[tab],
                orderedCards
              );
        return (
          <View
            key={tab}
            className="mb-6"
            testID={`dashboard-tab-section-${tab}`}
          >
            <Text
              accessibilityRole="header"
              className="text-base font-semibold text-text-primary mb-2"
            >
              {DASHBOARD_TAB_LABELS[tab](t)}
            </Text>
            {tab === 'summary' ? (
              renderSummarySection()
            ) : (
              <DashboardCardReorderList
                cards={withoutOffFeatures(tabCards)}
                testIDPrefix="dashboard-card"
                title={cardTitle}
                subtitle={cardSubtitle}
                isEnabled={(key) => cardVisibilityMap[key]}
                onToggle={setCardVisibility}
                onReorder={(order) =>
                  setDashboardTabCardOrder(
                    tab,
                    mergeSubsetOrder(tabCards, order)
                  )
                }
                onConfigure={configureCard}
              />
            )}
          </View>
        );
      })}
    </>
  );

  const header = useScreenHeader({
    title: t('dashboardSettings.title', { defaultValue: 'Dashboard Settings' }),
    left: { kind: 'back' },
  });

  return (
    <View className="flex-1 bg-background">
      {header}
      <SettingsTargetScrollView
        contentContainerStyle={{
          padding: 16,
          paddingTop: 16,
          paddingBottom: insets.bottom + 80 + activeWorkoutBarPadding,
        }}
        contentInsetAdjustmentBehavior={
          usesNativeHeader ? 'automatic' : 'never'
        }
      >
        <SettingsTarget id="dashboardTabs" spaced>
          <SettingsRowGroup>
            <SettingsRow
              title={t('dashboardSettings.tabs', {
                defaultValue: 'Dashboard tabs',
              })}
              subtitle={t('dashboardSettings.tabsSubtitle', {
                defaultValue:
                  'Split the Dashboard into Summary, Nutrition, Activity and Wellness',
              })}
              subtitleNumberOfLines={0}
              rightAccessory={
                <Switch
                  testID="dashboard-tabs-switch"
                  accessibilityLabel={t('dashboardSettings.tabs', {
                    defaultValue: 'Dashboard tabs',
                  })}
                  value={dashboardTabsEnabled}
                  onValueChange={setDashboardTabsEnabled}
                />
              }
            />
          </SettingsRowGroup>
        </SettingsTarget>

        {dashboardTabsEnabled ? renderTabSections() : renderSingleList()}
        {visibleCards.length < orderedCards.length && (
          <FeaturesOffNotice
            className="-mt-3 mb-6"
            onManage={
              isConnected
                ? () => navigation.navigate('FeatureSettings')
                : undefined
            }
          />
        )}

        <SettingsTarget id="dashboardNutrients" spaced>
          <Text className="text-base font-semibold text-text-primary mb-1">
            {t('dashboardSettings.nutrientsHeading', {
              defaultValue: 'Dashboard Nutrients',
            })}
          </Text>
          <Text className="text-text-secondary text-sm mb-4">
            {t('dashboardSettings.nutrientsDescription', {
              defaultValue:
                'Choose which nutrients show on the Nutrients card. Tap one on the Dashboard to see where the day’s amount came from.',
            })}
          </Text>
        </SettingsTarget>

        <DashboardNutrientPicker />
      </SettingsTargetScrollView>
    </View>
  );
};

export default DashboardSettingsScreen;
