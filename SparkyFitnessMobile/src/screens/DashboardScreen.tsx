import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { useCoachUnread } from '../hooks/useCoaches';
import type { CompositeScreenProps } from '@react-navigation/native';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQueryClient } from '@tanstack/react-query';
import { useWaitingWaterSummary } from '../hooks/useWaitingWaterSummary';
import {
  hasSupplementNutrition,
  isShownByFeature,
  toDisplayCarbs,
} from '@workspace/shared';
import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { formatLocalizedNumber } from '../localization';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
  useWindowDimensions,
  type ScrollViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCSSVariable } from 'uniwind';
import {
  useHideTabBarOnScroll,
  useShowTabBarOnChange,
} from '../hooks/useHideTabBarOnScroll';
import { useActiveWorkoutBarPadding } from '../components/ActiveWorkoutBar';
import CalendarSheet, {
  type CalendarSheetRef,
} from '../components/CalendarSheet';
import ActionSheet, {
  type ActionSheetItem,
  type ActionSheetRef,
} from '../components/ActionSheet';
import ActivityRingsCard from '../components/ActivityRingsCard';
import CalorieRingCard from '../components/CalorieRingCard';
import WeeklyCalorieBudgetCard from '../components/WeeklyCalorieBudgetCard';
import CycleCard from '../components/CycleCard';
import DateNavigator from '../components/DateNavigator';
import HideableHeader from '../components/HideableHeader';
import { useHideNativeHeaderOnScroll } from '../hooks/useHideNativeHeaderOnScroll';
import FamilyDashboardView from '../components/FamilyDashboardView';
import ExerciseProgressCard from '../components/ExerciseProgressCard';
import FastingCard from '../components/FastingCard';
import HydrationReminderReconciler from '../components/HydrationReminderReconciler';
import MealReminderReconciler from '../components/MealReminderReconciler';
import MacroAlertReconciler from '../components/MacroAlertReconciler';
import HealthTrendsPager from '../components/HealthTrendsPager';
import HealthTrendTiles from '../components/HealthTrendTiles';
import GlanceStrip from '../components/GlanceStrip';
import HeartRateDashboardCard from '../components/dashboard/HeartRateDashboardCard';
import MealsDashboardCard from '../components/dashboard/MealsDashboardCard';
import ReadinessDashboardCard from '../components/dashboard/ReadinessDashboardCard';
import SleepDashboardCard from '../components/dashboard/SleepDashboardCard';
import StepsDashboardCard from '../components/dashboard/StepsDashboardCard';
import SummaryStatusLine from '../components/dashboard/SummaryStatusLine';
import WorkoutsDashboardCard from '../components/dashboard/WorkoutsDashboardCard';
import type { HealthTrendKey } from '../constants/healthTrends';
import { useToday } from '../hooks/useDeviceClock';
import { useStandHours } from '../hooks/useStandHours';
import { useStartPlanAssignment } from '../hooks/useStartPlanAssignment';
import { useWorkoutHeartRateZones } from '../hooks/useWorkoutHeartRateZones';
import { roundedEnergy } from '../utils/energyUnit';
import {
  ACTIVE_POINTS_DAILY_GOAL,
  activePointsFromZones,
  buildActivityRings,
  resolveActivityRingKeys,
} from '../utils/activityRings';
import {
  selectTileTrends,
  summarizeHealthTrend,
  type HealthTrendTileSummary,
} from '../utils/healthTrendTiles';
import { openExerciseSession } from '../utils/openExerciseSession';
import {
  coveredPinnedKeys,
  pickGlanceMetrics,
  pinnedTrendKeys,
  resolveGlanceCandidates,
} from '../utils/pinnedMetrics';
import WeightPlateauCard from '../components/WeightPlateauCard';
import { useCustomReportList } from '../hooks/useCustomReports';
import { selectPinnedCustomReports } from '../utils/pinnedCustomReports';
import { useWeightTrendOptions } from '../hooks/useWeightTrendOptions';
import HydrationGauge from '../components/HydrationGauge';
import CustomWaterAmountSheet, {
  type CustomWaterAmountSheetRef,
} from '../components/CustomWaterAmountSheet';
import CaffeineCard from '../components/CaffeineCard';
import BloodAlcoholCard from '../components/BloodAlcoholCard';
import { useBackgroundWaterSync } from '../hooks/useBackgroundWaterSync';
import Icon from '../components/Icon';
import { useEnergyUnit } from '../hooks/useEnergyUnit';
import {
  breastfeedingLabel,
  fromExerciseNote,
} from '../utils/breastfeedingLabel';
import MacroCard from '../components/MacroCard';
import MedicationsCard from '../components/MedicationsCard';
import { MindfulnessCard } from '../components/mindfulness/MindfulnessCard';
import SymptomsCard from '../components/SymptomsCard';
import MoodCard from '../components/mood/MoodCard';
import LabResultsCard from '../components/labs/LabResultsCard';
import WeightProgressCard from '../components/reports/WeightProgressCard';
import OralCareCard from '../components/oralCare/OralCareCard';
import { oralCareQueryKeyRoot } from '../hooks/useOralCare';
import RoutinesCard from '../components/RoutinesCard';
import YearInReviewCard from '../components/YearInReviewCard';
import { routinesQueryKeyRoot, useRoutinesForDay } from '../hooks/useRoutines';
import ChallengesCard from '../components/challenges/ChallengesCard';
import NextMilestoneCard from '../components/milestones/NextMilestoneCard';
import { challengesQueryKeyRoot } from '../hooks/useChallenges';
import ProgressPhotosCard from '../components/ProgressPhotosCard';
import TrainingLoadDashboardCard from '../components/TrainingLoadDashboardCard';
import BodyBatteryStressCard from '../components/BodyBatteryStressCard';
import DailyScoresDashboardCard from '../components/DailyScoresDashboardCard';
import { DASHBOARD_TWO_COLUMN_MIN_WIDTH } from '../components/ReadableWidthLayout';
import SegmentedControl, { type Segment } from '../components/SegmentedControl';
import StatusView from '../components/StatusView';
import { ServerStatusView } from '../components/ServerGate';
import { useVersionWarning } from '../hooks/useVersionWarning';
import VersionWarningBanner from '../components/VersionWarningBanner';
import AccountNoticeCard from '../components/AccountNoticeCard';
import OfflineBanner from '../components/OfflineBanner';
import type { DailySummary } from '../types/dailySummary';
import { NUTRIENT_META, getNutrientLabel } from '../constants/nutrients';
import {
  fastingRootQueryKey,
  medicationsRootQueryKey,
  useCustomNutrients,
  useDailySummary,
  useBloodAlcohol,
  useFamilyUsers,
  useCaffeineKinetics,
  useHealthTrends,
  useMeasurements,
  useNutrientDisplayPreferences,
  usePreferences,
  useProfile,
  useServerConnection,
  useWaterIntakeMutation,
  useWidgetSync,
} from '../hooks';
import { familyDiaryUserName } from '../utils/familyDiary';
import { useCheckInPhotoDates } from '../hooks/useCheckInPhotos';
import { invalidateIntakeKinetics } from '../hooks/invalidateIntakeKinetics';
import { useWidgetExtras } from '../hooks/useWidgetExtras';
import {
  cyclesQueryKey,
  fastingCurrentQueryKey,
  moodEntriesRootQueryKey,
  labLatestQueryKey,
  labMarkersQueryKey,
  pregnancyCurrentQueryKey,
  pregnancyOverviewQueryKey,
  trainingLoadRootQueryKey,
  milestonesQueryKey,
  bodyBatteryStressRootQueryKey,
  dailyScoresRootQueryKey,
  waterContainersQueryKey,
  customReportsQueryKey,
  customReportDataQueryKeyRoot,
  externalProvidersQueryKey,
  familyUsersQueryKey,
  fitnessFatigueRootQueryKey,
  heartRateRangeQueryKeyRoot,
  mealTypesQueryKey,
  sleepDayQueryKeyRoot,
  workoutPlansRootQueryKey,
  accountRequestsQueryKey,
} from '../hooks/queryKeys';
import { refreshCycleSettings } from '../hooks/useCycleSettings';
import { useDateColumnCollapsed } from '../hooks/useDateColumnCollapsed';
import { crossfadeHeaderColumn } from '../../modules/side-bar-metrics';
import { useHeaderActionColors } from '../hooks/useHeaderActionColors';
import {
  useMindfulnessDay,
  useMindfulnessMutations,
} from '../hooks/useMindfulness';
import { useNativeIOSTabsActive } from '../services/nativeTabBarPreference';
import { useVerticalBar } from '../hooks/useVerticalBar';
import { useAppPreferencesStore } from '../stores/appPreferencesStore';
import { useDiaryDateStore } from '../stores/diaryDateStore';
import type { HealthTrendDateRange } from '../types/healthTrends';
import {
  resolveHealthTrendOrder,
  selectTrendsShownByFeature,
  selectVisibleHealthTrends,
} from '../utils/healthTrendPreferences';
import { resolveDashboardCardOrder } from '../utils/dashboardCardPreferences';
import {
  DASHBOARD_CARD_FEATURES,
  type DashboardCardKey,
} from '../constants/dashboardCards';
import {
  ASK_SPARKY_PROMPTS,
  DASHBOARD_TABS,
  DASHBOARD_TAB_LABELS,
  resolveDashboardTab,
  resolveHomeTabCards,
  resolveSummaryCards,
  withoutTabsOnlyCards,
} from '../constants/dashboardTabs';
import { useMobileFeatures } from '../hooks/useMobileFeatures';
import type { RootStackParamList, TabParamList } from '../types/navigation';
import { formatDateLabel, getDateRelationToToday } from '../utils/dateUtils';
import { setNativeHeaderDatePickerOptions } from '../utils/nativeHeaderDatePicker';
import type { NativeHeaderNavigation } from '../utils/nativeHeaderItems';
import { getNetCarbsValue } from '../utils/nutrientUtils';
import { weightFromKg } from '../utils/unitConversions';
import { resolveWeightGoal } from '../utils/healthTrendGoals';

