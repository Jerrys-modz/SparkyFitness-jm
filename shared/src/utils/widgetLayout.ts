import { z } from 'zod';
import { COMPARE_METRICS } from '../compare/metrics.ts';
import { daysBetween } from './timezone.ts';
import {
  CUSTOM_REPORT_CHART_TYPES,
  CUSTOM_REPORT_EXTRA_METRICS,
  isCustomReportExtraMetric,
  isCustomReportMetricKey,
  type CustomReportDataSource,
  type CustomReportMetricKey,
  type CustomReportSourceKey,
} from './customReport.ts';

/**
 * Custom widget layouts: the one contract the in-app widget builder, the
 * stored layout JSON and the native widget renderers all read (iOS WidgetKit
 * reads the layouts; Android Glance paints what the app draws from them). A layout says which numbers a widget shows
 * and how; the numbers themselves come from a separate snapshot keyed by
 * metric (`WidgetMetricValue`), so changing a layout never needs fresh data
 * and fresh data never rewrites a layout.
 *
 * Layouts are saved on the account and on the phone (`WidgetLayouts.api.zod.ts`),
 * and the server's `sparky_manage_widgets` tool writes them too, so an option
 * added here also goes in that tool's schema.
 *
 * Layouts are versioned. A reader must ignore what it does not know (an
 * unknown metric, style or family) instead of failing, because the widget
 * extension and the app update independently.
 */

export const WIDGET_LAYOUT_VERSION = 1;

/** Most layouts a person can save. Keeps the app-group payload small. */
export const MAX_WIDGET_LAYOUTS = 20;

/** Longest widget name and number label, in characters. */
export const WIDGET_NAME_MAX_LENGTH = 40;
export const WIDGET_LABEL_MAX_LENGTH = 24;

/** Every number a custom widget can show. Values are produced by the app. */
export const WIDGET_METRICS = [
  'calories_remaining',
  'calories_eaten',
  'calories_burned',
  'calorie_goal',
  'protein',
  'carbs',
  'fat',
  'water',
  'weight',
  'steps',
  'sleep_duration',
  'resting_heart_rate',
  'heart_rate',
  'exercise_minutes',
  'fasting_elapsed',
  'logging_streak',
] as const;
export type WidgetMetric = (typeof WIDGET_METRICS)[number];

const REPORT_METRIC_PREFIX = 'report:';
const CATEGORY_SOURCE =
  /^category:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Beyond the built-in numbers, a widget can show anything a custom report can
 * plot: a report metric (`report:fiber`) or one of the person's own numeric
 * measurements (`report:category:<id>`).
 */
export type WidgetReportMetric = `report:${CustomReportSourceKey}`;
export type WidgetMetricKey = WidgetMetric | WidgetReportMetric;

/** Metrics that read as a yes or no, which a figure on a widget cannot say. */
const NOT_WIDGET_METRICS: ReadonlySet<CustomReportMetricKey> = new Set([
  'meditated',
]);

export function isWidgetReportSource(key: string): boolean {
  if (isCustomReportMetricKey(key)) return !NOT_WIDGET_METRICS.has(key);
  return CATEGORY_SOURCE.test(key);
}

export function widgetReportMetric(
  key: CustomReportSourceKey
): WidgetReportMetric {
  return `report:${key}`;
}

/** The custom report source behind a `report:` number, or null for a built-in one. */
export function widgetReportSourceKey(
  metric: WidgetMetricKey
): CustomReportSourceKey | null {
  return isWidgetMetric(metric)
    ? null
    : (metric.slice(REPORT_METRIC_PREFIX.length) as CustomReportSourceKey);
}

export function isWidgetMetric(metric: string): metric is WidgetMetric {
  return (WIDGET_METRICS as readonly string[]).includes(metric);
}

export function isWidgetMetricKey(value: unknown): value is WidgetMetricKey {
  if (typeof value !== 'string') return false;
  if (isWidgetMetric(value)) return true;
  return (
    value.startsWith(REPORT_METRIC_PREFIX) &&
    isWidgetReportSource(value.slice(REPORT_METRIC_PREFIX.length))
  );
}

