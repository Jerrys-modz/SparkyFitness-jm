import type { TFunction } from 'i18next';
import {
  WIDGET_CUSTOM_CHARTS_LINK_PATH,
  WIDGET_STANDING_DAYS,
  bedtimeClock,
  bucketStartOf,
  buildCustomReportRows,
  customReportCategoriesUsed,
  customReportDisplayValue,
  customReportMetricsUsed,
  customReportSeriesStats,
  customReportTrend,
  customReportUnitLabel,
  daysBetween,
  formatRaceTime,
  isStandingWidgetSource,
  isWidgetMetric,
  widgetChangeReach,
  widgetChangeValues,
  widgetMetricAccents,
  widgetMetricHistory,
  widgetMetricLinkPath,
  type CustomReportConfig,
  type CustomReportDataResponse,
  type CustomReportDataSource,
  type CustomReportDisplayUnits,
  type CustomReportMetricKey,
  type CustomReportResponse,
  type CustomReportRow,
  type CustomReportSeries,
  type WidgetChange,
  type WidgetChangePeriod,
  type WidgetChart,
  type WidgetChartPoint,
  type WidgetChartSeries,
  type WidgetLayout,
  type WidgetMetricKey,
  type WidgetMetricValue,
} from '@workspace/shared';

import { customReportSeriesColor } from '../constants/customReportPalette';
import { formatLocalizedNumber } from '../localization';
import { customReportAxisDomain } from '../utils/customReportChart';
import { customReportUnitsById } from '../utils/customReportUnits';
import { addDays } from '../utils/dateUtils';
import { volumeFromMl } from '../utils/unitConversions';

/**
 * What custom widgets read from the custom reports data: `report:` numbers,
 * the chart style and how much a number changed. All are worked out here with the custom report code, so the
 * widget itself only prints text and draws points.
 */

export interface WidgetReportNeeds {
  metrics: CustomReportMetricKey[];
  categories: string[];
  /** Days back from today that cover every number and chart. Zero when nothing is needed. */
  days: number;
}

export interface WidgetReportContext {
  /** The day the widget numbers are for. */
  today: string;
  units: CustomReportDisplayUnits;
  waterUnit?: string;
  firstDayOfWeek: number;
  /** The app's names for the numbers, by metric key. */
  labelOf: (metric: WidgetMetricKey, name?: string) => string;
  /** Today's goals, in stored units (kcal, g, ml, kg), for the goal line. */
  goals?: WidgetGoals;
  t: TFunction;
}

export type WidgetGoals = Partial<Record<CustomReportMetricKey, number>>;

/** The saved report a layout draws, when its chart shows one. */
function reportOf(
  layout: WidgetLayout,
  reports: readonly CustomReportResponse[]
): CustomReportResponse | undefined {
  const id = layout.style === 'chart' ? layout.chart?.reportId : undefined;
  return id ? reports.find((report) => report.id === id) : undefined;
}

export function widgetsUseSavedReport(
  layouts: readonly WidgetLayout[]
): boolean {
  return layouts.some((l) => l.style === 'chart' && l.chart?.reportId);
}

/** What to read for saved widgets, given the parts they draw (`widgetDrawnParts`). */
export function widgetReportNeeds(
  layouts: readonly WidgetLayout[],
  reports: readonly CustomReportResponse[]
): WidgetReportNeeds {
  const metrics = new Set<CustomReportMetricKey>();
  const categories = new Set<string>();
  let days = 0;
  const add = (source: CustomReportDataSource, reach: number) => {
    if (source.kind === 'metric') metrics.add(source.metric);
    else categories.add(source.categoryId);
    days = Math.max(days, reach);
  };

  for (const layout of layouts) {
    for (const { metric } of layout.metrics) {
      const source = isWidgetMetric(metric)
        ? null
        : widgetMetricHistory(metric);
      if (source) {
        add(source, isStandingWidgetSource(source) ? WIDGET_STANDING_DAYS : 1);
      }
      const history = layout.change ? widgetMetricHistory(metric) : null;
      if (layout.change && history) {
        add(
          history,
          widgetChangeReach(layout.change, isStandingWidgetSource(history))
        );
      }
    }
    if (layout.style !== 'chart') continue;
    const reach = layout.chart?.days ?? 30;
    if (layout.chart?.reportId) {
      const report = reportOf(layout, reports);
      if (!report) continue;
      for (const metric of customReportMetricsUsed(report.config)) {
        add({ kind: 'metric', metric }, reach);
      }
      for (const categoryId of customReportCategoriesUsed(report.config)) {
        add({ kind: 'category', categoryId }, reach);
      }
    } else {
      for (const { metric } of layout.metrics) {
        const source = widgetMetricHistory(metric);
        if (source) add(source, reach);
      }
    }
  }
  return {
    metrics: [...metrics].sort(),
    categories: [...categories].sort(),
    days,
  };
}

