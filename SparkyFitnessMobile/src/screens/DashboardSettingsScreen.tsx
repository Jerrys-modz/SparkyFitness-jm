import { useMutation, useQueryClient } from '@tanstack/react-query';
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
import Toast from 'react-native-toast-message';

import { useActiveWorkoutBarPadding } from '../components/ActiveWorkoutBar';
import DashboardCardReorderList from '../components/DashboardCardReorderList';
import FeaturesOffNotice from '../components/FeaturesOffNotice';
import Icon from '../components/Icon';
import SettingsRow, { SettingsRowGroup } from '../components/SettingsRow';
import StatusView from '../components/StatusView';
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
import {
  useCustomNutrients,
  useNutrientDisplayPreferences,
  useServerConnection,
} from '../hooks';
import { nutrientDisplayPreferencesQueryKey } from '../hooks/queryKeys';
import { useScreenHeader } from '../hooks/useScreenHeader';
import { useDiscreetMode } from '../hooks/useDiscreetMode';
import { useMobileFeatures } from '../hooks/useMobileFeatures';
import {
  updateNutrientDisplayPreference,
  type NutrientDisplayPreference,
} from '../services/api/preferencesApi';
import { useNativeIOSHeadersActive } from '../services/nativeTabBarPreference';
import { useAppPreferencesStore } from '../stores/appPreferencesStore';
import type { RootStackScreenProps } from '../types/navigation';
import { resolveDashboardCardOrder } from '../utils/dashboardCardPreferences';
import { toggleNutrientVisibility } from '../utils/nutrientUtils';
import { mergeSubsetOrder } from '../utils/reorderUtils';

type DashboardSettingsScreenProps = RootStackScreenProps<'DashboardSettings'>;

const SUMMARY_VIEW_GROUP = 'summary';
const MOBILE_PLATFORM = 'mobile';

// Matches what the server synthesizes for the summary/mobile row when the user
// has never customized it. Only used defensively if the row is somehow absent
// after the preferences query has resolved — the real row is the merge base.
const SERVER_DEFAULT_SUMMARY_NUTRIENTS = [
  'calories',
  'protein',
  'carbs',
  'fat',
  'dietary_fiber',
];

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
  const weightProgressCardVisible = useAppPreferencesStore(
    (s) => s.weightProgressCardVisible
  );
  const setWeightProgressCardVisible = useAppPreferencesStore(
    (s) => s.setWeightProgressCardVisible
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
    weightProgress: weightProgressCardVisible,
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
        case 'weightProgress':
          setWeightProgressCardVisible(isVisible);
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
      setWeightProgressCardVisible,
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

  const queryClient = useQueryClient();
  const { isConnected } = useServerConnection();
  const { customNutrients, isLoading: isCustomLoading } = useCustomNutrients({
    enabled: isConnected,
  });
  const { preferences, isLoading: isPrefsLoading } =
    useNutrientDisplayPreferences({ enabled: isConnected });

  const isLoading = isConnected && (isCustomLoading || isPrefsLoading);

  // Base array is the raw summary/mobile row (NOT the summaryNutrients getter,
  // which strips 'calories' — using it as the merge base would silently drop
  // calories from the stored row on every PUT). The server guarantees this row
  // exists once preferences resolve; the default is defensive only.
  const summaryRow = preferences.find(
    (p) => p.view_group === SUMMARY_VIEW_GROUP && p.platform === MOBILE_PLATFORM
  );
  const base =
    summaryRow?.visible_nutrients ?? SERVER_DEFAULT_SUMMARY_NUTRIENTS;

  const mutation = useMutation({
    mutationFn: (visibleNutrients: string[]) =>
      updateNutrientDisplayPreference(
        SUMMARY_VIEW_GROUP,
        MOBILE_PLATFORM,
        visibleNutrients
      ),
    onMutate: async (visibleNutrients) => {
      await queryClient.cancelQueries({
        queryKey: nutrientDisplayPreferencesQueryKey,
      });
      const previous = queryClient.getQueryData<NutrientDisplayPreference[]>(
        nutrientDisplayPreferencesQueryKey
      );
      queryClient.setQueryData<NutrientDisplayPreference[]>(
        nutrientDisplayPreferencesQueryKey,
        (old = []) => {
          const idx = old.findIndex(
            (p) =>
              p.view_group === SUMMARY_VIEW_GROUP &&
              p.platform === MOBILE_PLATFORM
          );
          if (idx >= 0) {
            return old.map((p, i) =>
              i === idx ? { ...p, visible_nutrients: visibleNutrients } : p
            );
          }
          return [
            ...old,
            {
              view_group: SUMMARY_VIEW_GROUP,
              platform: MOBILE_PLATFORM,
              visible_nutrients: visibleNutrients,
            },
          ];
        }
      );
      return { previous };
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(
          nutrientDisplayPreferencesQueryKey,
          context.previous
        );
      }
      Toast.show({
        type: 'error',
        text1: t('common.error', { defaultValue: 'Error' }),
        text2: t('dashboardSettings.updateFailed', {
          defaultValue: 'Failed to update setting.',
        }),
      });
    },
    onSettled: () => {
      queryClient.invalidateQueries({
        queryKey: nutrientDisplayPreferencesQueryKey,
      });
    },
  });

  const handleToggle = useCallback(
    (name: string, value: boolean) => {
      mutation.mutate(toggleNutrientVisibility(base, name, value));
    },
    [base, mutation]
  );

  const renderContent = () => {
    if (isLoading) {
      return <StatusView inline loading />;
    }

    if (customNutrients.length === 0) {
      return (
        <View className="bg-surface rounded-xl p-4 mb-4 shadow-sm">
          <Text className="text-base font-semibold text-text-primary mb-2">
            {t('dashboardSettings.noCustomNutrients', {
              defaultValue: 'No custom nutrients',
            })}
          </Text>
          <Text className="text-text-secondary text-sm">
            {t('dashboardSettings.customNutrientsDescription', {
              defaultValue:
                'Add custom nutrients in Settings > Food Settings > Custom Nutrients. Once you add some, they will appear here so you can choose which show on your Dashboard.',
            })}
          </Text>
        </View>
      );
    }

    return (
      <NotSearchable reason="your own nutrients">
        <SettingsRowGroup>
          {customNutrients.map((cn) => (
            <SettingsRow
              key={cn.id}
              title={cn.name}
              subtitle={cn.unit}
              rightAccessory={
                <Switch
                  accessibilityLabel={cn.name}
                  value={base.includes(cn.name)}
                  onValueChange={(value) => handleToggle(cn.name, value)}
                />
              }
            />
          ))}
        </SettingsRowGroup>
      </NotSearchable>
    );
  };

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
          <Text className="text-base font-semibold text-text-primary mb-4">
            {t('dashboardSettings.customNutrientDisplay', {
              defaultValue: 'Custom Nutrient Display',
            })}
          </Text>
        </SettingsTarget>

        {renderContent()}
      </SettingsTargetScrollView>
    </View>
  );
};

export default DashboardSettingsScreen;