/**
 * The custom report metric that holds each built-in number's history, for the
 * chart style. A number left out has no day-by-day history to draw.
 */
const WIDGET_METRIC_HISTORY: Partial<
  Record<WidgetMetric, CustomReportMetricKey>
> = {
  calories_eaten: 'calories',
  protein: 'protein',
  carbs: 'carbs',
  fat: 'fat',
  water: 'water',
  weight: 'weight',
  steps: 'steps',
  sleep_duration: 'timeAsleep',
  resting_heart_rate: 'restingHeartRate',
  exercise_minutes: 'workoutMinutes',
};

/** Where a number's daily history comes from, or null when it has none. */
export function widgetMetricHistory(
  metric: WidgetMetricKey
): CustomReportDataSource | null {
  if (isWidgetMetric(metric)) {
    const key = WIDGET_METRIC_HISTORY[metric];
    return key ? { kind: 'metric', metric: key } : null;
  }
  const key = widgetReportSourceKey(metric) as CustomReportSourceKey;
  return isCustomReportMetricKey(key)
    ? { kind: 'metric', metric: key }
    : { kind: 'category', categoryId: key.slice('category:'.length) };
}

/**
 * Measures that still stand until the next one is taken. The widget shows the
 * newest of these; every other metric belongs to its day, so without a value
 * today it shows a dash rather than yesterday's figure as if it were today's.
 */
const STANDING_METRICS: ReadonlySet<CustomReportMetricKey> = new Set([
  'weight',
  'weightTrend',
  'expenditure',
  'bodyFat',
  'waist',
  'neck',
  'hips',
  'muscleMass',
  'boneMass',
  'bodyWater',
  'bmr',
  'vo2Max',
  'restingHeartRate',
  'systolic',
  'diastolic',
  'cuffPulse',
]);

/** How far back the newest standing measure may be. */
export const WIDGET_STANDING_DAYS = 30;

export function isStandingWidgetSource(
  source: CustomReportDataSource
): boolean {
  return source.kind === 'category' || STANDING_METRICS.has(source.metric);
}

/**
 * Where a widget can sit. `small` is also what StandBy draws, so a layout in
 * that family should read from across a room (see `standByFriendly`).
 */
export const WIDGET_FAMILIES = [
  'small',
  'medium',
  'large',
  'lockCircular',
  'lockRectangular',
  'lockInline',
] as const;
export type WidgetFamily = (typeof WIDGET_FAMILIES)[number];

export const WIDGET_STYLES = [
  'ring',
  'rings',
  'bars',
  'list',
  'grid',
  'value',
  'chart',
  'mixed',
] as const;
export type WidgetStyle = (typeof WIDGET_STYLES)[number];

/** The styles one section of a `mixed` widget can have: any but `mixed`. */
export const WIDGET_SECTION_STYLES = [
  'ring',
  'rings',
  'bars',
  'list',
  'grid',
  'value',
  'chart',
] as const satisfies readonly WidgetStyle[];
export type WidgetSectionStyle = (typeof WIDGET_SECTION_STYLES)[number];

/** Accent colors are named, not hex, so each theme and tint mode can map them. */
export const WIDGET_ACCENTS = [
  'blue',
  'green',
  'orange',
  'red',
  'purple',
  'teal',
  'pink',
  'gray',
] as const;
export type WidgetAccent = (typeof WIDGET_ACCENTS)[number];

/** A named accent, or any color the person picked, as `#rrggbb`. */
export type WidgetHexColor = `#${string}`;
export type WidgetColor = WidgetAccent | WidgetHexColor;

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

export function isWidgetHexColor(value: unknown): value is WidgetHexColor {
  return typeof value === 'string' && HEX_COLOR.test(value);
}

export function isWidgetAccent(value: unknown): value is WidgetAccent {
  return (WIDGET_ACCENTS as readonly unknown[]).includes(value);
}

