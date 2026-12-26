import type { TFunction } from 'i18next';
import type { DashboardCardKey } from './dashboardCards';

export const DASHBOARD_TABS = [
  'summary',
  'nutrition',
  'activity',
  'wellness',
] as const;

export type DashboardTab = (typeof DASHBOARD_TABS)[number];

/** A tab with its own cards; Summary repeats cards from these, plus At a Glance. */
export type DashboardHomeTab = Exclude<DashboardTab, 'summary'>;

export const DEFAULT_DASHBOARD_TAB: DashboardTab = 'summary';

/**
 * The tab each card lives on. Ask Sparky has none: it sits at the top of every
 * tab. At a Glance lives on Summary itself, so being on Summary is its only switch.
 * The record is total, so a new card has to be given a tab.
 */
const HOME_TAB: Record<DashboardCardKey, DashboardTab | null> = {
  askSparky: null,
  calorieRing: 'nutrition',
  macros: 'nutrition',
  hydration: 'nutrition',
  caffeine: 'nutrition',
  bloodAlcohol: 'nutrition',
  fasting: 'nutrition',
  exercise: 'activity',
  trainingLoad: 'activity',
  challenges: 'activity',
  milestones: 'activity',
  dailyScores: 'wellness',
  bodyBatteryStress: 'wellness',
  medications: 'wellness',
  symptoms: 'wellness',
  mood: 'wellness',
  mindfulness: 'wellness',
  cycle: 'wellness',
  healthTrends: 'wellness',
  oralCare: 'wellness',
  routines: 'wellness',
  labResults: 'wellness',
  progressPhotos: 'wellness',
  weightProgress: 'wellness',
  pinnedMetrics: 'summary',
  meals: 'nutrition',
  activityRings: 'activity',
  workouts: 'activity',
  steps: 'activity',
  heartRate: 'activity',
  sleep: 'wellness',
  readiness: 'wellness',
};

/**
 * Cards made for the tabs: they repeat what other cards of the single list
 * already show, so that list leaves them out and looks as it did before.
 */
const TABS_ONLY_CARDS: ReadonlySet<DashboardCardKey> =
  new Set<DashboardCardKey>([
    'pinnedMetrics',
    'meals',
    'activityRings',
    'workouts',
    'steps',
    'heartRate',
    'sleep',
    'readiness',
  ]);

/** The cards the single list draws, in order. */
export const withoutTabsOnlyCards = (
  keys: readonly DashboardCardKey[]
): DashboardCardKey[] => keys.filter((key) => !TABS_ONLY_CARDS.has(key));

/** The cards Summary repeats until the person picks their own. */
const DEFAULT_SUMMARY_CARDS: readonly DashboardCardKey[] = [
  'calorieRing',
  'pinnedMetrics',
  'dailyScores',
  'medications',
  'macros',
  'trainingLoad',
];

/** A saved tab a later build no longer knows falls back to Summary. */
export const resolveDashboardTab = (value: unknown): DashboardTab =>
  DASHBOARD_TABS.find((tab) => tab === value) ?? DEFAULT_DASHBOARD_TAB;

export const homeTabOf = (key: DashboardCardKey): DashboardTab | null =>
  HOME_TAB[key];

const isCardKey = (value: string): value is DashboardCardKey =>
  Object.prototype.hasOwnProperty.call(HOME_TAB, value);

/**
 * The cards on Summary, in order: the saved list (an empty one is a choice too)
 * or the default one, with unknown, repeated and Ask Sparky entries dropped.
 */
export const resolveSummaryCards = (
  saved: readonly string[] | null | undefined
): DashboardCardKey[] => {
  const result: DashboardCardKey[] = [];
  for (const key of saved ?? DEFAULT_SUMMARY_CARDS) {
    if (isCardKey(key) && HOME_TAB[key] !== null && !result.includes(key)) {
      result.push(key);
    }
  }
  return result;
};

/**
 * The cards that live on one tab, in order: the tab's own saved order, then any
 * card it does not list (one added in a later build, or a tab never reordered)
 * in the order of the single list.
 */
export const resolveHomeTabCards = (
  tab: DashboardHomeTab,
  savedTabOrder: readonly string[] | undefined,
  sharedOrder: readonly DashboardCardKey[]
): DashboardCardKey[] => {
  const result: DashboardCardKey[] = [];
  for (const key of [...(savedTabOrder ?? []), ...sharedOrder]) {
    if (isCardKey(key) && HOME_TAB[key] === tab && !result.includes(key)) {
      result.push(key);
    }
  }
  return result;
};

export const DASHBOARD_TAB_LABELS: Record<
  DashboardTab,
  (t: TFunction) => string
> = {
  summary: (t) => t('dashboard.tabs.summary', { defaultValue: 'Summary' }),
  nutrition: (t) =>
    t('dashboard.tabs.nutrition', { defaultValue: 'Nutrition' }),
  activity: (t) => t('dashboard.tabs.activity', { defaultValue: 'Activity' }),
  wellness: (t) => t('dashboard.tabs.wellness', { defaultValue: 'Wellness' }),
};

/** The Ask Sparky prompt, worded for what each tab is about. */
export const ASK_SPARKY_PROMPTS: Record<
  DashboardTab,
  (t: TFunction) => string
> = {
  summary: (t) =>
    t('dashboard.askSparkyTabs.summary', {
      defaultValue: 'Ask Sparky about your day…',
    }),
  nutrition: (t) =>
    t('dashboard.askSparkyTabs.nutrition', {
      defaultValue: 'Ask Sparky about meals or macros…',
    }),
  activity: (t) =>
    t('dashboard.askSparkyTabs.activity', {
      defaultValue: 'Ask Sparky about your training…',
    }),
  wellness: (t) =>
    t('dashboard.askSparkyTabs.wellness', {
      defaultValue: 'Ask Sparky about sleep or recovery…',
    }),
};
