import {
  DEFAULT_WIDGET_SECTIONS,
  WIDGET_FAMILIES,
  type WidgetAccent,
  type WidgetAction,
  type WidgetChartOptions,
  type WidgetFamily,
  type WidgetMetric,
  type WidgetSection,
  type WidgetStyle,
} from '@workspace/shared';

import type { IconName } from '../components/Icon';

/**
 * The `global.css` color token each widget accent is drawn with in the app
 * (the editor's swatches and the preview). The first seven are the Category
 * palette, DESIGN.md's colors for "things that need a distinct color but no
 * fixed meaning". There is no red in that palette, so red uses Heart-Rate Red.
 * The real widget draws the matching system colors; these only approximate
 * them, in whichever theme the app is in.
 */
export const WIDGET_ACCENT_TOKENS: Record<WidgetAccent, string> = {
  blue: '--color-cat-blue',
  green: '--color-cat-green',
  orange: '--color-cat-orange',
  red: '--color-heart-rate',
  purple: '--color-cat-violet',
  teal: '--color-cat-teal',
  pink: '--color-cat-pink',
  gray: '--color-cat-slate',
};

/** Approximate on-screen size (dp) of each family, for the preview. */
export const WIDGET_PREVIEW_SIZES: Record<
  WidgetFamily,
  { width: number; height: number }
> = {
  small: { width: 158, height: 158 },
  medium: { width: 338, height: 158 },
  large: { width: 338, height: 354 },
  lockCircular: { width: 76, height: 76 },
  lockRectangular: { width: 172, height: 76 },
  lockInline: { width: 240, height: 28 },
};

export interface WidgetPreviewSample {
  number: string;
  unit?: string;
  /** 0 to 1; absent for a figure with no goal. */
  progress?: number;
}

/**
 * Made-up figures the preview draws, so a layout can be judged before any
 * real data is involved. They are not formatted for the account's units.
 */
export const WIDGET_PREVIEW_SAMPLES: Record<WidgetMetric, WidgetPreviewSample> =
  {
    calories_remaining: { number: '820', unit: 'kcal', progress: 0.59 },
    calories_eaten: { number: '1,180', unit: 'kcal', progress: 0.59 },
    calories_burned: { number: '340', unit: 'kcal' },
    calorie_goal: { number: '2,000', unit: 'kcal' },
    protein: { number: '92', unit: 'g', progress: 0.57 },
    carbs: { number: '140', unit: 'g', progress: 0.5 },
    fat: { number: '48', unit: 'g', progress: 0.62 },
    water: { number: '1,400', unit: 'ml', progress: 0.7 },
    weight: { number: '78.4', unit: 'kg' },
    steps: { number: '6,420', progress: 0.64 },
    sleep_duration: { number: '7h 20m' },
    resting_heart_rate: { number: '54', unit: 'bpm' },
    heart_rate: { number: '72', unit: 'bpm' },
    exercise_minutes: { number: '35', unit: 'min', progress: 0.7 },
    fasting_elapsed: { number: '12:40' },
    logging_streak: { number: '9' },
  };

/** What the preview draws for a number from the custom reports list. */
export const WIDGET_PREVIEW_CUSTOM_SAMPLE: WidgetPreviewSample = {
  number: '42',
};

/** The change the preview draws beside every number that has a history. */
export const WIDGET_PREVIEW_CHANGE = '▼ 1.2';

/**
 * Legend rows a chart has room for, by family; every line is still drawn.
 * `customChartLegendRows` in customWidget.swift repeats it.
 */
export const WIDGET_CHART_LEGEND_ROWS: Record<WidgetFamily, number> = {
  small: 1,
  medium: 2,
  large: 6,
  lockCircular: 0,
  lockRectangular: 1,
  lockInline: 0,
};

export type WidgetTemplateKey =
  | 'caloriesLeft'
  | 'macros'
  | 'macroRings'
  | 'fitnessRings'
  | 'dailySummary'
  | 'hydration'
  | 'fasting'
  | 'activity'
  | 'lockCalories'
  | 'lockGlance'
  | 'weightTrend'
  | 'stepsWeek'
  | 'dayBoard';