const widgetColorSchema = z.custom<WidgetColor>(
  (value) => isWidgetAccent(value) || isWidgetHexColor(value),
  'Unknown color'
);
const widgetHexColorSchema = z.custom<WidgetHexColor>(
  isWidgetHexColor,
  'Not a #rrggbb color'
);

/** Buttons a Home Screen widget can carry. They run without opening the app, except the two food ones. */
export const WIDGET_ACTIONS = [
  'add_water',
  'remove_water',
  'fast',
  'scan_food',
  'log_food',
  'take_dose',
] as const;
export type WidgetAction = (typeof WIDGET_ACTIONS)[number];

/** How many buttons each family has room for. The Lock Screen has none. */
export const WIDGET_FAMILY_MAX_ACTIONS: Record<WidgetFamily, number> = {
  small: 2,
  medium: 3,
  large: 4,
  lockCircular: 0,
  lockRectangular: 0,
  lockInline: 0,
};

/** Periods a number can be compared with. */
export const WIDGET_CHANGE_PERIODS = ['week', 'month'] as const;
export type WidgetChangePeriod = (typeof WIDGET_CHANGE_PERIODS)[number];
export const WIDGET_CHANGE_DAYS: Record<WidgetChangePeriod, number> = {
  week: 7,
  month: 30,
};

/** How many metrics each family can show legibly. */
export const WIDGET_FAMILY_MAX_METRICS: Record<WidgetFamily, number> = {
  small: 2,
  medium: 4,
  large: 8,
  lockCircular: 1,
  lockRectangular: 3,
  lockInline: 1,
};

/**
 * The `rings` style draws one concentric ring per number, so it fits fewer
 * numbers than the family would otherwise hold: more rings than this stop
 * being told apart.
 */
export const WIDGET_RINGS_MAX_METRICS: Partial<Record<WidgetFamily, number>> = {
  small: 3,
  medium: 4,
  large: 4,
};

/** Lines a chart of numbers can hold before they stop being told apart. */
export const WIDGET_CHART_MAX_METRICS: Partial<Record<WidgetFamily, number>> = {
  small: 1,
  medium: 2,
  large: 3,
  lockRectangular: 1,
};

/** How many numbers a family shows in a style. */
/**
 * How many numbers a widget fits. Buttons take the bottom of a small widget, so
 * its second figure (or third ring) goes; the bigger sizes have the room.
 */
export function widgetMaxMetrics(
  family: WidgetFamily,
  style: WidgetStyle,
  hasActions = false
): number {
  const max = WIDGET_FAMILY_MAX_METRICS[family];
  if (style === 'mixed') return 8;
  if (style === 'chart') return WIDGET_CHART_MAX_METRICS[family] ?? max;
  if (family === 'small' && hasActions) {
    if (style === 'ring' || style === 'value') return 1;
    if (style === 'rings') return 2;
  }
  if (style !== 'rings') return max;
  return WIDGET_RINGS_MAX_METRICS[family] ?? max;
}

/** Families that can stack sections: side by side on medium, one above the other on large. */
export type WidgetMixedFamily = 'medium' | 'large';
export const WIDGET_MIN_SECTIONS = 2;
export const WIDGET_MAX_SECTIONS: Record<WidgetMixedFamily, number> = {
  medium: 2,
  large: 3,
};

/** Numbers one section holds, by the style it is drawn in. */
export const WIDGET_SECTION_MAX_METRICS: Record<
  WidgetMixedFamily,
  Record<WidgetSectionStyle, number>
> = {
  medium: { ring: 1, rings: 2, bars: 3, list: 3, grid: 2, value: 1, chart: 1 },
  large: { ring: 1, rings: 3, bars: 3, list: 3, grid: 3, value: 1, chart: 2 },
};

const mixedFamily = (family: WidgetFamily): WidgetMixedFamily =>
  family === 'medium' ? 'medium' : 'large';

export function widgetSectionMaxMetrics(
  family: WidgetFamily,
  style: WidgetSectionStyle
): number {
  return WIDGET_SECTION_MAX_METRICS[mixedFamily(family)][style];
}