const DEFAULT_TREND_RANGE: HealthTrendDateRange = '7d';

const RANGE_SEGMENTS = (
  t: (key: string, options: { defaultValue: string }) => string
): Segment<HealthTrendDateRange>[] => [
  { key: '7d', label: t('ranges.7d', { defaultValue: '7d' }) },
  { key: '30d', label: t('ranges.30d', { defaultValue: '30d' }) },
  { key: '90d', label: t('ranges.90d', { defaultValue: '90d' }) },
];

type DashboardScreenProps = CompositeScreenProps<
  BottomTabScreenProps<TabParamList, 'Dashboard'>,
  NativeStackScreenProps<RootStackParamList>
>;

/**
 * Lays the visible cards out in one column, or on a wide window (iPad) in two
 * columns read left to right, top to bottom. Every card keeps one keyed
 * wrapper under one parent in both modes, so rotating the window or a card
 * appearing never remounts the others (which would reset their sheets and
 * timers). Each row is as tall as its taller card.
 */
function renderDashboardCardColumns(
  cards: React.ReactNode[],
  twoColumns: boolean
): React.ReactNode {
  return (
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
      }}
    >
      {cards.map((card, index) =>
        React.isValidElement(card) ? (
          <View
            key={card.key ?? index}
            style={{ width: twoColumns ? '49%' : '100%' }}
          >
            {card}
          </View>
        ) : null
      )}
    </View>
  );
}