/** Units that only repeat what the number's name already says. */
const SILENT_UNITS: ReadonlySet<string> = new Set([
  '1-10',
  '1-5',
  'steps',
  'score',
  'severity',
  'count',
  'ratio',
]);

const figureText = (value: number): string =>
  formatLocalizedNumber(value, {
    maximumFractionDigits: Math.abs(value) >= 100 ? 0 : 1,
  });

const joinUnit = (text: string, unit: string): string =>
  unit ? `${text} ${unit}` : text;

/** How a category measured in seconds names its unit (Garmin's race predictions use `seconds`). */
const SECONDS_UNITS: ReadonlySet<string> = new Set([
  's',
  'sec',
  'secs',
  'second',
  'seconds',
]);

const isSecondsUnit = (unit: string): boolean =>
  SECONDS_UNITS.has(unit.trim().toLowerCase());

const withoutZeros = (days: Record<string, number>): Record<string, number> =>
  Object.fromEntries(Object.entries(days).filter(([, value]) => value !== 0));

/**
 * The stored daily values a number or its change is read from. A zero in a
 * category measured in seconds is a day without a reading, not a time of 0:00.
 */
function dailyValuesOf(
  source: CustomReportDataSource,
  data: CustomReportDataResponse
): Record<string, number> | undefined {
  if (source.kind === 'metric') return data.metrics[source.metric];
  const category = data.categories?.[source.categoryId];
  return category && isSecondsUnit(category.unit)
    ? withoutZeros(category.days)
    : category?.days;
}

/** One displayed value of a source, split into the figure and its unit. */
function describe(
  source: CustomReportSeries['source'],
  value: number,
  unit: string,
  { units }: Pick<WidgetReportContext, 'units'>
): { text: string; unitText: string } {
  if (source.kind === 'metric') {
    if (source.metric === 'bedtime') {
      return { text: bedtimeClock(value), unitText: '' };
    }
    if (SILENT_UNITS.has(customReportUnitLabel(source.metric, units))) {
      return { text: figureText(value), unitText: '' };
    }
  }
  if (source.kind === 'category' && isSecondsUnit(unit)) {
    return { text: formatRaceTime(value), unitText: '' };
  }
  return { text: figureText(value), unitText: unit };
}

function seriesFor(
  source: CustomReportDataSource,
  id: string,
  label: string
): CustomReportSeries {
  return {
    id,
    label,
    source,
    axis: 'left',
    chart: 'line',
    color: 0,
    smoothing: 'none',
  };
}

/**
 * Today's figure for a `report:` number, or the newest within
 * `WIDGET_STANDING_DAYS` for a measure that stands until the next one.
 * Null when there is none, so the widget draws a dash.
 */
export function buildWidgetReportValue(
  metric: WidgetMetricKey,
  data: CustomReportDataResponse,
  context: WidgetReportContext
): WidgetMetricValue | null {
  const source = isWidgetMetric(metric) ? null : widgetMetricHistory(metric);
  if (!source) return null;
  const { today, units, t } = context;
  const daily = dailyValuesOf(source, data);
  if (!daily) return null;
  const oldest = isStandingWidgetSource(source)
    ? addDays(today, -(WIDGET_STANDING_DAYS - 1))
    : today;
  const day = Object.keys(daily)
    .filter((d) => d >= oldest && d <= today && Number.isFinite(daily[d]))
    .sort()
    .pop();
  const stored = day === undefined ? undefined : daily[day];
  if (stored === undefined) return null;

  let value =
    source.kind === 'metric'
      ? customReportDisplayValue(source.metric, stored, units)
      : stored;
  let unit =
    customReportUnitsById(
      { bucket: 'day', series: [seriesFor(source, 'n', 'n')] },
      units,
      t,
      data.categories
    ).n ?? '';
  if (source.kind === 'metric' && source.metric === 'water') {
    ({ value, unit } = inWaterUnit(value, context.waterUnit, t));
  }
  return { value, unit: 'text', ...describe(source, value, unit, context) };
}