export function widgetMaxSections(family: WidgetFamily): number {
  return WIDGET_MAX_SECTIONS[mixedFamily(family)];
}

/**
 * The accent of each ring, outermost first. The first ring takes the
 * layout's accent and the rest follow the accent list in order, so every ring
 * has its own color and the same layout always draws the same one.
 */
export function widgetRingAccents(
  accent: WidgetColor,
  count: number
): WidgetColor[] {
  if (!isWidgetAccent(accent)) {
    // A picked color has no place in the palette: it leads, then the palette.
    return count > 0
      ? [accent, ...widgetRingAccents(WIDGET_ACCENTS[0], count - 1)]
      : [];
  }
  const start = WIDGET_ACCENTS.indexOf(accent);
  return Array.from(
    { length: count },
    (_, i) =>
      WIDGET_ACCENTS[(start + i) % WIDGET_ACCENTS.length] as WidgetAccent
  );
}

/** Each number's color: its own when one was picked, else its place in the rotation. */
export function widgetMetricAccents(
  accent: WidgetColor,
  metrics: readonly { accent?: WidgetColor }[]
): WidgetColor[] {
  const rotation = widgetRingAccents(accent, metrics.length);
  return metrics.map((m, i) => m.accent ?? (rotation[i] as WidgetColor));
}

/**
 * Styles that make sense for a family. The first entry is the default, so
 * every family lists at least one (the type says so, which keeps `[0]` defined
 * under `noUncheckedIndexedAccess`, as the web app compiles it).
 */
export const WIDGET_FAMILY_STYLES: Record<
  WidgetFamily,
  readonly [WidgetStyle, ...WidgetStyle[]]
> = {
  small: ['ring', 'value', 'bars', 'rings', 'chart'],
  medium: ['grid', 'bars', 'ring', 'list', 'rings', 'chart', 'mixed'],
  large: ['list', 'grid', 'bars', 'rings', 'chart', 'mixed'],
  lockCircular: ['ring', 'value'],
  lockRectangular: ['bars', 'list', 'chart'],
  lockInline: ['value'],
};

/**
 * Where tapping a number opens the app: a path under the app's link scheme
 * (`sparkyfitnessmobile://<path>`), each one a screen that needs no params.
 * The app sends these in the snapshot, so the widget never repeats the table;
 * every path must be registered in the mobile app's linking config (a test
 * checks it).
 */
export const WIDGET_METRIC_LINK_PATHS: Record<WidgetMetric, string> = {
  calories_remaining: 'diary',
  calories_eaten: 'diary',
  calories_burned: 'diary',
  calorie_goal: 'diary',
  protein: 'reports/nutrition',
  carbs: 'reports/nutrition',
  fat: 'reports/nutrition',
  water: 'reports/hydration',
  weight: 'reports/measurements',
  steps: 'reports/measurements',
  sleep_duration: 'reports/sleep',
  resting_heart_rate: 'reports/heart-rate',
  heart_rate: 'reports/heart-rate',
  exercise_minutes: 'exercise-statistics',
  fasting_elapsed: 'fasting',
  logging_streak: 'reports/nutrition',
};

/** The screen a saved chart, or a number with no report of its own, opens. */
export const WIDGET_CUSTOM_CHARTS_LINK_PATH = 'reports/custom';

/** Where tapping any number opens the app, built-in or from a custom report. */
export function widgetMetricLinkPath(metric: WidgetMetricKey): string {
  if (isWidgetMetric(metric)) return WIDGET_METRIC_LINK_PATHS[metric];
  const source = widgetMetricHistory(metric);
  if (source?.kind !== 'metric') return 'reports/measurements';
  const key = source.metric;
  if (key === 'water') return WIDGET_METRIC_LINK_PATHS.water;
  const { group } = isCustomReportExtraMetric(key)
    ? CUSTOM_REPORT_EXTRA_METRICS[key]
    : COMPARE_METRICS[key as keyof typeof COMPARE_METRICS];
  switch (group) {
    case 'food':
      return 'reports/nutrition';
    case 'sleep':
      return 'reports/sleep';
    case 'training':
      return 'exercise-statistics';
    case 'body':
      return 'reports/measurements';
    default:
      return WIDGET_CUSTOM_CHARTS_LINK_PATH;
  }
}

