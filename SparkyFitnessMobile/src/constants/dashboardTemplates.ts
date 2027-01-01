import type { TFunction } from 'i18next';
import { isShownByFeature, type FeatureKey } from '@workspace/shared';
import {
  canAddDashboardCard,
  firstFree,
  newDashboardCard,
  type DashboardPage,
  type DashboardPageIcon,
} from '../utils/dashboardLayout';
import type { DashboardCardMetadata } from '../components/dashboard/cards/defineDashboardCard';
import {
  dashboardCardDefinition,
  type DashboardCardKey,
  type DashboardSize,
} from './dashboardCards';

type TemplateCard = {
  key: DashboardCardKey;
  size?: DashboardSize;
  settings?: unknown;
};

export type DashboardTemplate = {
  id: string;
  title: (t: TFunction) => string;
  description: (t: TFunction) => string;
  icon: DashboardPageIcon;
  category: DashboardCardMetadata['category'];
  /** The feature the page is about: without it the template is not offered. */
  feature?: FeatureKey;
  /** In reading order: each card takes the first free place on the page. */
  cards: readonly TemplateCard[];
};

const half = (rowSpan: number): DashboardSize => ({ columnSpan: 2, rowSpan });
const full = (rowSpan: number): DashboardSize => ({ columnSpan: 4, rowSpan });
const symbol = (
  name: Extract<DashboardPageIcon, { type: 'symbol' }>['name']
): DashboardPageIcon => ({ type: 'symbol', name });