/**
 * How much a number moved against the week or month before, or null when it has
 * no history or too little of it.
 */
export function buildWidgetChange(
  metric: WidgetMetricKey,
  period: WidgetChangePeriod,
  data: CustomReportDataResponse,
  context: WidgetReportContext
): WidgetChange | null {
  const source = widgetMetricHistory(metric);
  if (!source) return null;
  const { today, units, t } = context;
  const daily = dailyValuesOf(source, data);
  if (!daily) return null;
  const values = widgetChangeValues(
    daily,
    today,
    period,
    isStandingWidgetSource(source)
  );
  if (!values) return null;

  const shown = (value: number) =>
    source.kind === 'metric'
      ? customReportDisplayValue(source.metric, value, units)
      : value;
  let difference = shown(values.current) - shown(values.previous);
  let unit =
    customReportUnitsById(
      { bucket: 'day', series: [seriesFor(source, 'n', 'n')] },
      units,
      t,
      data.categories
    ).n ?? '';
  if (source.kind === 'metric' && source.metric === 'water') {
    ({ value: difference, unit } = inWaterUnit(
      difference,
      context.waterUnit,
      t
    ));
  }
  const size = Math.abs(difference);
  // A later bedtime is a number of minutes, not a time of day.
  const describeSize = (value: number) =>
    source.kind === 'metric' && source.metric === 'bedtime'
      ? {
          text: figureText(value),
          unitText: t('widgets.units.min', { defaultValue: 'min' }),
        }
      : describe(source, value, unit, context);
  const { text, unitText } = describeSize(size);
  const direction =
    text === describeSize(0).text ? 'same' : difference > 0 ? 'up' : 'down';
  return { direction, text, unitText };
}

/** Water is stored in ml; a widget shows it as the rest of the app does. */
function inWaterUnit(
  ml: number,
  waterUnit: string | undefined,
  t: TFunction
): { value: number; unit: string } {
  if (waterUnit === 'oz') {
    return {
      value: volumeFromMl(ml, 'oz'),
      unit: t('widgets.units.oz', { defaultValue: 'oz' }),
    };
  }
  if (waterUnit === 'liter') {
    return {
      value: volumeFromMl(ml, 'liter'),
      unit: t('widgets.units.liter', { defaultValue: 'L' }),
    };
  }
  return { value: ml, unit: t('widgets.units.ml', { defaultValue: 'ml' }) };
}

/** The daily values inside a window, so smoothing and buckets match the app's chart of it. */
function windowed<T extends string>(
  daily: Partial<Record<T, Record<string, number>>>,
  startDate: string,
  endDate: string
): Partial<Record<T, Record<string, number>>> {
  const out: Partial<Record<T, Record<string, number>>> = {};
  for (const key of Object.keys(daily) as T[]) {
    out[key] = Object.fromEntries(
      Object.entries(daily[key] ?? {}).filter(
        ([day]) => day >= startDate && day <= endDate
      )
    );
  }
  return out;
}

const round3 = (n: number): number =>
  Math.round(Math.max(0, Math.min(1, n)) * 1000) / 1000;

interface PlottedSeries {
  series: CustomReportSeries;
  color: string;
  /** Series that share a scale have the same group. */
  scale: string;
  unit: string;
  /** The goal line, in the unit the series is shown in. */
  goal?: number;
  change?: WidgetChange | null;
}