export const widgetLayoutMetricSchema = z.object({
  metric: z.custom<WidgetMetricKey>(isWidgetMetricKey, 'Unknown metric'),
  /** Overrides the metric's built-in label. User text, shown as typed. */
  label: z.string().trim().max(WIDGET_LABEL_MAX_LENGTH).optional(),
  /**
   * What the app called a `report:` number when it was saved. The widget has
   * names of its own only for the built-in ones.
   */
  name: z.string().trim().max(60).optional(),
  /** This number's own color; the layout's accent (or its rotation) without one. */
  accent: widgetColorSchema.optional(),
});
export type WidgetLayoutMetric = z.infer<typeof widgetLayoutMetricSchema>;

/** Windows a widget chart can cover, in days ending today. */
export const WIDGET_CHART_RANGES = [7, 14, 30, 90] as const;
export type WidgetChartRange = (typeof WIDGET_CHART_RANGES)[number];

/** How the chart style draws. */
export const widgetChartOptionsSchema = z.object({
  days: z.literal(WIDGET_CHART_RANGES).default(30),
  /** Line, bars and so on, as in custom reports. A saved report has its own. */
  type: z.enum(CUSTOM_REPORT_CHART_TYPES).default('line'),
  /** Draw a fitted straight line through each number. */
  trend: z.boolean().default(false),
  /** Draw a dashed line at the goal of each number that has one. */
  goal: z.boolean().default(false),
  /**
   * Draw this saved custom report instead of the layout's numbers, with its own
   * series, formulas, smoothing and colors. The numbers stay for sizes that
   * cannot show a chart.
   */
  reportId: z.uuid().optional(),
});
export type WidgetChartOptions = z.infer<typeof widgetChartOptionsSchema>;

export const DEFAULT_WIDGET_CHART_OPTIONS: WidgetChartOptions = {
  days: 30,
  type: 'line',
  trend: false,
  goal: false,
};

/** One part of a `mixed` widget, drawn as a widget of its own style would be. */
export const widgetSectionSchema = z.object({
  style: z.enum(WIDGET_SECTION_STYLES),
  metrics: z.array(widgetLayoutMetricSchema).min(1).max(8),
  chart: widgetChartOptionsSchema.optional(),
});
export type WidgetSection = z.infer<typeof widgetSectionSchema>;

/**
 * What a Home Screen widget is drawn on. `dark` is black whatever the phone's
 * appearance; without a background the widget follows the system.
 */
export const widgetBackgroundSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('dark') }),
  z.object({ kind: z.literal('solid'), color: widgetHexColorSchema }),
  z.object({
    kind: z.literal('gradient'),
    color: widgetHexColorSchema,
    color2: widgetHexColorSchema,
  }),
]);
export type WidgetBackground = z.infer<typeof widgetBackgroundSchema>;

export const widgetLayoutSchema = z.object({
  version: z.literal(WIDGET_LAYOUT_VERSION).default(WIDGET_LAYOUT_VERSION),
  id: z.string().min(1).max(64),
  name: z.string().trim().min(1).max(WIDGET_NAME_MAX_LENGTH),
  family: z.enum(WIDGET_FAMILIES),
  style: z.enum(WIDGET_STYLES),
  metrics: z.array(widgetLayoutMetricSchema).min(1).max(8),
  accent: widgetColorSchema.default('blue'),
  showTitle: z.boolean().default(true),
  /** Larger type and no secondary text, for StandBy and across-the-room use. */
  standByFriendly: z.boolean().default(false),
  /** Read only by the chart style; kept while another style is picked. */
  chart: widgetChartOptionsSchema.optional(),
  /**
   * The parts of the `mixed` style. `metrics` then repeats every number in
   * them, for the sizes that cannot show sections.
   */
  sections: z.array(widgetSectionSchema).max(3).optional(),
  actions: z.array(z.enum(WIDGET_ACTIONS)).max(4).optional(),
  /** Show each number's change against the week or month before. */
  change: z.enum(WIDGET_CHANGE_PERIODS).optional(),
  background: widgetBackgroundSchema.optional(),
  /** Epoch ms of the last edit. Widgets ignore it; the editor sorts by it. */
  updatedAt: z.number().int().nonnegative().default(0),
});
export type WidgetLayout = z.infer<typeof widgetLayoutSchema>;
export type WidgetLayoutInput = z.input<typeof widgetLayoutSchema>;