/** Ready-made pages offered under Add page. A page made from one is a plain copy. */
export const DASHBOARD_TEMPLATES: readonly DashboardTemplate[] = [
  {
    id: 'glance',
    category: 'general',
    title: (t) =>
      t('dashboardTemplates.glance', { defaultValue: 'Today at a glance' }),
    description: (t) =>
      t('dashboardTemplates.glanceSubtitle', {
        defaultValue: 'Food, water, movement and sleep in small cards',
      }),
    icon: symbol('star'),
    cards: [
      { key: 'quickActions', size: full(1) },

      {
        key: 'goalProgress',
        size: half(1),
        settings: { showTitle: true, metric: 'calories' },
      },
      { key: 'bedtime', size: half(1) },
      { key: 'activityHeart', size: half(2) },
      { key: 'sleepSnapshot', size: half(2) },
      { key: 'nextWorkout', size: full(2) },
      { key: 'hydration' },
    ],
  },
  {
    id: 'strength',
    category: 'activity',
    title: (t) =>
      t('dashboardTemplates.strength', { defaultValue: 'Strength training' }),
    description: (t) =>
      t('dashboardTemplates.strengthSubtitle', {
        defaultValue: 'Your next workout, weekly sessions and muscles worked',
      }),
    icon: symbol('fitness'),
    cards: [
      { key: 'nextWorkout', size: full(2) },
      {
        key: 'weeklyTraining',
        size: half(2),
        settings: {
          showTitle: true,
          weeks: '4',
          chartBy: 'sessions',
          sport: 'strength',
        },
      },
      { key: 'trainingReadiness', size: half(2) },
      { key: 'muscleMap', size: full(3) },
      {
        key: 'goalProgress',
        size: full(1),
        settings: { showTitle: true, metric: 'protein' },
      },
      { key: 'trainingLoad' },
      {
        key: 'personalRecords',
        size: full(2),
        settings: { showTitle: true, sport: 'strength' },
      },
    ],
  },
  {
    id: 'running',
    category: 'activity',
    title: (t) => t('dashboardTemplates.running', { defaultValue: 'Running' }),
    description: (t) =>
      t('dashboardTemplates.runningSubtitle', {
        defaultValue: 'Race countdown, weekly distance and planned runs',
      }),
    icon: { type: 'emoji', value: '🏃' },
    cards: [
      { key: 'seasonPlan', size: full(1) },

      { key: 'raceCountdown', size: half(1) },
      { key: 'runningGoal', size: half(1) },
      {
        key: 'weeklyTraining',
        size: half(2),
        settings: {
          showTitle: true,
          weeks: '8',
          chartBy: 'minutes',
          sport: 'running',
        },
      },
      { key: 'trainingReadiness', size: half(2) },
      { key: 'trainingCalendar', size: full(4) },
      { key: 'trainingLoad' },
      { key: 'fitnessFatigue', size: half(2) },
      { key: 'shoeMileage', size: half(2) },
    ],
  },
  {
    id: 'nutrition',
    category: 'nutrition',
    title: (t) =>
      t('dashboardTemplates.nutrition', { defaultValue: 'Nutrition' }),
    description: (t) =>
      t('dashboardTemplates.nutritionSubtitle', {
        defaultValue: 'Calories, nutrients, planned meals and shopping',
      }),
    icon: symbol('nutrition'),
    cards: [
      { key: 'calorieRing' },
      { key: 'macros' },
      { key: 'plannedMeals', size: full(2) },
      { key: 'shoppingList', size: full(2) },
      { key: 'hydration' },
      { key: 'caffeine' },
    ],
  },
  {
    id: 'body',
    category: 'wellness',
    title: (t) =>
      t('dashboardTemplates.body', { defaultValue: 'Weight and body' }),
    description: (t) =>
      t('dashboardTemplates.bodySubtitle', {
        defaultValue: 'Body composition, trends and progress photos',
      }),
    icon: symbol('person'),
    cards: [
      { key: 'bodyComposition', size: full(3) },
      { key: 'calorieRing' },
      { key: 'healthTrends' },
      { key: 'progressPhotos' },
    ],
  },
  {
    id: 'sleep',
    category: 'wellness',
    title: (t) =>
      t('dashboardTemplates.sleep', { defaultValue: 'Sleep and recovery' }),
    description: (t) =>
      t('dashboardTemplates.sleepSubtitle', {
        defaultValue: 'Last night, tonight’s bedtime and how recovered you are',
      }),
    icon: symbol('moon'),
    cards: [
      { key: 'dailyScores' },
      { key: 'sleepSnapshot', size: full(3) },
      { key: 'bedtime', size: half(2) },
      { key: 'trainingReadiness', size: half(2) },
      { key: 'bodyBatteryStress' },
      { key: 'caffeine' },
      { key: 'whatAffectsMe', size: full(2) },
    ],
  },
  {
    id: 'health',
    category: 'wellness',
    title: (t) => t('dashboardTemplates.health', { defaultValue: 'Health' }),
    description: (t) =>
      t('dashboardTemplates.healthSubtitle', {
        defaultValue: 'Blood pressure, medications, symptoms and lab results',
      }),
    icon: symbol('heart'),
    cards: [
      { key: 'bloodPressure', size: full(2) },
      { key: 'medications' },
      { key: 'symptoms' },
      { key: 'mood' },
      { key: 'labResults' },
      { key: 'healthTrends' },
      { key: 'whatAffectsMe', size: full(2) },
    ],
  },
  {
    id: 'habits',
    category: 'wellness',
    title: (t) =>
      t('dashboardTemplates.habits', { defaultValue: 'Habits and mind' }),
    description: (t) =>
      t('dashboardTemplates.habitsSubtitle', {
        defaultValue: 'Routines, mood, mindfulness and brushing',
      }),
    icon: symbol('journal'),
    cards: [
      { key: 'routines' },
      { key: 'mood' },
      { key: 'mindfulness' },
      { key: 'oralCare' },
      { key: 'fasting' },
      { key: 'achievements' },
    ],
  },
  {
    id: 'hybrid',
    category: 'activity',
    title: (t) =>
      t('dashboardTemplates.hybrid', { defaultValue: 'Hybrid training' }),
    description: (t) =>
      t('dashboardTemplates.hybridSubtitle', {
        defaultValue: 'Running and lifting side by side',
      }),
    icon: { type: 'emoji', value: '⚡' },
    cards: [
      { key: 'seasonPlan', size: full(1) },

      { key: 'raceCountdown', size: half(1) },
      { key: 'runningGoal', size: half(1) },
      { key: 'nextWorkout', size: full(2) },
      { key: 'weeklyTraining', size: half(2) },
      { key: 'trainingReadiness', size: half(2) },
      { key: 'muscleMap', size: full(3) },
      { key: 'trainingCalendar', size: full(4) },
      { key: 'fitnessFatigue', size: half(2) },
      {
        key: 'personalRecords',
        size: half(2),
        settings: { showTitle: true, sport: 'all' },
      },
    ],
  },
  {
    id: 'muscleGain',
    category: 'activity',
    title: (t) =>
      t('dashboardTemplates.muscleGain', { defaultValue: 'Building muscle' }),
    description: (t) =>
      t('dashboardTemplates.muscleGainSubtitle', {
        defaultValue: 'Protein, muscle mass and sets per muscle',
      }),
    icon: { type: 'emoji', value: '💪' },
    cards: [
      {
        key: 'goalProgress',
        size: half(1),
        settings: { showTitle: true, metric: 'protein' },
      },
      { key: 'bedtime', size: half(1) },
      { key: 'muscleMap', size: full(3) },
      {
        key: 'bodyComposition',
        size: half(2),
        settings: {
          showTitle: true,
          pinned: 'muscleMass',
          days: '90',
          otherMetrics: true,
          plotWeight: false,
          plotBodyFat: false,
          plotMuscleMass: false,
          plotBodyWater: false,
        },
      },
      { key: 'weeklyTraining', size: half(2) },
      { key: 'macros' },
      {
        key: 'personalRecords',
        size: full(2),
        settings: { showTitle: true, sport: 'strength' },
      },
    ],
  },
  {
    id: 'wearable',
    category: 'activity',
    title: (t) =>
      t('dashboardTemplates.wearable', { defaultValue: 'Watch data' }),
    description: (t) =>
      t('dashboardTemplates.wearableSubtitle', {
        defaultValue: 'Scores, heart rate, sleep and movement from your watch',
      }),
    icon: symbol('pulse'),
    cards: [
      { key: 'dailyScores' },
      { key: 'activityHeart', size: half(2) },
      { key: 'sleepSnapshot', size: half(2) },
      {
        key: 'liveWorkoutHeartRate',
        size: full(1),
        settings: {
          showTitle: true,
          zone: true,
          context: true,
          idle: 'latestSynced',
        },
      },
      { key: 'bodyBatteryStress' },
      { key: 'healthTrends' },
    ],
  },
  {
    id: 'weightLoss',
    category: 'nutrition',
    title: (t) =>
      t('dashboardTemplates.weightLoss', { defaultValue: 'Losing weight' }),
    description: (t) =>
      t('dashboardTemplates.weightLossSubtitle', {
        defaultValue: 'Calories left, weight trend and movement',
      }),
    icon: { type: 'emoji', value: '🎯' },
    cards: [
      { key: 'calorieRing' },
      {
        key: 'goalProgress',
        size: full(1),
        settings: { showTitle: true, metric: 'protein' },
      },
      {
        key: 'bodyComposition',
        size: half(2),
        settings: {
          showTitle: true,
          pinned: 'weight',
          days: '90',
          otherMetrics: true,
          plotWeight: false,
          plotBodyFat: false,
          plotMuscleMass: false,
          plotBodyWater: false,
        },
      },
      { key: 'activityHeart', size: half(2) },
      { key: 'healthTrends' },
      { key: 'progressPhotos' },
    ],
  },
  {
    id: 'mealPrep',
    category: 'nutrition',
    title: (t) =>
      t('dashboardTemplates.mealPrep', { defaultValue: 'Meal prep' }),
    description: (t) =>
      t('dashboardTemplates.mealPrepSubtitle', {
        defaultValue:
          'The day’s plan and the shopping list, with room for both',
      }),
    icon: { type: 'emoji', value: '🛒' },
    cards: [
      { key: 'plannedMeals', size: full(3) },
      { key: 'shoppingList', size: full(3) },
      { key: 'macros' },
    ],
  },
  {
    id: 'fastingPage',
    category: 'nutrition',
    feature: 'fasting',
    title: (t) =>
      t('dashboardTemplates.fastingPage', { defaultValue: 'Fasting' }),
    description: (t) =>
      t('dashboardTemplates.fastingPageSubtitle', {
        defaultValue: 'Your fast, water, caffeine and calories',
      }),
    icon: { type: 'emoji', value: '⏳' },
    cards: [
      { key: 'fasting' },
      { key: 'hydration' },
      { key: 'caffeine' },
      { key: 'calorieRing' },
    ],
  },
  {
    id: 'treatment',
    category: 'wellness',
    feature: 'medications',
    title: (t) =>
      t('dashboardTemplates.treatment', {
        defaultValue: 'Medications and symptoms',
      }),
    description: (t) =>
      t('dashboardTemplates.treatmentSubtitle', {
        defaultValue: 'What you take and how you feel',
      }),
    icon: { type: 'emoji', value: '💊' },
    cards: [
      { key: 'medications' },
      { key: 'symptoms' },
      { key: 'mood' },
      { key: 'bowel' },
      { key: 'hydration' },
    ],
  },
  {
    id: 'motivation',
    category: 'general',
    title: (t) =>
      t('dashboardTemplates.motivation', { defaultValue: 'Motivation' }),
    description: (t) =>
      t('dashboardTemplates.motivationSubtitle', {
        defaultValue: 'Streaks, badges and challenges',
      }),
    icon: { type: 'emoji', value: '🏆' },
    cards: [
      { key: 'achievements' },
      { key: 'challenges' },
      { key: 'activityHeart', size: full(2) },
      { key: 'shareLoggingStreak' },
      { key: 'askSparky' },
      {
        key: 'personalRecords',
        size: full(2),
        settings: { showTitle: true, sport: 'all' },
      },
    ],
  },
];

/** The template's cards this person can use: their features, single-page cards free. */
export function dashboardTemplateCards(
  template: DashboardTemplate,
  isEnabled: (feature: FeatureKey) => boolean,
  otherPages: readonly DashboardPage[]
): DashboardPage['cards'] {
  if (!isShownByFeature(template.feature, isEnabled)) return [];
  const empty = { id: '', name: '', icon: template.icon, cards: [] };
  return template.cards
    .filter(
      ({ key }) =>
        isShownByFeature(dashboardCardDefinition(key).feature, isEnabled) &&
        canAddDashboardCard(key, empty, otherPages)
    )
    .reduce<DashboardPage['cards']>((cards, { key, size, settings }) => {
      const card = firstFree(
        {
          ...newDashboardCard(key, 0, size),
          ...(settings !== undefined ? { settings } : {}),
        },
        cards
      );
      return card ? [...cards, card] : cards;
    }, []);
}
