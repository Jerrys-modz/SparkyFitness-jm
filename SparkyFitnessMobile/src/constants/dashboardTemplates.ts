import type { TFunction } from 'i18next';
import { isShownByFeature, type FeatureKey } from '@workspace/shared';
import {
  canAddDashboardCard,
  firstFree,
  newDashboardCard,
  type DashboardPage,
  type DashboardPageIcon,
} from '../utils/dashboardLayout';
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
    title: (t) =>
      t('dashboardTemplates.glance', { defaultValue: 'Today at a glance' }),
    description: (t) =>
      t('dashboardTemplates.glanceSubtitle', {
        defaultValue: 'Food, water, movement and sleep in small cards',
      }),
    icon: symbol('star'),
    cards: [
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
    ],
  },
  {
    id: 'running',
    title: (t) => t('dashboardTemplates.running', { defaultValue: 'Running' }),
    description: (t) =>
      t('dashboardTemplates.runningSubtitle', {
        defaultValue: 'Race countdown, weekly distance and planned runs',
      }),
    icon: { type: 'emoji', value: '🏃' },
    cards: [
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
    ],
  },
  {
    id: 'nutrition',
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
    ],
  },
  {
    id: 'health',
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
    ],
  },
  {
    id: 'habits',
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
];

/** The template's cards this person can use: their features, single-page cards free. */
export function dashboardTemplateCards(
  template: DashboardTemplate,
  isEnabled: (feature: FeatureKey) => boolean,
  otherPages: readonly DashboardPage[]
): DashboardPage['cards'] {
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