/**
 * One metric's current value, as the app writes it for the widget. Numbers
 * only (the iOS app-group bridge stores strings and numbers), already in the
 * unit named by `unit`. `goal` and `progress` are optional: a metric with no
 * target (weight, heart rate) has neither.
 */
export const widgetMetricValueSchema = z.object({
  value: z.number(),
  goal: z.number().optional(),
  /** 0 to 1. Absent when there is no goal to measure against. */
  progress: z.number().min(0).max(1).optional(),
  unit: z.string().max(12),
  /**
   * The figure and its unit already written out by the app, for `report:`
   * numbers (unit `text`), whose units the widget does not know.
   */
  text: z.string().optional(),
  unitText: z.string().optional(),
});
export type WidgetMetricValue = z.infer<typeof widgetMetricValueSchema>;

/** How a number moved, written out by the app: "1.2" and "lb". */
export const widgetChangeSchema = z.object({
  direction: z.enum(['up', 'down', 'same']),
  text: z.string(),
  unitText: z.string(),
});
export type WidgetChange = z.infer<typeof widgetChangeSchema>;

/** The key of one number's change in a snapshot. */
export function widgetChangeKey(
  period: WidgetChangePeriod,
  metric: WidgetMetricKey
): string {
  return `${period}:${metric}`;
}

/** A point of a widget chart: across the window, then up the scale, each 0 to 1. */
const widgetChartPointSchema = z.tuple([
  z.number().min(0).max(1),
  z.number().min(0).max(1),
]);
export type WidgetChartPoint = z.infer<typeof widgetChartPointSchema>;

export const widgetChartSeriesSchema = z.object({
  label: z.string(),
  /** A `WidgetAccent`, or `#rrggbb` for a saved report's palette. */
  color: z.string(),
  type: z.enum(CUSTOM_REPORT_CHART_TYPES),
  points: z.array(widgetChartPointSchema),
  /** Where bars and areas start: zero on this series' scale. */
  baseline: z.number().min(0).max(1),
  trend: z.array(widgetChartPointSchema).optional(),
  /** Where the goal line goes. */
  goal: z.number().min(0).max(1).optional(),
  change: widgetChangeSchema.optional(),
  /** The newest value with its unit, written out. */
  latest: z.string(),
  /** `latest` in two parts, for a chart of one number, which shows it large. */
  figure: z.object({ text: z.string(), unitText: z.string() }).optional(),
  /** The lowest and highest value drawn, written out: "Low 72 · High 81". */
  extent: z.string().optional(),
});
export type WidgetChartSeries = z.infer<typeof widgetChartSeriesSchema>;

/**
 * A chart worked out by the app, so the widget only draws it: scales, buckets,
 * smoothing and formulas are done with the custom report code.
 */
export const widgetChartSchema = z.object({
  days: z.number(),
  /** `days` written out: "30 days". */
  range: z.string().optional(),
  series: z.array(widgetChartSeriesSchema),
  /** Where tapping the chart opens the app: a path, as in `links`. */
  link: z.string(),
});
export type WidgetChart = z.infer<typeof widgetChartSchema>;