const DashboardScreen: React.FC<DashboardScreenProps> = ({ navigation }) => {
  const { t, i18n: translationI18n } = useTranslation();
  const energyUnit = useEnergyUnit();
  const dateLocale = translationI18n.language.startsWith('pl')
    ? 'pl-PL'
    : 'en-US';
  const queryClient = useQueryClient();
  const selectedDate = useDiaryDateStore((s) => s.selectedDate);
  const setSelectedDate = useDiaryDateStore((s) => s.setSelectedDate);
  const goToPreviousDay = useDiaryDateStore((s) => s.goToPreviousDay);
  const goToNextDay = useDiaryDateStore((s) => s.goToNextDay);
  const goToToday = useDiaryDateStore((s) => s.goToToday);
  const syncTodayRollover = useDiaryDateStore((s) => s.syncTodayRollover);
  // The graph on screen in the pager, whose range the control above it sets;
  // null on a pinned custom chart, which shares one range of its own.
  const [activeTrendKey, setActiveTrendKey] = useState<HealthTrendKey | null>(
    null
  );
  const [customReportRange, setCustomReportRange] =
    useState<HealthTrendDateRange>(DEFAULT_TREND_RANGE);
  const scrollViewRef = useRef<ScrollViewInstance>(null);
  const calendarRef = useRef<CalendarSheetRef>(null);
  const customAmountSheetRef = useRef<CustomWaterAmountSheetRef>(null);

  // Only reset to today when the calendar day has actually changed (midnight rollover)
  useFocusEffect(
    useCallback(() => {
      syncTodayRollover();
    }, [syncTodayRollover])
  );

  // Re-tapping the active Dashboard tab acts as a quick return to
  // today's summary and the top of the screen.
  useEffect(() => {
    return navigation.addListener('tabPress', () => {
      if (navigation.isFocused()) {
        goToToday();
        scrollViewRef.current?.scrollTo({ y: 0, animated: true });
      }
    });
  }, [navigation, goToToday]);
  // The photo-day markers are fetched on first calendar open rather than at
  // mount: a user who never opens the picker should not pay a request for it.
  const [calendarOpened, setCalendarOpened] = useState(false);
  const { dates: photoDates } = useCheckInPhotoDates(calendarOpened);
  const openCalendar = useCallback(() => {
    setCalendarOpened(true);
    calendarRef.current?.present();
  }, []);
  const handleCalendarSelect = useCallback(
    (date: string) => setSelectedDate(date),
    [setSelectedDate]
  );
  const usesNativeTabs = useNativeIOSTabsActive();
  const { width: windowWidth } = useWindowDimensions();
  const twoColumnCards = windowWidth >= DASHBOARD_TWO_COLUMN_MIN_WIDTH;
  const insets = useSafeAreaInsets();
  // The system's own vertical bar, not just side insets: a notched iPhone in
  // landscape has insets and keeps horizontal bars.
  const verticalBar = useVerticalBar();
  // A live activity lengthens the status cluster in a side-bar pose and can
  // push the date buttons onto the Add button; then only the calendar stays.
  const dateColumnCollapsed = useDateColumnCollapsed(verticalBar);
  const lastDateCollapsedRef = useRef<boolean | null>(null);
  const { defaultColor: nativeHeaderActionColor } = useHeaderActionColors();
  const datePastColor =
    (useCSSVariable('--color-date-past') as string) || '#f97316';
  const dateFutureColor =
    (useCSSVariable('--color-date-future') as string) || '#0ea5e9';

  const {
    isConnected,
    isLoading: isConnectionLoading,
    status: connectionStatus,
    refetch: recheckConnection,
    connectedServer,
  } = useServerConnection();
  // Keep the version check mounted while switching days and loading summaries.
  const versionNotice = useVersionWarning(connectedServer);
  // With the server away the Dashboard shows what the phone holds: the day's
  // totals (the last copy plus what is waiting to upload) and the water card.
  const isOffline = !isConnectionLoading && connectionStatus === 'unreachable';
  const familySheetRef = useRef<ActionSheetRef>(null);
  const [viewingFamilyUserId, setViewingFamilyUserId] = useState<string | null>(
    null
  );
  const { data: familyUsers = [] } = useFamilyUsers({
    enabled: isConnected,
    refetchOnFocus: true,
  });
  const hasFamilyUsers = isConnected && familyUsers.length > 0;
  // Derived from the live member list, so a member whose access was revoked
  // drops out of the toggle without an effect.
  const viewingFamilyUser =
    familyUsers.find((user) => user.userId === viewingFamilyUserId) ?? null;
  const unnamedMember = t('familyDiary.unnamedMember', {
    defaultValue: 'Family member',
  });
  const familyToggleLabel = viewingFamilyUser
    ? t('dashboard.showMyDashboard', { defaultValue: 'Show my dashboard' })
    : t('dashboard.showFamilyDashboard', {
        defaultValue: 'Show family dashboard',
      });
  const familySheetItems: ActionSheetItem[] = [
    {
      key: 'self',
      label: t('dashboard.myDashboard', { defaultValue: 'My dashboard' }),
      onPress: () => setViewingFamilyUserId(null),
    },
    ...familyUsers.map((user) => ({
      key: user.userId,
      label: familyDiaryUserName(user, unnamedMember),
      icon: 'people' as const,
      onPress: () => setViewingFamilyUserId(user.userId),
    })),
  ];
  // One member: the button toggles straight between you and them, like the
  // web. Several: it asks which profile to show.
  const toggleFamilyDashboard = useCallback(() => {
    if (viewingFamilyUser) {
      setViewingFamilyUserId(null);
    } else if (familyUsers.length === 1) {
      setViewingFamilyUserId(familyUsers[0].userId);
    } else {
      familySheetRef.current?.present();
    }
  }, [familyUsers, viewingFamilyUser]);

  const syncNativeHeaderDatePicker = useCallback(() => {
    if (!usesNativeTabs) return;
    // Beside a vertical bar, wait for the first measurement: setting all three
    // date buttons and collapsing a moment later makes the pill jump.
    if (dateColumnCollapsed === null) return;
    // The system swaps native bar items with no animation: when the group
    // changes under an already-visible pill, dissolve it instead of popping.
    // Only on the screen being looked at: the screen under a pushed one still
    // follows the live activity (so its buttons are right on return), and the
    // column on show then belongs to the screen on top.
    if (
      lastDateCollapsedRef.current !== null &&
      lastDateCollapsedRef.current !== dateColumnCollapsed &&
      navigation.isFocused()
    ) {
      crossfadeHeaderColumn();
    }
    lastDateCollapsedRef.current = dateColumnCollapsed;

    const relation = getDateRelationToToday(selectedDate);
    const dateTintColor =
      relation === 'past'
        ? datePastColor
        : relation === 'future'
          ? dateFutureColor
          : nativeHeaderActionColor;

    setNativeHeaderDatePickerOptions(
      navigation as unknown as NativeHeaderNavigation,
      {
        selectedDate,
        onPreviousDate: goToPreviousDay,
        onDatePress: openCalendar,
        onNextDate: goToNextDay,
        tintColor: nativeHeaderActionColor,
        dateTintColor,
        compactCalendarButton: verticalBar,
        collapseToCalendar: dateColumnCollapsed ?? false,
        accessibilityLabel: t('dashboard.chooseDate', {
          defaultValue: 'Choose dashboard date',
        }),
        previousDayLabel: t('common.previousDay', {
          defaultValue: ': previous day',
        }),
        nextDayLabel: t('common.nextDay', { defaultValue: ': next day' }),
        dateLabel: `${formatDateLabel(selectedDate, t, dateLocale)} ▾`,
        t,
        locale: dateLocale,
        leadingAction: hasFamilyUsers
          ? {
              sfSymbol: viewingFamilyUser
                ? 'person.2.circle.fill'
                : 'person.2.fill',
              onPress: toggleFamilyDashboard,
              accessibilityLabel: familyToggleLabel,
              identifier: 'family-dashboard',
            }
          : undefined,
      }
    );
  }, [
    familyToggleLabel,
    hasFamilyUsers,
    toggleFamilyDashboard,
    viewingFamilyUser,
    dateFutureColor,
    dateLocale,
    datePastColor,
    goToNextDay,
    goToPreviousDay,
    nativeHeaderActionColor,
    navigation,
    openCalendar,
    selectedDate,
    t,
    usesNativeTabs,
    verticalBar,
    dateColumnCollapsed,
  ]);

  const { summary, isLoading, isError, refetch } = useDailySummary({
    date: selectedDate,
    enabled: isConnected || isOffline,
  });
  // A day with no saved summary while the server is away still has its water
  // card; only what is waiting to upload is counted.
  const waitingOnlySummary = useWaitingWaterSummary(
    selectedDate,
    isOffline && !isLoading && !summary
  );
  const { profile } = useProfile();
  const {
    preferences,
    isLoading: isPreferencesLoading,
    isError: isPreferencesError,
    refetch: refetchPreferences,
  } = usePreferences({
    enabled: isConnected,
  });
  const {
    measurements,
    isLoading: isMeasurementsLoading,
    isError: isMeasurementsError,
    refetch: refetchMeasurements,
  } = useMeasurements({
    date: selectedDate,
    enabled: isConnected,
  });
  const {
    increment: incrementWater,
    decrement: decrementWater,
    unit: waterUnit,
    servingVolume,
    isContainersLoaded,
    containers: waterContainers,
    quickAddPresets: waterQuickAddPresets,
    logPreset: logWaterPreset,
    logCustomAmount: logCustomWaterAmount,
    activeContainer: activeWaterContainer,
    selectContainer: selectWaterContainer,
  } = useWaterIntakeMutation({
    date: selectedDate,
    enabled: isConnected || isOffline,
  });

  // A linked container has no volume of its own, so state what one press logs
  // in the linked variant's own unit instead of a millilitre figure it does
  // not have.
  const linkedPressLabel = useMemo(() => {
    if (activeWaterContainer?.linked_meal_id) {
      // "1 serving · Morning shake" (#2898).
      const amount = `${formatLocalizedNumber(Number(activeWaterContainer.linked_quantity ?? 1), { maximumFractionDigits: 2 })} ${activeWaterContainer.linked_meal_serving_unit || 'serving'}`;
      const meal = activeWaterContainer.linked_meal_name;
      return meal ? `${amount} \u00b7 ${meal}` : amount;
    }
    if (!activeWaterContainer?.linked_food_id) return undefined;
    const quantity = Number(activeWaterContainer.linked_quantity ?? 1);
    const unit = activeWaterContainer.linked_variant_serving_unit || '';
    const name = activeWaterContainer.linked_food_name || '';
    if (!unit || !Number.isFinite(quantity) || quantity <= 0) return name;
    const amount = `${formatLocalizedNumber(quantity, { maximumFractionDigits: 2 })} ${unit}`;
    return name ? `${amount} \u00b7 ${name}` : amount;
  }, [activeWaterContainer]);

  // Each preset states what one tap logs, in the linked drink's own unit --
  // the same phrasing the selected container uses above it.
  const quickAddOptions = useMemo(
    () =>
      waterQuickAddPresets.map((preset) => {
        const quantity = Number(preset.linked_quantity ?? 1);
        const unit = preset.linked_meal_id
          ? preset.linked_meal_serving_unit || 'serving'
          : preset.linked_variant_serving_unit || '';
        return {
          id: preset.id,
          name:
            preset.linked_food_name || preset.linked_meal_name || preset.name,
          pressLabel:
            unit && Number.isFinite(quantity) && quantity > 0
              ? `${formatLocalizedNumber(quantity, { maximumFractionDigits: 2 })} ${unit}`
              : undefined,
        };
      }),
    [waterQuickAddPresets]
  );

  const healthTrendOrder = useAppPreferencesStore((s) => s.healthTrendOrder);
  const hiddenHealthTrends = useAppPreferencesStore(
    (s) => s.hiddenHealthTrends
  );
  const pinnedCustomReportIds = useAppPreferencesStore(
    (s) => s.pinnedCustomReportIds
  );
  const { isEnabled: isFeatureOn } = useMobileFeatures();
  const dashboardCardOrder = useAppPreferencesStore(
    (s) => s.dashboardCardOrder
  );
  const dashboardTabsEnabled = useAppPreferencesStore(
    (s) => s.dashboardTabsEnabled
  );
  const savedDashboardTab = useAppPreferencesStore((s) => s.dashboardTab);
  const setDashboardTab = useAppPreferencesStore((s) => s.setDashboardTab);
  const dashboardTabCardOrders = useAppPreferencesStore(
    (s) => s.dashboardTabCardOrders
  );
  const dashboardSummaryCards = useAppPreferencesStore(
    (s) => s.dashboardSummaryCards
  );
  const dashboardTab = resolveDashboardTab(savedDashboardTab);
  // The cards of the open tab, or of the whole Dashboard with tabs off. With
  // tabs on Ask Sparky is not among them: it is drawn above every tab.
  const orderedDashboardCards = useMemo(() => {
    const sharedOrder = resolveDashboardCardOrder(dashboardCardOrder);
    const cards = !dashboardTabsEnabled
      ? withoutTabsOnlyCards(sharedOrder)
      : dashboardTab === 'summary'
        ? resolveSummaryCards(dashboardSummaryCards)
        : resolveHomeTabCards(
            dashboardTab,
            dashboardTabCardOrders[dashboardTab],
            sharedOrder
          );
    return cards.filter((cardKey) =>
      isShownByFeature(DASHBOARD_CARD_FEATURES[cardKey], isFeatureOn)
    );
  }, [
    dashboardCardOrder,
    dashboardTabsEnabled,
    dashboardTab,
    dashboardSummaryCards,
    dashboardTabCardOrders,
    isFeatureOn,
  ]);
  // A card that is not on the open tab fetches nothing. With tabs off the one
  // list holds every card but those made for the tabs.
  const isOnOpenTab = (key: DashboardCardKey) =>
    orderedDashboardCards.includes(key);
  const trendsOnOpenTab = isOnOpenTab('healthTrends');
  const caffeineOnOpenTab = isOnOpenTab('caffeine');
  // Height of the open tab's cards: a card can draw nothing by itself (no
  // training load yet, no challenges), which only its layout tells.
  const [tabCardsHeight, setTabCardsHeight] = useState<number | null>(null);
  const { reports: savedCustomReports } = useCustomReportList({
    enabled: isConnected && pinnedCustomReportIds.length > 0 && trendsOnOpenTab,
  });
  const pinnedCustomReports = useMemo(
    () => selectPinnedCustomReports(savedCustomReports, pinnedCustomReportIds),
    [savedCustomReports, pinnedCustomReportIds]
  );
  // A graph of a feature turned off in Settings → Features leaves the pager (and is not
  // fetched); its place and switch are kept for when the feature comes back.
  const visibleTrends = useMemo(
    () =>
      selectTrendsShownByFeature(
        selectVisibleHealthTrends(
          resolveHealthTrendOrder(healthTrendOrder),
          hiddenHealthTrends
        ),
        isFeatureOn
      ),
    [healthTrendOrder, hiddenHealthTrends, isFeatureOn]
  );

  const healthTrendRanges = useAppPreferencesStore((s) => s.healthTrendRanges);
  const setHealthTrendRange = useAppPreferencesStore(
    (s) => s.setHealthTrendRange
  );
  const healthTrendsLayout = useAppPreferencesStore(
    (s) => s.healthTrendsLayout
  );
  const healthTrendTiles = useAppPreferencesStore((s) => s.healthTrendTiles);
  const showReportsLink = useAppPreferencesStore(
    (s) => s.healthTrendsShowReportsLink
  );
  const showRangeControl = useAppPreferencesStore(
    (s) => s.healthTrendsShowRangeControl
  );
  const tileTrends = useMemo(
    () => selectTileTrends(visibleTrends, healthTrendTiles),
    [visibleTrends, healthTrendTiles]
  );
  const glanceOnOpenTab = isOnOpenTab('pinnedMetrics');
  const savedPinnedMetrics = useAppPreferencesStore((s) => s.pinnedMetrics);
  const pinnedAuto = useAppPreferencesStore((s) => s.pinnedAuto);
  // What the At a Glance strip may draw, before data and other cards narrow it down.
  const glanceCandidates = useMemo(
    () =>
      glanceOnOpenTab
        ? resolveGlanceCandidates(pinnedAuto, savedPinnedMetrics)
        : [],
    [glanceOnOpenTab, pinnedAuto, savedPinnedMetrics]
  );
  // Only the graphs something on screen draws are loaded: the Health Trends
  // card's (the chosen ones in the tiles layout) and the strip's.
  const loadedTrends = useMemo(() => {
    const cardTrends =
      healthTrendsLayout === 'tiles' ? tileTrends : visibleTrends;
    return [
      ...new Set([
        ...(trendsOnOpenTab ? cardTrends : []),
        ...pinnedTrendKeys(glanceCandidates),
      ]),
    ];
  }, [
    healthTrendsLayout,
    tileTrends,
    visibleTrends,
    trendsOnOpenTab,
    glanceCandidates,
  ]);
  const rangeOf = (key: HealthTrendKey): HealthTrendDateRange =>
    healthTrendRanges[key] ?? DEFAULT_TREND_RANGE;

  // Each graph has its own window, but a fetch covers one. One hook per window,
  // each loading only the graphs set to it; a window nobody uses fetches nothing.
  const trends7d = useHealthTrends({
    range: '7d',
    enabled: isConnected,
    activeTrends: loadedTrends.filter((key) => rangeOf(key) === '7d'),
  });
  const trends30d = useHealthTrends({
    range: '30d',
    enabled: isConnected,
    activeTrends: loadedTrends.filter((key) => rangeOf(key) === '30d'),
  });
  const trends90d = useHealthTrends({
    range: '90d',
    enabled: isConnected,
    activeTrends: loadedTrends.filter((key) => rangeOf(key) === '90d'),
  });
  const trendsByRange = {
    '7d': trends7d,
    '30d': trends30d,
    '90d': trends90d,
  } satisfies Record<HealthTrendDateRange, typeof trends7d>;
  const trends = {
    steps: trendsByRange[rangeOf('steps')].steps,
    weight: trendsByRange[rangeOf('weight')].weight,
    sleep: trendsByRange[rangeOf('sleep')].sleep,
    hydration: trendsByRange[rangeOf('hydration')].hydration,
    calories: trendsByRange[rangeOf('calories')].calories,
    heartRate: trendsByRange[rangeOf('heartRate')].heartRate,
    vo2max: trendsByRange[rangeOf('vo2max')].vo2max,
    mood: trendsByRange[rangeOf('mood')].mood,
    bloodPressure: trendsByRange[rangeOf('bloodPressure')].bloodPressure,
    expenditure: trendsByRange[rangeOf('expenditure')].expenditure,
  };
  const { refetch: refetchTrends7d } = trends7d;
  const { refetch: refetchTrends30d } = trends30d;
  const { refetch: refetchTrends90d } = trends90d;
  const refetchTrends = useCallback(
    () =>
      Promise.all([refetchTrends7d(), refetchTrends30d(), refetchTrends90d()]),
    [refetchTrends7d, refetchTrends30d, refetchTrends90d]
  );

  const { customNutrients, refetch: refetchCustomNutrients } =
    useCustomNutrients({ enabled: isConnected });
  const { summaryNutrients, refetch: refetchNutrientPrefs } =
    useNutrientDisplayPreferences({ enabled: isConnected });

  useBackgroundWaterSync(activeWaterContainer);
  // The hydration card and the hydration trend must agree on the unit, so both read it
  // from here rather than each resolving the fallback chain themselves.
  const waterDisplayUnit = waterUnit || preferences?.water_display_unit || 'ml';
  const widgetExtras = useWidgetExtras({
    measurements,
    date: summary?.date,
    enabled: isConnected,
    weightUnit: preferences?.default_weight_unit,
    waterUnit: waterDisplayUnit,
  });
  useWidgetSync(
    summary,
    {
      drinkMl: servingVolume,
      unit: waterDisplayUnit,
      canLog: true,
    },
    widgetExtras
  );

  // The chart is a single-axis line graph; if the user picked stones+lbs, plot lbs.
  const weightUnit: 'kg' | 'lbs' =
    (preferences?.default_weight_unit ?? 'kg') === 'kg' ? 'kg' : 'lbs';
  const weightSeries = useMemo(() => {
    if (weightUnit === 'kg') return trends.weight;
    return {
      ...trends.weight,
      data: trends.weight.data.map((p) => ({
        ...p,
        weight: weightFromKg(p.weight, weightUnit),
      })),
    };
  }, [trends.weight, weightUnit]);
  const weightGoal = resolveWeightGoal(profile?.target_weight, weightUnit);
  const weightTrendOptions = useWeightTrendOptions();
  const distanceUnit: 'km' | 'miles' =
    preferences?.default_distance_unit === 'miles' ? 'miles' : 'km';
  const isToday = selectedDate === useToday();

  // CSS variable macro colors are theme-aware (lower saturation than hardcoded hex)
  const [
    proteinColor,
    carbsColor,
    fatColor,
    fiberColor,
    progressTrackOverfillColor,
  ] = useCSSVariable([
    '--color-macro-protein',
    '--color-macro-carbs',
    '--color-macro-fat',
    '--color-macro-fiber',
    '--color-progress-overfill',
  ]) as [string, string, string, string, string];

  const accentColor = useCSSVariable('--color-accent-primary') as string;

  const [chartPage, setChartPage] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const activeWorkoutBarPadding = useActiveWorkoutBarPadding();
  const onTabBarScroll = useHideTabBarOnScroll();
  const calorieRingCardVisible = useAppPreferencesStore(
    (s) => s.calorieRingCardVisible
  );
  const macrosCardVisible = useAppPreferencesStore((s) => s.macrosCardVisible);
  const exerciseCardVisible = useAppPreferencesStore(
    (s) => s.exerciseCardVisible
  );
  const fastingCardVisible = useAppPreferencesStore(
    (s) => s.fastingCardVisible
  );
  const cycleCardVisible = useAppPreferencesStore((s) => s.cycleCardVisible);
  const hydrationCardVisible = useAppPreferencesStore(
    (s) => s.hydrationCardVisible
  );
  const caffeineCardVisible = useAppPreferencesStore(
    (s) => s.caffeineCardVisible
  );
  const {
    kinetics: caffeineKinetics,
    nowMs: caffeineNowMs,
    isLoading: isCaffeineLoading,
    refetch: refetchCaffeine,
  } = useCaffeineKinetics(
    selectedDate,
    caffeineCardVisible && caffeineOnOpenTab
  );
  const bloodAlcoholCardVisible = useAppPreferencesStore(
    (s) => s.bloodAlcoholCardVisible
  );
  const {
    estimate: bloodAlcoholEstimate,
    nowMs: bloodAlcoholNowMs,
    isLoading: isBloodAlcoholLoading,
  } = useBloodAlcohol(
    selectedDate,
    bloodAlcoholCardVisible && isOnOpenTab('bloodAlcohol')
  );
  const askSparkyVisible = useAppPreferencesStore((s) => s.askSparkyVisible);
  // Unread coach messages (#2013) show on the Ask Sparky card, which opens on
  // the coach with the newest one.
  const { data: coachUnread } = useCoachUnread();
  const coachUnreadTotal = coachUnread?.total ?? 0;
  const newestCoachId = [...(coachUnread?.by_coach ?? [])].sort((a, b) =>
    b.latest_at.localeCompare(a.latest_at)
  )[0]?.coach_id;
  const medicationsCardVisible = useAppPreferencesStore(
    (s) => s.medicationsCardVisible
  );
  const moodCardVisible = useAppPreferencesStore((s) => s.moodCardVisible);
  const symptomsCardVisible = useAppPreferencesStore(
    (s) => s.symptomsCardVisible
  );
  const progressPhotosCardVisible = useAppPreferencesStore(
    (s) => s.progressPhotosCardVisible
  );
  const healthTrendsCardVisible = useAppPreferencesStore(
    (s) => s.healthTrendsCardVisible
  );
  const mindfulnessCardVisible = useAppPreferencesStore(
    (s) => s.mindfulnessCardVisible
  );
  const labResultsCardVisible = useAppPreferencesStore(
    (s) => s.labResultsCardVisible
  );
  const weightProgressCardVisible = useAppPreferencesStore(
    (s) => s.weightProgressCardVisible
  );
  const oralCareCardVisible = useAppPreferencesStore(
    (s) => s.oralCareCardVisible
  );
  const routinesCardVisible = useAppPreferencesStore(
    (s) => s.routinesCardVisible
  );
  // The same day query the card reads: with no routines the card draws
  // nothing, so it is left out of the grid rather than leaving an empty cell.
  const routinesCardShown = routinesCardVisible && isFeatureOn('routines');
  const { data: dashboardRoutines } = useRoutinesForDay(
    selectedDate,
    routinesCardShown && isOnOpenTab('routines')
  );
  const hasDashboardRoutines = (dashboardRoutines?.routines.length ?? 0) > 0;
  const challengesCardVisible = useAppPreferencesStore(
    (s) => s.challengesCardVisible
  );
  const milestonesCardVisible = useAppPreferencesStore(
    (s) => s.milestonesCardVisible
  );
  const trainingLoadCardVisible = useAppPreferencesStore(
    (s) => s.trainingLoadCardVisible
  );
  const dailyScoresCardVisible = useAppPreferencesStore(
    (s) => s.dailyScoresCardVisible
  );
  const mealsCardVisible = useAppPreferencesStore((s) => s.mealsCardVisible);
  const stepsCardVisible = useAppPreferencesStore((s) => s.stepsCardVisible);
  const heartRateCardVisible = useAppPreferencesStore(
    (s) => s.heartRateCardVisible
  );
  const sleepCardVisible = useAppPreferencesStore((s) => s.sleepCardVisible);
  const readinessCardVisible = useAppPreferencesStore(
    (s) => s.readinessCardVisible
  );
  const workoutsCardVisible = useAppPreferencesStore(
    (s) => s.workoutsCardVisible
  );
  const startPlanAssignment = useStartPlanAssignment(navigation, {
    enabled: isConnected && workoutsCardVisible && isOnOpenTab('workouts'),
  });

  const activityRingsCardVisible = useAppPreferencesStore(
    (s) => s.activityRingsCardVisible
  );
  const activityRingStyle = useAppPreferencesStore((s) => s.activityRingStyle);
  const activityRingCustom = useAppPreferencesStore(
    (s) => s.activityRingCustom
  );
  const activityRingsCompact = useAppPreferencesStore(
    (s) => s.activityRingsCompact
  );
  const standGoalHours = useAppPreferencesStore((s) => s.standGoalHours);
  const ringsOnScreen =
    activityRingsCardVisible && isOnOpenTab('activityRings');
  const activityRingKeys = resolveActivityRingKeys(
    activityRingStyle,
    activityRingCustom
  );
  const drawsRing = (key: 'stand' | 'points') =>
    (ringsOnScreen && activityRingKeys.includes(key)) ||
    glanceCandidates.some(
      (metric) => metric.kind === 'ring' && metric.key === key
    );
  // Stand hours are a HealthKit read, and Active points one request per workout
  // with a heart rate, so neither happens unless its ring is on screen.
  const standHours = useStandHours(selectedDate, drawsRing('stand'));
  const dayHeartRateZones = useWorkoutHeartRateZones(
    drawsRing('points')
      ? (summary?.exerciseEntries ?? []).flatMap((session) =>
          session.type === 'preset' ? session.exercises : [session]
        )
      : []
  );
  const bodyBatteryStressCardVisible = useAppPreferencesStore(
    (s) => s.bodyBatteryStressCardVisible
  );

  // The card's day is fetched only while the card can show.
  const { sessions: mindfulSessions, totalMindfulMinutes } = useMindfulnessDay(
    selectedDate,
    undefined,
    {
      enabled:
        mindfulnessCardVisible &&
        isFeatureOn('mindfulness') &&
        isOnOpenTab('mindfulness'),
    }
  );
  const {
    saveSession: saveMindfulSession,
    deleteSession: deleteMindfulSession,
  } = useMindfulnessMutations(selectedDate);

  useLayoutEffect(() => {
    syncNativeHeaderDatePicker();
  }, [syncNativeHeaderDatePicker]);

  useFocusEffect(
    useCallback(() => {
      syncNativeHeaderDatePicker();
    }, [syncNativeHeaderDatePicker])
  );

  // The running fast is read again each time the Dashboard is shown, as when
  // the goal alert reconciler was mounted here: with the Fasting card hidden
  // nothing else re-reads it, and a fast ended or changed elsewhere moves its
  // alert. Only reads that are on are repeated (none while Fasting is off), and
  // one already running is reused.
  useFocusEffect(
    useCallback(() => {
      void queryClient.refetchQueries(
        { queryKey: fastingCurrentQueryKey, type: 'active' },
        { cancelRefetch: false }
      );
    }, [queryClient])
  );

  // Any of these queries can put the Dashboard in its error state.
  const refetchRequiredQueries = useCallback(
    () => Promise.all([refetch(), refetchPreferences(), refetchMeasurements()]),
    [refetch, refetchPreferences, refetchMeasurements]
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([
      refetchRequiredQueries(),
      refetchTrends(),
      refetchCustomNutrients(),
      refetchNutrientPrefs(),
      caffeineOnOpenTab ? refetchCaffeine() : Promise.resolve(),
      // The intake curve cards and FastingCard own their own queries; nudge them on pull-to-refresh.
      invalidateIntakeKinetics(queryClient),
      // HydrationCard water containers / quick-add drinks can change on web or another device.
      queryClient.invalidateQueries({ queryKey: waterContainersQueryKey }),
      // Sharing can be granted on the website: rediscover family members.
      queryClient.invalidateQueries({ queryKey: familyUsersQueryKey }),
      // A reset warning or a request can arrive while the dashboard is open.
      queryClient.invalidateQueries({ queryKey: accountRequestsQueryKey }),
      // Pinned custom charts read saved reports and their data, which can change on the web.
      queryClient.invalidateQueries({ queryKey: customReportsQueryKey }),
      queryClient.invalidateQueries({ queryKey: customReportDataQueryKeyRoot }),
      // The + sheet's Sync items follow the connected providers, which can be
      // connected or removed on the website.
      queryClient.invalidateQueries({ queryKey: externalProvidersQueryKey }),
      queryClient.invalidateQueries({ queryKey: fastingRootQueryKey }),
      // MedicationsCard owns its own queries.
      queryClient.invalidateQueries({ queryKey: medicationsRootQueryKey }),
      queryClient.invalidateQueries({ queryKey: ['mindfulness'] }),
      // The weight plateau card reads its own 90-day measurements range.
      queryClient.invalidateQueries({ queryKey: ['measurementsRange'] }),
      // The cards made for the tabs own their queries.
      queryClient.invalidateQueries({ queryKey: sleepDayQueryKeyRoot }),
      queryClient.invalidateQueries({ queryKey: fitnessFatigueRootQueryKey }),
      queryClient.invalidateQueries({ queryKey: heartRateRangeQueryKeyRoot }),
      queryClient.invalidateQueries({ queryKey: mealTypesQueryKey }),
      queryClient.invalidateQueries({ queryKey: workoutPlansRootQueryKey }),
      // MoodCard owns its own query.
      queryClient.invalidateQueries({ queryKey: moodEntriesRootQueryKey }),
      // LabResultsCard reads the lab markers and their latest values.
      queryClient.invalidateQueries({ queryKey: labMarkersQueryKey }),
      queryClient.invalidateQueries({ queryKey: labLatestQueryKey }),
      queryClient.invalidateQueries({ queryKey: oralCareQueryKeyRoot }),
      queryClient.invalidateQueries({ queryKey: routinesQueryKeyRoot }),
      // Cycle is one switch for the whole account, which the website or
      // another phone can turn on or off (#3864); CycleCard also owns its
      // cycles and pregnancy queries.
      refreshCycleSettings(queryClient),
      queryClient.invalidateQueries({ queryKey: cyclesQueryKey }),
      queryClient.invalidateQueries({ queryKey: pregnancyCurrentQueryKey }),
      queryClient.invalidateQueries({ queryKey: pregnancyOverviewQueryKey }),
      // ChallengesCard owns its queries.
      challengesCardVisible
        ? queryClient.invalidateQueries({ queryKey: challengesQueryKeyRoot })
        : Promise.resolve(),
      // NextMilestoneCard owns its query.
      milestonesCardVisible
        ? queryClient.invalidateQueries({ queryKey: milestonesQueryKey })
        : Promise.resolve(),
      // TrainingLoadDashboardCard owns its query, and a pull is not a focus.
      trainingLoadCardVisible
        ? queryClient.invalidateQueries({ queryKey: trainingLoadRootQueryKey })
        : Promise.resolve(),
      // DailyScoresDashboardCard owns its query too.
      dailyScoresCardVisible
        ? queryClient.invalidateQueries({ queryKey: dailyScoresRootQueryKey })
        : Promise.resolve(),
      bodyBatteryStressCardVisible
        ? queryClient.invalidateQueries({
            queryKey: bodyBatteryStressRootQueryKey,
          })
        : Promise.resolve(),
    ]);
    setRefreshing(false);
  }, [
    refetchRequiredQueries,
    refetchTrends,
    refetchCustomNutrients,
    refetchNutrientPrefs,
    refetchCaffeine,
    caffeineOnOpenTab,
    trainingLoadCardVisible,
    dailyScoresCardVisible,
    bodyBatteryStressCardVisible,
    challengesCardVisible,
    milestonesCardVisible,
    queryClient,
  ]);

  // The hydration card, shared by the full Dashboard and the one shown with the
  // server away. The history screen reads the server, so it is not offered
  // offline.
  const renderHydrationGauge = (daySummary: DailySummary) => (
    <HydrationGauge
      key="hydration"
      consumed={daySummary.waterConsumed}
      goal={daySummary.waterGoal}
      fromFoodMl={daySummary.waterFromFood}
      unit={waterDisplayUnit}
      containerVolume={servingVolume}
      linkedPressLabel={linkedPressLabel}
      onConfigure={
        isContainersLoaded && !activeWaterContainer
          ? () => navigation.navigate('WaterContainers')
          : undefined
      }
      onPressHistory={
        isOffline
          ? undefined
          : () =>
              navigation.navigate('WaterLog', {
                date: selectedDate,
              })
      }
      onIncrement={isContainersLoaded ? incrementWater : undefined}
      onDecrement={isContainersLoaded ? decrementWater : undefined}
      disableDecrement={daySummary.waterConsumed <= 0}
      containers={waterContainers}
      activeContainerId={activeWaterContainer?.id}
      onSelectContainer={selectWaterContainer}
      quickAddPresets={quickAddOptions}
      onQuickAdd={
        isContainersLoaded ? (id: number) => logWaterPreset(id) : undefined
      }
      onCustomAmount={() => customAmountSheetRef.current?.present()}
    />
  );

  const renderOfflineDashboard = (
    daySummary: DailySummary,
    hasSavedSummary: boolean
  ) => {
    const { eaten, burned, remaining, goal, progress } =
      daySummary.calorieBalance;
    return (
      <ScrollView
        className="flex-1 bg-background"
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: usesNativeTabs && verticalBar ? 12 : 0,
          paddingBottom: 80 + activeWorkoutBarPadding,
        }}
        showsVerticalScrollIndicator={false}
        contentInsetAdjustmentBehavior={usesNativeTabs ? 'automatic' : 'never'}
        automaticallyAdjustsScrollIndicatorInsets={usesNativeTabs}
        onScroll={onTabBarScroll}
        scrollEventThrottle={16}
        refreshControl={
          <RefreshControl
            refreshing={false}
            onRefresh={() => void recheckConnection()}
            tintColor={accentColor || '#3B82F6'}
          />
        }
      >
        <OfflineBanner />
        {hasSavedSummary &&
        calorieRingCardVisible &&
        (daySummary.foodEntries.length > 0 || goal > 0) ? (
          <CalorieRingCard
            caloriesConsumed={eaten}
            caloriesBurned={burned}
            calorieGoal={eaten + remaining}
            remainingCalories={remaining}
            progressPercent={progress / 100}
            note={breastfeedingLabel(daySummary.breastfeeding, energyUnit, t)}
          />
        ) : null}
        {hydrationCardVisible ? renderHydrationGauge(daySummary) : null}
        {medicationsCardVisible && isFeatureOn('medications') ? (
          <MedicationsCard navigation={navigation} />
        ) : null}
        {symptomsCardVisible && isFeatureOn('symptoms') ? (
          <SymptomsCard navigation={navigation} date={selectedDate} />
        ) : null}
        {moodCardVisible ? (
          <MoodCard navigation={navigation} date={selectedDate} />
        ) : null}
      </ScrollView>
    );
  };

  // Render content based on state
  useHideNativeHeaderOnScroll({
    active: usesNativeTabs && !verticalBar,
    enabled: true,
    view: `${selectedDate}|${connectionStatus}|${dashboardTab}`,
  });
  useShowTabBarOnChange(`${selectedDate}|${connectionStatus}|${dashboardTab}`);

  const renderContent = () => {
    // The server is away but the phone holds the day: show what it can.
    // Without a saved summary there are no totals: only the water card shows.
    if (isOffline && summary) return renderOfflineDashboard(summary, true);
    if (isOffline && waitingOnlySummary) {
      return renderOfflineDashboard(waitingOnlySummary, false);
    }
    // No server configured
    if (!isConnectionLoading && !isConnected) {
      return (
        <View className="flex-1">
          {!usesNativeTabs && (
            <View className="px-4 pb-5" style={{ paddingTop: insets.top + 16 }}>
              <Text className="text-2xl font-bold text-text-primary">
                {t('navigation.dashboard', { defaultValue: 'Dashboard' })}
              </Text>
            </View>
          )}
          <ServerStatusView />
        </View>
      );
    }

    if (viewingFamilyUser) {
      return (
        <FamilyDashboardView
          familyUser={viewingFamilyUser}
          scrollRef={scrollViewRef}
          date={selectedDate}
          bottomPadding={80 + activeWorkoutBarPadding}
        />
      );
    }

    // Loading state
    if (
      isLoading ||
      isConnectionLoading ||
      isPreferencesLoading ||
      isMeasurementsLoading
    ) {
      return (
        <StatusView
          loading
          title={t('dashboard.loadingSummary', {
            defaultValue: 'Loading summary...',
          })}
        />
      );
    }

    // Error state
    if (isError || isPreferencesError || isMeasurementsError) {
      return (
        <ScrollView
          className="flex-1 px-4"
          contentContainerStyle={{
            flexGrow: 1,
            paddingBottom: 80 + activeWorkoutBarPadding,
          }}
          contentInsetAdjustmentBehavior={
            usesNativeTabs ? 'automatic' : 'never'
          }
          automaticallyAdjustsScrollIndicatorInsets={usesNativeTabs}
        >
          <View className="grow justify-center">
            <StatusView
              inline
              icon="alert-circle"
              iconTone="danger"
              iconSize={64}
              title={t('dashboard.loadFailed', {
                defaultValue: 'Failed to load summary',
              })}
              subtitle={t('dashboard.checkConnection', {
                defaultValue: 'Please check your connection and try again.',
              })}
              action={{
                label: t('common.retry', { defaultValue: 'Retry' }),
                onPress: () => void refetchRequiredQueries(),
                variant: 'primary',
              }}
            />
          </View>
          <AccountNoticeCard />
          {versionNotice && <VersionWarningBanner warning={versionNotice} />}
          <YearInReviewCard />
        </ScrollView>
      );
    }

    // Data loaded successfully
    if (!summary || !preferences) {
      return null;
    }

    const { eaten, burned, remaining, goal, progress } = summary.calorieBalance;
    const showNetCarbs =
      preferences.show_net_carbs === true ||
      preferences.carb_display_basis === 'excluding_fiber';

    // The figures the Exercise, Nutrients and Calorie cards show, so all agree.
    const ringValues = {
      move: {
        current: roundedEnergy(summary.otherExerciseCalories, energyUnit),
        goal: roundedEnergy(summary.exerciseCaloriesGoal, energyUnit),
      },
      exercise: {
        current: summary.exerciseMinutes,
        goal: summary.exerciseMinutesGoal,
      },
      stand: { current: standHours ?? 0, goal: standGoalHours },
      steps: { current: measurements?.steps ?? 0, goal: summary.stepsGoal },
      points: {
        current: activePointsFromZones(dayHeartRateZones),
        goal: ACTIVE_POINTS_DAILY_GOAL,
      },
    };
    const goalValues = {
      calories: {
        current: roundedEnergy(eaten, energyUnit),
        goal: roundedEnergy(eaten + remaining, energyUnit),
      },
      protein: {
        current: summary.protein.consumed,
        goal: summary.protein.goal,
      },
      carbs: { current: summary.carbs.consumed, goal: summary.carbs.goal },
      fat: { current: summary.fat.consumed, goal: summary.fat.goal },
      water: { current: summary.waterConsumed, goal: summary.waterGoal },
    };
    const trendInput = {
      steps: trends.steps.data,
      weight: weightSeries.data,
      sleep: trends.sleep.data,
      hydration: trends.hydration.data,
      calories: trends.calories.data,
      heartRate: trends.heartRate.data,
      vo2max: trends.vo2max.data,
      mood: trends.mood.data,
      bloodPressure: trends.bloodPressure.data,
      expenditure: trends.expenditure.data,
    };
    const glanceTrendSummaries: Partial<
      Record<HealthTrendKey, HealthTrendTileSummary>
    > = {};
    for (const key of pinnedTrendKeys(glanceCandidates)) {
      glanceTrendSummaries[key] = summarizeHealthTrend(key, trendInput);
    }
    // The strip drops metrics with no data and, when it chooses for itself,
    // those another card on this tab already shows.
    const glanceMetrics = pickGlanceMetrics({
      auto: pinnedAuto,
      candidates: glanceCandidates,
      covered: coveredPinnedKeys({
        activityRings: ringsOnScreen ? activityRingKeys : null,
        exercise: exerciseCardVisible && isOnOpenTab('exercise'),
        calorieRing: calorieRingCardVisible && isOnOpenTab('calorieRing'),
        macros: macrosCardVisible && isOnOpenTab('macros'),
        hydration: hydrationCardVisible && isOnOpenTab('hydration'),
      }),
      hasData: (metric) =>
        metric.kind !== 'trend' ||
        glanceTrendSummaries[metric.key]?.headline != null,
    });

    const trendsData = {
      steps: trends.steps,
      weight: weightSeries,
      sleep: trends.sleep,
      hydration: trends.hydration,
      calories: trends.calories,
      heartRate: trends.heartRate,
      vo2max: trends.vo2max,
      mood: trends.mood,
      bloodPressure: trends.bloodPressure,
      expenditure: trends.expenditure,
      range: DEFAULT_TREND_RANGE,
      ranges: healthTrendRanges,
      weightUnit,
      waterUnit: waterDisplayUnit,
      hydrationGoals: trends.hydration.hydrationGoals,
      weightGoal,
      weightTrendOptions,
      calorieGoals: trends.calories.calorieGoals,
    };
    const showsTiles = healthTrendsLayout === 'tiles';
    // Pinned custom charts have no tile, so under the tiles they keep a pager.
    const pagerTrends = showsTiles ? [] : visibleTrends;
    const rangeTrendKey = showsTiles ? null : activeTrendKey;
    const showsPager = !showsTiles || pinnedCustomReports.length > 0;
    const trendsPager = (
      <>
        {showRangeControl &&
          (rangeTrendKey !== null || pinnedCustomReports.length > 0) && (
            <SegmentedControl
              segments={RANGE_SEGMENTS(t)}
              activeKey={
                rangeTrendKey ? rangeOf(rangeTrendKey) : customReportRange
              }
              onSelect={(range) =>
                rangeTrendKey
                  ? setHealthTrendRange(rangeTrendKey, range)
                  : setCustomReportRange(range)
              }
            />
          )}
        <HealthTrendsPager
          {...trendsData}
          visibleTrends={pagerTrends}
          customReports={pinnedCustomReports}
          customReportRange={customReportRange}
          activePage={chartPage}
          onPageSelected={setChartPage}
          onActiveTrendChange={setActiveTrendKey}
        />
      </>
    );

    const askSparkyCard = (
      <Pressable
        key="askSparky"
        onPress={() =>
          navigation.navigate(
            'Chat',
            newestCoachId ? { coachId: newestCoachId } : undefined
          )
        }
        className="flex-row items-center bg-surface rounded-lg px-4 py-3 mb-3 shadow-sm"
      >
        <Icon name="sparkles" size={18} color={accentColor} />
        <Text className="flex-1 text-text-muted text-base ml-3">
          {dashboardTabsEnabled
            ? ASK_SPARKY_PROMPTS[dashboardTab](t)
            : t('dashboard.askSparky', {
                defaultValue: 'Ask Sparky…',
              })}
        </Text>
        {coachUnreadTotal > 0 && (
          <View
            testID="ask-sparky-unread"
            className="ml-auto h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1"
            accessibilityLabel={t('coaches.thread.unread', {
              defaultValue: '{{count}} unread',
              defaultValue_one: '{{count}} unread',
              count: coachUnreadTotal,
            })}
          >
            <Text className="text-white text-xs font-semibold">
              {coachUnreadTotal > 9 ? '9+' : coachUnreadTotal}
            </Text>
          </View>
        )}
      </Pressable>
    );

    const cards = orderedDashboardCards.map((cardKey) => {
      switch (cardKey) {
        case 'calorieRing':
          return calorieRingCardVisible &&
            (summary.foodEntries.length > 0 ||
              hasSupplementNutrition(summary.supplementTotals) ||
              summary.exerciseEntries.length > 0 ||
              goal > 0) ? (
            <React.Fragment key="calorieRing">
              <CalorieRingCard
                caloriesConsumed={eaten}
                caloriesBurned={burned}
                calorieGoal={eaten + remaining}
                remainingCalories={remaining}
                progressPercent={progress / 100}
                note={breastfeedingLabel(summary.breastfeeding, energyUnit, t)}
              />
              {summary.weeklyCalorieBudget && (
                <WeeklyCalorieBudgetCard
                  budget={summary.weeklyCalorieBudget}
                  eatenToday={eaten}
                />
              )}
            </React.Fragment>
          ) : null;
        case 'askSparky':
          return askSparkyVisible ? askSparkyCard : null;
        case 'macros':
          if (!macrosCardVisible) return null;
          if (
            (summary.foodEntries.length > 0 ||
              hasSupplementNutrition(summary.supplementTotals)) &&
            summaryNutrients.length > 0
          ) {
            const CORE_MACROS = new Set([
              'protein',
              'carbs',
              'fat',
              'dietary_fiber',
            ]);
            const customNutrientNames = new Set(
              customNutrients.map((cn) => cn.name)
            );
            const dashboardNutrients = summaryNutrients.filter(
              (key) => CORE_MACROS.has(key) || customNutrientNames.has(key)
            );
            if (dashboardNutrients.length === 0) return null;
            return (
              <View
                key="macros"
                className="bg-surface rounded-xl p-3 mb-3 shadow-sm"
              >
                <Pressable
                  onPress={() =>
                    navigation.navigate('DailyNutritionDetails', {
                      date: summary.date,
                    })
                  }
                  className="flex-row justify-between items-center mb-2 px-1"
                >
                  <View className="flex-row items-center gap-2">
                    <Icon name="food" size={18} color={accentColor} />
                    <Text className="text-base font-bold text-text-primary">
                      {t('dashboard.nutrients', {
                        defaultValue: 'Nutrients',
                      })}
                    </Text>
                  </View>
                  <View className="flex-row items-center">
                    <Text className="text-xs font-semibold text-accent-primary mr-1">
                      {t('common.details', { defaultValue: 'Details' })}
                    </Text>
                    <Icon
                      name="chevron-forward"
                      size={14}
                      color={accentColor}
                    />
                  </View>
                </Pressable>
                <View className="flex-row flex-wrap justify-between">
                  {dashboardNutrients.map((nutrientKey) => {
                    // Resolve display label and unit.
                    const meta = NUTRIENT_META[nutrientKey];
                    const customDef = !meta
                      ? customNutrients.find((cn) => cn.name === nutrientKey)
                      : undefined;
                    const label = meta
                      ? getNutrientLabel(t, nutrientKey)
                      : (customDef?.name ?? nutrientKey);
                    const unit = meta?.unit ?? customDef?.unit ?? 'g';

                    // Use theme-aware CSS variable colors for the 4 core macros;
                    // custom nutrients fall back to the app accent color.
                    let color: string;
                    if (nutrientKey === 'protein') color = proteinColor;
                    else if (nutrientKey === 'carbs') color = carbsColor;
                    else if (nutrientKey === 'fat') color = fatColor;
                    else if (nutrientKey === 'dietary_fiber')
                      color = fiberColor;
                    else color = accentColor;

                    // Resolve consumed value.
                    let consumed: number;
                    if (nutrientKey === 'carbs' && showNetCarbs) {
                      consumed = getNetCarbsValue(
                        summary.carbs.consumed,
                        summary.fiber.consumed
                      );
                    } else if (nutrientKey === 'protein') {
                      consumed = summary.protein.consumed;
                    } else if (nutrientKey === 'carbs') {
                      consumed = summary.carbs.consumed;
                    } else if (nutrientKey === 'fat') {
                      consumed = summary.fat.consumed;
                    } else if (nutrientKey === 'dietary_fiber') {
                      consumed = summary.fiber.consumed;
                    } else {
                      consumed = summary.customNutrientTotals[nutrientKey] ?? 0;
                    }

                    // Resolve goal. Core macros use their tracked goals; custom
                    // nutrients use their per-nutrient goal when one is set. When a
                    // custom nutrient has no goal, `goal` stays undefined and
                    // MacroCard hides the "/0".
                    let goal: number | undefined;
                    if (nutrientKey === 'protein')
                      goal = summary.protein.goal || undefined;
                    else if (nutrientKey === 'carbs')
                      goal =
                        summary.carbs.goal > 0
                          ? showNetCarbs
                            ? toDisplayCarbs(
                                summary.carbs.goal,
                                summary.fiber.goal ?? 0,
                                'excluding_fiber'
                              )
                            : summary.carbs.goal
                          : undefined;
                    else if (nutrientKey === 'fat')
                      goal = summary.fat.goal || undefined;
                    else if (nutrientKey === 'dietary_fiber')
                      goal = summary.fiber.goal || undefined;
                    else
                      goal =
                        summary.customNutrientGoals[nutrientKey] || undefined;

                    const displayLabel =
                      nutrientKey === 'carbs' && showNetCarbs
                        ? t('nutrients.netCarbs', {
                            context: 'short',
                            defaultValue: 'Net Carbs',
                          })
                        : label;

                    return (
                      <MacroCard
                        key={nutrientKey}
                        label={displayLabel}
                        consumed={consumed}
                        goal={goal}
                        color={color}
                        overfillColor={progressTrackOverfillColor}
                        unit={unit}
                        note={
                          nutrientKey === 'protein' ||
                          nutrientKey === 'carbs' ||
                          nutrientKey === 'fat'
                            ? fromExerciseNote(
                                summary.exerciseMacroAdded?.[nutrientKey],
                                t
                              )
                            : undefined
                        }
                      />
                    );
                  })}
                </View>
              </View>
            );
          }
          if (summary.foodEntries.length === 0) {
            return (
              <Pressable
                key="macros-empty"
                className="bg-surface rounded-xl p-4 mb-3 shadow-sm"
                onPress={() =>
                  navigation.navigate('FoodSearch', {
                    date: selectedDate,
                  })
                }
              >
                <View className="flex-row items-center gap-2 mb-4">
                  <Icon name="food" size={18} color={accentColor} />
                  <Text className="text-base font-bold text-text-primary">
                    {t('dashboard.food', { defaultValue: 'Food' })}
                  </Text>
                </View>
                <Text className="text-text-muted text-sm text-center mb-4">
                  {t('dashboard.tapToAddFood', {
                    defaultValue: 'Tap to add food',
                  })}
                </Text>
              </Pressable>
            );
          }
          return null;
        case 'exercise':
          return exerciseCardVisible &&
            (summary.foodEntries.length > 0 ||
              summary.exerciseEntries.length > 0) &&
            (summary.exerciseMinutesGoal > 0 ||
              summary.exerciseCaloriesGoal > 0 ||
              summary.exerciseMinutes > 0 ||
              summary.otherExerciseCalories > 0) ? (
            <ExerciseProgressCard
              key="exercise"
              exerciseMinutes={summary.exerciseMinutes}
              exerciseMinutesGoal={summary.exerciseMinutesGoal}
              exerciseCalories={summary.otherExerciseCalories}
              exerciseCaloriesGoal={summary.exerciseCaloriesGoal}
              onPressDetails={() => navigation.navigate('ExerciseStatistics')}
            />
          ) : null;
        case 'hydration':
          return hydrationCardVisible ? renderHydrationGauge(summary) : null;
        case 'caffeine':
          // The card renders nothing while loading or with no doses;
          // skip it here too so the grid has no empty cell.
          return caffeineCardVisible &&
            !isCaffeineLoading &&
            (caffeineKinetics?.doses.length ?? 0) > 0 ? (
            <CaffeineCard
              key="caffeine"
              kinetics={caffeineKinetics}
              nowMs={caffeineNowMs}
              isLoading={isCaffeineLoading}
            />
          ) : null;
        case 'bloodAlcohol':
          // Same empty states as BloodAlcoholCard, so the grid has no
          // empty cell.
          return bloodAlcoholCardVisible &&
            !isBloodAlcoholLoading &&
            bloodAlcoholEstimate &&
            !(
              bloodAlcoholEstimate.status === 'ok' &&
              bloodAlcoholEstimate.doses.length === 0
            ) ? (
            <BloodAlcoholCard
              key="bloodAlcohol"
              date={selectedDate}
              estimate={bloodAlcoholEstimate}
              nowMs={bloodAlcoholNowMs}
              isLoading={isBloodAlcoholLoading}
            />
          ) : null;
        // Fasting is "now"-based, so the card is deliberately
        // date-independent: it always reflects the current/active fast
        // regardless of the date navigator. Do not wire it to
        // `selectedDate`. Visibility is a local app setting toggled from
        // Dashboard Settings; the goal alerts are reconciled by the
        // headless `FastingGoalReconciler` in `App.tsx`, so hiding the
        // card does not stop them.
        case 'fasting':
          return fastingCardVisible ? (
            <FastingCard key="fasting" navigation={navigation} />
          ) : null;
        case 'cycle':
          return cycleCardVisible ? (
            <CycleCard key="cycle" navigation={navigation} />
          ) : null;
        case 'medications':
          return medicationsCardVisible ? (
            <MedicationsCard key="medications" navigation={navigation} />
          ) : null;
        case 'symptoms':
          return symptomsCardVisible ? (
            <SymptomsCard
              key="symptoms"
              navigation={navigation}
              date={selectedDate}
            />
          ) : null;
        case 'mood':
          return moodCardVisible ? (
            <MoodCard key="mood" navigation={navigation} date={selectedDate} />
          ) : null;
        case 'progressPhotos':
          return progressPhotosCardVisible ? (
            <ProgressPhotosCard
              key="progressPhotos"
              navigation={navigation}
              date={selectedDate}
            />
          ) : null;
        case 'healthTrends':
          return healthTrendsCardVisible ? (
            <View key="healthTrends" className="mb-3">
              <Text className="text-text-primary text-xl font-bold mb-2">
                {t('dashboard.healthTrends', {
                  defaultValue: 'Health Trends',
                })}
              </Text>
              {/* Beside the heading, not around it: the heading stays a direct
                      child of the card's wrapper, which carries the card margin. */}
              {showReportsLink && (
                <Pressable
                  testID="dashboard-reports-link"
                  accessibilityRole="button"
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  onPress={() => navigation.navigate('Reports')}
                  className="flex-row items-center"
                  style={{ position: 'absolute', right: 0, top: 6 }}
                >
                  <Text className="text-accent-primary font-medium">
                    {t('dashboard.reportsLink', {
                      defaultValue: 'Reports',
                    })}
                  </Text>
                  <Icon
                    name="chevron-forward"
                    size={14}
                    color={accentColor}
                    style={{ marginLeft: 2 }}
                  />
                </Pressable>
              )}
              {showsTiles && (
                <HealthTrendTiles {...trendsData} tileTrends={tileTrends} />
              )}
              {showsPager && trendsPager}
              <WeightPlateauCard enabled={isConnected} />
            </View>
          ) : null;
        case 'trainingLoad':
          return trainingLoadCardVisible ? (
            <TrainingLoadDashboardCard
              key="trainingLoad"
              navigation={navigation}
            />
          ) : null;
        case 'weightProgress':
          // Always about today, whatever day the Dashboard shows.
          return weightProgressCardVisible ? (
            <WeightProgressCard
              key="weightProgress"
              targetWeightKg={
                profile?.target_weight ? Number(profile.target_weight) : null
              }
              weightMode={preferences?.default_weight_unit ?? 'kg'}
            />
          ) : null;
        case 'dailyScores':
          return dailyScoresCardVisible ? (
            <DailyScoresDashboardCard
              key="dailyScores"
              navigation={navigation}
            />
          ) : null;
        case 'bodyBatteryStress':
          return bodyBatteryStressCardVisible ? (
            <BodyBatteryStressCard key="bodyBatteryStress" />
          ) : null;
        case 'labResults':
          return labResultsCardVisible ? (
            <LabResultsCard key="labResults" navigation={navigation} />
          ) : null;
        case 'oralCare':
          return oralCareCardVisible ? (
            <OralCareCard
              key="oralCare"
              navigation={navigation}
              selectedDate={selectedDate}
            />
          ) : null;
        case 'routines':
          return routinesCardShown && hasDashboardRoutines ? (
            <RoutinesCard
              key="routines"
              variant="card"
              selectedDate={selectedDate}
            />
          ) : null;
        case 'challenges':
          return challengesCardVisible ? (
            <ChallengesCard key="challenges" navigation={navigation} />
          ) : null;
        case 'milestones':
          return milestonesCardVisible ? (
            <NextMilestoneCard
              key="milestones"
              onPress={() => navigation.navigate('Milestones')}
            />
          ) : null;
        case 'mindfulness':
          return mindfulnessCardVisible ? (
            <MindfulnessCard
              key="mindfulness"
              sessions={mindfulSessions}
              totalMindfulMinutes={totalMindfulMinutes}
              selectedDate={selectedDate}
              onSaveSession={saveMindfulSession}
              onDeleteSession={deleteMindfulSession}
              onPressDetails={() =>
                navigation.navigate('MindfulnessDetail', { selectedDate })
              }
            />
          ) : null;
        case 'pinnedMetrics':
          return glanceMetrics.length > 0 ? (
            <GlanceStrip
              key="pinnedMetrics"
              metrics={glanceMetrics}
              ringValues={ringValues}
              goalValues={goalValues}
              trendSummaries={glanceTrendSummaries}
              rangeFor={rangeOf}
              weightUnit={weightUnit}
              waterUnit={waterDisplayUnit}
              onPressSettings={() =>
                navigation.navigate('PinnedMetricsSettings')
              }
            />
          ) : null;
        case 'activityRings':
          return activityRingsCardVisible ? (
            <ActivityRingsCard
              key="activityRings"
              compact={activityRingsCompact}
              rings={buildActivityRings(activityRingKeys, ringValues)}
              onPressSettings={() =>
                navigation.navigate('ActivityRingsSettings')
              }
            />
          ) : null;
        case 'meals':
          return mealsCardVisible ? (
            <MealsDashboardCard
              key="meals"
              foodEntries={summary.foodEntries}
              goals={summary.goals}
              calorieGoal={summary.calorieGoal}
              onAddFood={(mealTypeId) =>
                navigation.navigate('FoodSearch', {
                  date: selectedDate,
                  mealTypeId,
                })
              }
              onOpenMeal={(group, label) =>
                navigation.navigate('MealTypeDetail', {
                  date: selectedDate,
                  mealTypeId: group.mealTypeId ?? undefined,
                  mealType: group.name,
                  mealLabel: label,
                })
              }
            />
          ) : null;
        case 'workouts':
          return workoutsCardVisible ? (
            <WorkoutsDashboardCard
              key="workouts"
              date={selectedDate}
              isToday={isToday}
              sessions={summary.exerciseEntries}
              weightUnit={weightUnit}
              distanceUnit={distanceUnit}
              onOpenSession={(session, recording) =>
                openExerciseSession(
                  navigation,
                  session,
                  distanceUnit,
                  recording
                )
              }
              onStartPlanned={(plan, assignment) => {
                void startPlanAssignment(plan, assignment);
              }}
              onLog={() =>
                navigation.navigate('ActivityAdd', { date: selectedDate })
              }
              onRecord={() => navigation.navigate('RecordActivity')}
            />
          ) : null;
        case 'steps':
          return stepsCardVisible ? (
            <StepsDashboardCard
              key="steps"
              date={selectedDate}
              steps={measurements?.steps ?? 0}
              goal={summary.stepsGoal}
              onOpenTrends={() => navigation.navigate('Reports')}
            />
          ) : null;
        case 'heartRate':
          return heartRateCardVisible ? (
            <HeartRateDashboardCard
              key="heartRate"
              date={selectedDate}
              sessions={summary.exerciseEntries}
              onOpenReport={() => navigation.navigate('HeartRateReport')}
            />
          ) : null;
        case 'sleep':
          return sleepCardVisible ? (
            <SleepDashboardCard
              key="sleep"
              date={selectedDate}
              onOpenSleep={(entryId, day) =>
                navigation.navigate('SleepDetail', { entryId, day })
              }
            />
          ) : null;
        case 'readiness':
          return readinessCardVisible ? (
            <ReadinessDashboardCard
              key="readiness"
              isToday={isToday}
              onOpenDetails={() => navigation.navigate('ExerciseStatistics')}
            />
          ) : null;
        default:
          return null;
      }
    });
    const cardsGrid = renderDashboardCardColumns(cards, twoColumnCards);

    const renderTabbedCards = () => {
      const isTabEmpty =
        cards.every((card) => card === null) || tabCardsHeight === 0;
      return (
        <>
          <View className="mb-3">
            <SegmentedControl
              testID="dashboard-tabs"
              tone="accent"
              segments={DASHBOARD_TABS.map((tab) => ({
                key: tab,
                label: DASHBOARD_TAB_LABELS[tab](t),
              }))}
              activeKey={dashboardTab}
              onSelect={setDashboardTab}
            />
          </View>
          {askSparkyVisible ? askSparkyCard : null}
          {dashboardTab === 'summary' && (
            <SummaryStatusLine date={selectedDate} isToday={isToday} />
          )}
          <View
            testID="dashboard-tab-cards"
            onLayout={(event) =>
              setTabCardsHeight(event.nativeEvent.layout.height)
            }
          >
            {cardsGrid}
          </View>
          {isTabEmpty && (
            <Pressable
              testID="dashboard-tab-empty"
              accessibilityRole="button"
              onPress={() => navigation.navigate('DashboardSettings')}
              className="bg-surface rounded-xl p-4 mb-3 shadow-sm"
            >
              <Text className="text-text-secondary text-sm text-center">
                {t('dashboard.tabEmpty', {
                  defaultValue:
                    'Nothing to show here yet. Tap to choose the cards for this tab.',
                })}
              </Text>
            </Pressable>
          )}
        </>
      );
    };

    return (
      <ScrollView
        ref={scrollViewRef}
        className="flex-1 bg-background"
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: 16,
          // Room under the large title when a side bar is present.
          paddingTop: usesNativeTabs && verticalBar ? 12 : 0,
          paddingBottom: 80 + activeWorkoutBarPadding,
        }}
        showsVerticalScrollIndicator={false}
        onScroll={onTabBarScroll}
        scrollEventThrottle={16}
        contentInsetAdjustmentBehavior={usesNativeTabs ? 'automatic' : 'never'}
        automaticallyAdjustsScrollIndicatorInsets={usesNativeTabs}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={accentColor || '#3B82F6'}
          />
        }
      >
        <AccountNoticeCard />
        {versionNotice && <VersionWarningBanner warning={versionNotice} />}
        <YearInReviewCard />
        {dashboardTabsEnabled ? renderTabbedCards() : cardsGrid}
      </ScrollView>
    );
  };

  const renderedContent = renderContent();

  if (usesNativeTabs) {
    return (
      <>
        {/* Outside `renderContent` on purpose: the no-server, loading, and
            error branches return early, and a reconciler that is not mounted
            cannot cancel a chain when reminders are switched off. It owns its
            own queries, so it needs nothing from the rendered state. */}
        <HydrationReminderReconciler />
        <MealReminderReconciler />
        <MacroAlertReconciler />
        {renderedContent}
        <ActionSheet
          ref={familySheetRef}
          title={t('dashboard.chooseProfile', {
            defaultValue: 'Choose dashboard',
          })}
          items={familySheetItems}
        />
        <CalendarSheet
          ref={calendarRef}
          selectedDate={selectedDate}
          onSelectDate={handleCalendarSelect}
          markedDates={photoDates}
        />
        <CustomWaterAmountSheet
          ref={customAmountSheetRef}
          unit={waterDisplayUnit}
          onSubmit={(waterMl) => logCustomWaterAmount(waterMl)}
        />
      </>
    );
  }

  return (
    <View className="flex-1 bg-background">
      <HydrationReminderReconciler />
      {!isConnectionLoading && (isConnected || isOffline) ? (
        <HideableHeader>
          <DateNavigator
            skipTopInset
            title={t('navigation.dashboard', { defaultValue: 'Dashboard' })}
            selectedDate={selectedDate}
            onPreviousDay={goToPreviousDay}
            onNextDay={goToNextDay}
            onToday={goToToday}
            onDatePress={openCalendar}
            action={
              hasFamilyUsers
                ? {
                    icon: 'people',
                    accessibilityLabel: familyToggleLabel,
                    onPress: toggleFamilyDashboard,
                  }
                : undefined
            }
          />
        </HideableHeader>
      ) : null}
      {renderedContent}
      <ActionSheet
        ref={familySheetRef}
        title={t('dashboard.chooseProfile', {
          defaultValue: 'Choose dashboard',
        })}
        items={familySheetItems}
      />
      <CalendarSheet
        ref={calendarRef}
        selectedDate={selectedDate}
        onSelectDate={handleCalendarSelect}
        markedDates={photoDates}
      />
      <CustomWaterAmountSheet
        ref={customAmountSheetRef}
        unit={waterDisplayUnit}
        onSubmit={(waterMl) => logCustomWaterAmount(waterMl)}
      />
    </View>
  );
};

export default DashboardScreen;