export interface WidgetTemplate {
  key: WidgetTemplateKey;
  family: WidgetFamily;
  style: WidgetStyle;
  metrics: readonly WidgetMetric[];
  accent: WidgetAccent;
  chart?: Partial<WidgetChartOptions>;
  sections?: readonly WidgetSection[];
  actions?: readonly WidgetAction[];
}

/**
 * Starting points for a new widget. Each must already be valid for its family
 * (style allowed, metric count within the limit); a test runs every one
 * through `normalizeWidgetLayout`.
 */
export const WIDGET_TEMPLATES: readonly WidgetTemplate[] = [
  {
    key: 'caloriesLeft',
    family: 'small',
    style: 'ring',
    metrics: ['calories_remaining'],
    accent: 'orange',
  },
  {
    key: 'macros',
    family: 'medium',
    style: 'bars',
    metrics: ['protein', 'carbs', 'fat'],
    accent: 'blue',
  },
  {
    key: 'macroRings',
    family: 'small',
    style: 'rings',
    metrics: ['protein', 'carbs', 'fat'],
    accent: 'blue',
  },
  {
    key: 'fitnessRings',
    family: 'small',
    style: 'rings',
    metrics: ['exercise_minutes', 'steps', 'water'],
    accent: 'red',
  },
  {
    key: 'dailySummary',
    family: 'large',
    style: 'list',
    metrics: [
      'calories_remaining',
      'protein',
      'carbs',
      'fat',
      'water',
      'steps',
      'sleep_duration',
      'weight',
    ],
    accent: 'green',
  },
  {
    key: 'hydration',
    family: 'small',
    style: 'ring',
    metrics: ['water'],
    accent: 'teal',
  },
  {
    key: 'fasting',
    family: 'small',
    style: 'value',
    metrics: ['fasting_elapsed'],
    accent: 'purple',
  },
  {
    key: 'activity',
    family: 'medium',
    style: 'grid',
    metrics: ['steps', 'exercise_minutes', 'calories_burned', 'sleep_duration'],
    accent: 'red',
  },
  {
    key: 'lockCalories',
    family: 'lockCircular',
    style: 'ring',
    metrics: ['calories_remaining'],
    accent: 'orange',
  },
  {
    key: 'lockGlance',
    family: 'lockRectangular',
    style: 'bars',
    metrics: ['calories_remaining', 'protein', 'water'],
    accent: 'blue',
  },
  {
    key: 'weightTrend',
    family: 'medium',
    style: 'chart',
    metrics: ['weight'],
    accent: 'purple',
    chart: { days: 30, type: 'line', trend: true },
  },
  {
    key: 'stepsWeek',
    family: 'small',
    style: 'chart',
    metrics: ['steps'],
    accent: 'green',
    chart: { days: 7, type: 'bar' },
  },
  {
    key: 'dayBoard',
    family: 'large',
    style: 'mixed',
    metrics: ['calories_remaining', 'protein', 'carbs', 'fat', 'weight'],
    accent: 'orange',
    sections: DEFAULT_WIDGET_SECTIONS,
    actions: ['add_water', 'scan_food', 'log_food'],
  },
];

/** Android has no Lock Screen or StandBy widgets. */
const isHomeFamily = (family: WidgetFamily): boolean =>
  !family.startsWith('lock');

export function widgetTemplatesFor(os: string): readonly WidgetTemplate[] {
  return os === 'ios'
    ? WIDGET_TEMPLATES
    : WIDGET_TEMPLATES.filter(({ family }) => isHomeFamily(family));
}

/** The sizes to offer; one an iPhone gave this widget stays listed. */
export function widgetFamiliesFor(
  os: string,
  current: WidgetFamily
): readonly WidgetFamily[] {
  return os === 'ios'
    ? WIDGET_FAMILIES
    : WIDGET_FAMILIES.filter(
        (family) => isHomeFamily(family) || family === current
      );
}

/** The icon the preview draws for each button. */
export const WIDGET_ACTION_ICONS: Record<WidgetAction, IconName> = {
  add_water: 'add',
  remove_water: 'remove',
  fast: 'timer',
  scan_food: 'scan',
  log_food: 'food',
  take_dose: 'checkmark',
};