export const widgetDataSnapshotSchema = z.object({
  /** Calendar day the numbers are for, YYYY-MM-DD in the person's timezone. */
  date: z.string(),
  lastUpdated: z.number(),
  /**
   * Energy metrics (unit `energy`) are always sent in kcal; the widget converts
   * them to this unit for display. A snapshot without it is kcal.
   */
  energyUnit: z.enum(['kcal', 'kJ']).optional(),
  /**
   * Keyed by `WidgetMetric`. A metric with no value today is left out, so the
   * widget shows its empty state instead of a false zero. `fasting_elapsed`
   * is the exception to "value is the figure": its value is the fast's start
   * in epoch seconds and its unit is `since`, so the widget can run the clock
   * itself between refreshes.
   */
  metrics: z.record(z.string(), widgetMetricValueSchema),
  /**
   * `WIDGET_METRIC_LINK_PATHS`, keyed by metric. Absent from a snapshot
   * written by an older app, in which case a tap opens the app.
   */
  links: z.record(z.string(), z.string()).optional(),
  /**
   * Charts by layout id, or `<layout id>:<section index>` for a section
   * (`widgetDrawnParts`). One that has not loaded is left out.
   */
  charts: z.record(z.string(), widgetChartSchema).optional(),
  /** Changes by `widgetChangeKey`. */
  changes: z.record(z.string(), widgetChangeSchema).optional(),
});
export type WidgetDataSnapshot = z.infer<typeof widgetDataSnapshotSchema>;

export function defaultStyleForFamily(family: WidgetFamily): WidgetStyle {
  return WIDGET_FAMILY_STYLES[family][0];
}

/** The numbers of a list that a style can draw, without repeats, cut to `max`. */
function fitMetrics(
  metrics: readonly WidgetLayoutMetric[],
  style: WidgetStyle,
  chart: WidgetChartOptions | undefined,
  max: number
): WidgetLayoutMetric[] {
  // A chart of numbers holds only numbers with a history to draw.
  const needsHistory = style === 'chart' && !chart?.reportId;
  const seen = new Set<WidgetMetricKey>();
  const fitted = metrics
    .filter(({ metric }) => {
      if (seen.has(metric)) return false;
      if (needsHistory && !widgetMetricHistory(metric)) return false;
      seen.add(metric);
      return true;
    })
    .slice(0, max);
  return fitted.length > 0 ? fitted : [{ metric: 'calories_eaten' }];
}

/** What a mixed widget starts from, and what a new section is. */
export const DEFAULT_WIDGET_SECTIONS: readonly [
  WidgetSection,
  WidgetSection,
  WidgetSection,
] = [
  { style: 'ring', metrics: [{ metric: 'calories_remaining' }] },
  {
    style: 'bars',
    metrics: [{ metric: 'protein' }, { metric: 'carbs' }, { metric: 'fat' }],
  },
  {
    style: 'chart',
    metrics: [{ metric: 'weight' }],
    chart: DEFAULT_WIDGET_CHART_OPTIONS,
  },
];

function normalizeSections(
  family: WidgetFamily,
  sections: readonly WidgetSection[] | undefined
): WidgetSection[] {
  const kept = (sections ?? []).slice(0, widgetMaxSections(family));
  while (kept.length < WIDGET_MIN_SECTIONS) {
    kept.push(DEFAULT_WIDGET_SECTIONS[kept.length] as WidgetSection);
  }
  return kept.map((section) => ({
    ...section,
    metrics: fitMetrics(
      section.metrics,
      section.style,
      section.chart,
      widgetSectionMaxMetrics(family, section.style)
    ),
  }));
}

/**
 * Makes a layout safe to save and draw: styles the family cannot show fall
 * back to its default, repeated metrics (and, on a chart, ones with no history)
 * are dropped, and the list is cut to what the family fits. The editor calls this on every change so a person can
 * never save a layout the widget would have to truncate.
 */