function plot(
  plotted: readonly PlottedSeries[],
  rows: readonly CustomReportRow[],
  bucket: CustomReportConfig['bucket'],
  startDate: string,
  endDate: string,
  context: WidgetReportContext
): WidgetChartSeries[] {
  const firstRow = rows[0]?.date;
  if (firstRow === undefined) return [];
  // The whole window, so two recent points do not stretch across the chart.
  const from = bucketStartOf(startDate, bucket, context.firstDayOfWeek);
  const to = bucketStartOf(endDate, bucket, context.firstDayOfWeek);
  const span = daysBetween(from, to);
  const xOf = (day: string) =>
    span > 0 ? round3(daysBetween(from, day) / span) : 0.5;

  const trends = new Map(
    plotted
      .filter(({ series }) => series.trend)
      .map(({ series }) => [
        series.id,
        customReportTrend(rows, series.id, bucket),
      ])
  );
  const domains = new Map<string, [number, number]>();
  for (const { scale } of plotted) {
    if (domains.has(scale)) continue;
    const sharing = plotted.filter((p) => p.scale === scale);
    const values = sharing.flatMap(({ series }) => [
      ...rows.map((row) => row.values[series.id]),
      ...Object.values(trends.get(series.id)?.fitted ?? {}),
    ]);
    // Only the goals of series that have something to draw beside them.
    values.push(
      ...sharing.map(({ series, goal }) =>
        rows.some((row) => typeof row.values[series.id] === 'number')
          ? (goal ?? null)
          : null
      )
    );
    domains.set(
      scale,
      customReportAxisDomain(
        values.filter(
          (v): v is number => typeof v === 'number' && Number.isFinite(v)
        ),
        sharing.some(
          ({ series }) => series.chart === 'bar' || series.chart === 'area'
        )
      )
    );
  }

  return plotted.flatMap(({ series, color, scale, unit, goal, change }) => {
    const stats = customReportSeriesStats(rows, series.id);
    if (!stats) return [];
    const [low, high] = domains.get(scale) ?? [0, 1];
    const yOf = (value: number) => round3((value - low) / (high - low));
    const points = (
      valueOf: (row: CustomReportRow) => number | null | undefined
    ) =>
      rows.flatMap((row): WidgetChartPoint[] => {
        const value = valueOf(row);
        return typeof value === 'number' && Number.isFinite(value)
          ? [[xOf(row.date), yOf(value)]]
          : [];
      });
    const fitted = trends.get(series.id)?.fitted;
    const line = fitted ? points((row) => fitted[row.date]) : [];
    const first = line[0];
    const last = line[line.length - 1];
    const latest = describe(series.source, stats.last, unit, context);
    // No training load is a rest day, which "0 points" does not say.
    const isRest =
      series.source.kind === 'metric' &&
      series.source.metric === 'trainingLoad' &&
      stats.last === 0;
    const figure = isRest
      ? {
          text: context.t('widgets.rest', { defaultValue: 'Rest' }),
          unitText: '',
        }
      : latest;
    const lowest = describe(series.source, stats.min, unit, context).text;
    const highest = describe(series.source, stats.max, unit, context).text;
    return [
      {
        label: series.label,
        color,
        type: series.chart,
        points: points((row) => row.values[series.id]),
        baseline: yOf(0),
        // A straight line needs only its ends.
        ...(first && last ? { trend: [first, last] } : {}),
        ...(goal !== undefined ? { goal: yOf(goal) } : {}),
        ...(change ? { change } : {}),
        latest: joinUnit(figure.text, figure.unitText),
        figure,
        ...(lowest !== highest
          ? {
              extent: context.t('widgets.chartExtent', {
                defaultValue: 'Low {{low}} · High {{high}}',
                low: lowest,
                high: highest,
              }),
            }
          : {}),
      },
    ];
  });
}

/**
 * The chart of one layout: a saved custom report as the app draws it, or the
 * layout's own numbers with one scale per unit. Null when the layout is not a
 * chart, or its saved report has been deleted.
 */