export function normalizeWidgetLayout(layout: WidgetLayoutInput): WidgetLayout {
  const parsed = widgetLayoutSchema.parse(layout);
  const style = WIDGET_FAMILY_STYLES[parsed.family].includes(parsed.style)
    ? parsed.style
    : defaultStyleForFamily(parsed.family);
  const actions = [...new Set(parsed.actions ?? [])].slice(
    0,
    WIDGET_FAMILY_MAX_ACTIONS[parsed.family]
  );
  const sections =
    style === 'mixed'
      ? normalizeSections(parsed.family, parsed.sections)
      : parsed.sections;
  const layoutOut: WidgetLayout = {
    ...parsed,
    style,
    metrics: fitMetrics(
      style === 'mixed' && sections
        ? sections.flatMap((section) => section.metrics)
        : parsed.metrics,
      style,
      parsed.chart,
      widgetMaxMetrics(parsed.family, style, actions.length > 0)
    ),
  };
  if (sections) layoutOut.sections = sections;
  if (actions.length > 0) layoutOut.actions = actions;
  else delete layoutOut.actions;
  return layoutOut;
}

/**
 * The layouts a widget really draws: itself, or for the `mixed` style one per
 * section, with the id its chart is stored under.
 */
export function widgetDrawnParts(layout: WidgetLayout): WidgetLayout[] {
  if (layout.style !== 'mixed' || !layout.sections) return [layout];
  return layout.sections.map((section, i) => ({
    ...layout,
    ...section,
    chart: section.chart,
    id: `${layout.id}:${i}`,
    sections: undefined,
  }));
}

/** Days with a value a comparison needs on each side. */
const CHANGE_MIN_DAYS = 3;

/** Days back from today that a change reads. */
export function widgetChangeReach(
  period: WidgetChangePeriod,
  standing: boolean
): number {
  const days = WIDGET_CHANGE_DAYS[period];
  return standing ? days + WIDGET_STANDING_DAYS : days * 2 + 1;
}

/**
 * The two values a change compares. A standing measure (weight) is its newest
 * value against its newest one a period earlier. A daily number is the average
 * of the last full days against the same number of days before them: today is
 * left out, since it is not over. Null without enough on both sides.
 */
export function widgetChangeValues(
  daily: Record<string, number>,
  today: string,
  period: WidgetChangePeriod,
  standing: boolean
): { current: number; previous: number } | null {
  const days = WIDGET_CHANGE_DAYS[period];
  const logged = Object.entries(daily)
    .map(([day, value]) => ({ ago: daysBetween(day, today), value }))
    .filter(({ ago, value }) => ago >= 0 && Number.isFinite(value))
    .sort((a, b) => a.ago - b.ago);
  if (standing) {
    const current = logged[0];
    const previous = logged.find(({ ago }) => ago >= days);
    if (!current || !previous) return null;
    // A single reading old enough to be both sides says nothing moved.
    if (current.ago >= days) return null;
    if (previous.ago >= days + WIDGET_STANDING_DAYS) return null;
    return { current: current.value, previous: previous.value };
  }
  const average = (from: number, to: number): number | null => {
    const values = logged
      .filter(({ ago }) => ago >= from && ago <= to)
      .map(({ value }) => value);
    if (values.length < CHANGE_MIN_DAYS) return null;
    return values.reduce((sum, value) => sum + value, 0) / values.length;
  };
  const current = average(1, days);
  const previous = average(days + 1, days * 2);
  return current === null || previous === null ? null : { current, previous };
}

/**
 * Reads stored layouts without letting one bad entry hide the rest. Entries
 * that fail to parse (a layout from a newer app, or a hand-edited one) are
 * dropped; the result never exceeds `MAX_WIDGET_LAYOUTS`.
 */
export function parseStoredWidgetLayouts(raw: unknown): WidgetLayout[] {
  if (!Array.isArray(raw)) return [];
  const layouts: WidgetLayout[] = [];
  for (const entry of raw) {
    const result = widgetLayoutSchema.safeParse(entry);
    if (result.success) layouts.push(normalizeWidgetLayout(result.data));
    if (layouts.length >= MAX_WIDGET_LAYOUTS) break;
  }
  return layouts;
}