export function buildWidgetChart(
  layout: WidgetLayout,
  reports: readonly CustomReportResponse[],
  data: CustomReportDataResponse,
  context: WidgetReportContext
): WidgetChart | null {
  if (layout.style !== 'chart') return null;
  const days = layout.chart?.days ?? 30;
  const endDate = context.today;
  const startDate = addDays(endDate, -(days - 1));
  const { units, firstDayOfWeek, t } = context;

  const range = t('widgets.editor.chartDays', {
    defaultValue_one: '{{count}} day',
    defaultValue_other: '{{count}} days',
    defaultValue: '{{count}} days',
    count: days,
  });

  const report = reportOf(layout, reports);
  if (layout.chart?.reportId && !report) return null;

  /** A daily goal means nothing against a week's total, so only day charts get one. */
  const goalOf = (source: CustomReportSeries['source']): number | undefined => {
    if (!layout.chart?.goal || source.kind !== 'metric') return undefined;
    const goal = context.goals?.[source.metric];
    return goal !== undefined && goal > 0
      ? customReportDisplayValue(source.metric, goal, units)
      : undefined;
  };

  const metrics = windowed(data.metrics, startDate, endDate);
  // A zero in one of the person's own measures is a day without a reading, so it
  // is dropped before the points, scale, trend and latest value are worked out.
  // Metrics keep theirs: no training load is a rest day.
  const categories = Object.fromEntries(
    Object.entries(data.categories ?? {}).map(([id, category]) => [
      id,
      {
        unit: category.unit,
        days: withoutZeros(
          windowed({ days: category.days }, startDate, endDate).days ?? {}
        ),
      },
    ])
  );

  if (report) {
    const { config } = report;
    const unitById = customReportUnitsById(config, units, t, categories);
    const rows = buildCustomReportRows(config, metrics, {
      firstDayOfWeek,
      units,
      categories,
    });
    return {
      days,
      range,
      link: WIDGET_CUSTOM_CHARTS_LINK_PATH,
      series: plot(
        config.series.map((series) => ({
          series,
          color: customReportSeriesColor(series.color),
          scale: series.axis,
          unit: unitById[series.id] ?? '',
          goal: config.bucket === 'day' ? goalOf(series.source) : undefined,
        })),
        rows,
        config.bucket,
        startDate,
        endDate,
        context
      ),
    };
  }

  const accents = widgetMetricAccents(layout.accent, layout.metrics);
  const chosen = layout.metrics.flatMap((m, i) => {
    const source = widgetMetricHistory(m.metric);
    if (!source) return [];
    const series: CustomReportSeries = {
      ...seriesFor(
        source,
        `n${i}`,
        m.label || context.labelOf(m.metric, m.name)
      ),
      chart: layout.chart?.type ?? 'line',
      trend: layout.chart?.trend ?? false,
    };
    const change = layout.change
      ? buildWidgetChange(m.metric, layout.change, data, context)
      : null;
    const goal = goalOf(source);
    const isWater = source.kind === 'metric' && source.metric === 'water';
    return [
      {
        series,
        color: accents[i] ?? layout.accent,
        change,
        goal:
          goal !== undefined && isWater
            ? inWaterUnit(goal, context.waterUnit, t).value
            : goal,
      },
    ];
  });
  const config = {
    version: 1 as const,
    bucket: 'day' as const,
    series: chosen.map((c) => c.series),
  };
  const unitById = customReportUnitsById(config, units, t, categories);
  const rows = buildCustomReportRows(config, metrics, {
    firstDayOfWeek,
    units,
    categories,
  });
  for (const { series } of chosen) {
    if (series.source.kind !== 'metric' || series.source.metric !== 'water') {
      continue;
    }
    unitById[series.id] = inWaterUnit(0, context.waterUnit, t).unit;
    for (const row of rows) {
      const ml = row.values[series.id];
      if (typeof ml === 'number') {
        row.values[series.id] = inWaterUnit(ml, context.waterUnit, t).value;
      }
    }
  }
  const firstMetric = layout.metrics[0]?.metric;
  return {
    days,
    range,
    link: firstMetric
      ? widgetMetricLinkPath(firstMetric)
      : WIDGET_CUSTOM_CHARTS_LINK_PATH,
    series: plot(
      chosen.map(({ series, color, goal, change }) => {
        const unit = unitById[series.id] ?? '';
        return { series, color, scale: unit || series.id, unit, goal, change };
      }),
      rows,
      'day',
      startDate,
      endDate,
      context
    ),
  };
}
