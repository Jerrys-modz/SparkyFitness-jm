import { useCallback, useMemo } from 'react';
import { useQueries, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  isWidgetMetric,
  toWeekStart,
  widgetChangeKey,
  widgetDrawnParts,
  type CustomReportDataResponse,
  type CustomReportMetricKey,
  type WidgetChange,
  type WidgetChart,
  type WidgetMetricKey,
  type WidgetMetricValue,
} from '@workspace/shared';

import { fetchCustomReportData } from '../services/api/customReportsApi';
import {
  buildWidgetChange,
  buildWidgetChart,
  buildWidgetReportValue,
  widgetReportNeeds,
  widgetsUseSavedReport,
  type WidgetGoals,
} from '../services/widgetReportData';
import { useWidgetLayoutStore } from '../stores/widgetLayoutStore';
import { addDays } from '../utils/dateUtils';
import { widgetMetricLabels, widgetMetricName } from '../utils/widgetBuilder';
import { normalizeWeightUnit } from '../utils/workoutSession';
import { customReportDataQueryKey } from './queryKeys';
import { useCustomReportList } from './useCustomReports';
import { useEnergyUnit } from './useEnergyUnit';
import { usePreferences } from './usePreferences';
import { useRefetchOnFocus } from './useRefetchOnFocus';

/** The most metrics, and the most categories, one data request may name. */
const METRICS_PER_REQUEST = 12;
const CATEGORIES_PER_REQUEST = 6;

export interface WidgetReportFigures {
  /** `report:` numbers by metric key. One with no value is left out. */
  values: Record<string, WidgetMetricValue>;
  /** Charts by layout id, or by section (`widgetDrawnParts`). */
  charts: Record<string, WidgetChart>;
  /** How numbers moved, by `widgetChangeKey`. */
  changes: Record<string, WidgetChange>;
}

const NOTHING: WidgetReportFigures = { values: {}, charts: {}, changes: {} };

interface DataRequest {
  metrics: CustomReportMetricKey[];
  categories: string[];
}

function dataRequests(
  metrics: readonly CustomReportMetricKey[],
  categories: readonly string[]
): DataRequest[] {
  const count = Math.max(
    Math.ceil(metrics.length / METRICS_PER_REQUEST),
    Math.ceil(categories.length / CATEGORIES_PER_REQUEST)
  );
  return Array.from({ length: count }, (_, i) => ({
    metrics: metrics.slice(
      i * METRICS_PER_REQUEST,
      (i + 1) * METRICS_PER_REQUEST
    ),
    categories: categories.slice(
      i * CATEGORIES_PER_REQUEST,
      (i + 1) * CATEGORIES_PER_REQUEST
    ),
  }));
}

/** Everything read as one answer, or null until all of it has been. */
const combineData = (
  results: { data: CustomReportDataResponse | undefined }[]
): CustomReportDataResponse | null => {
  const answers = results.map((r) => r.data);
  if (answers.length === 0 || answers.some((a) => a === undefined)) return null;
  const metrics: CustomReportDataResponse['metrics'] = {};
  const categories: NonNullable<CustomReportDataResponse['categories']> = {};
  for (const answer of answers) {
    Object.assign(metrics, answer?.metrics);
    Object.assign(categories, answer?.categories);
  }
  return { metrics, categories };
};

/**
 * The custom report figures saved widgets show: `report:` numbers and charts.
 * Requests nothing until a saved widget needs one of them.
 */
export function useWidgetReportData({
  date,
  enabled,
  waterUnit,
  goals,
}: {
  date: string | undefined;
  enabled: boolean;
  waterUnit?: string;
  goals?: WidgetGoals;
}): WidgetReportFigures {
  const { t } = useTranslation();
  const saved = useWidgetLayoutStore((state) => state.layouts);
  const layouts = useMemo(() => saved.flatMap(widgetDrawnParts), [saved]);
  const { preferences } = usePreferences();
  const energyUnit = useEnergyUnit();
  const weightUnit = normalizeWeightUnit(preferences?.default_weight_unit);
  const firstDayOfWeek = toWeekStart(preferences?.first_day_of_week);
  const { reports } = useCustomReportList({
    enabled: enabled && widgetsUseSavedReport(layouts),
  });

  const needs = useMemo(
    () => widgetReportNeeds(layouts, reports),
    [layouts, reports]
  );
  const wanted = enabled && !!date && needs.days > 0;
  const queries = useMemo(() => {
    if (!wanted || !date) return [];
    const startDate = addDays(date, -(needs.days - 1));
    return dataRequests(needs.metrics, needs.categories).map((request) => ({
      queryKey: customReportDataQueryKey(
        [...request.metrics, ...request.categories],
        startDate,
        date
      ),
      queryFn: () =>
        fetchCustomReportData(
          request.metrics,
          startDate,
          date,
          request.categories
        ),
    }));
  }, [wanted, date, needs]);
  const data = useQueries({ queries, combine: combineData });

  const queryClient = useQueryClient();
  const refetch = useCallback(() => {
    for (const { queryKey } of queries) {
      void queryClient.refetchQueries({ queryKey });
    }
  }, [queryClient, queries]);
  useRefetchOnFocus(refetch, wanted);

  return useMemo(() => {
    if (!data || !date) return NOTHING;
    const labels = widgetMetricLabels(t);
    const context = {
      today: date,
      units: { energyUnit, weightUnit },
      waterUnit,
      firstDayOfWeek,
      labelOf: (metric: WidgetMetricKey, name?: string) =>
        widgetMetricName({ metric, name }, labels),
      goals,
      t,
    };
    const figures: WidgetReportFigures = {
      values: {},
      charts: {},
      changes: {},
    };
    for (const layout of layouts) {
      for (const { metric } of layout.metrics) {
        if (isWidgetMetric(metric) || figures.values[metric]) continue;
        const value = buildWidgetReportValue(metric, data, context);
        if (value) figures.values[metric] = value;
      }
      if (layout.change) {
        for (const { metric } of layout.metrics) {
          const key = widgetChangeKey(layout.change, metric);
          if (figures.changes[key]) continue;
          const change = buildWidgetChange(
            metric,
            layout.change,
            data,
            context
          );
          if (change) figures.changes[key] = change;
        }
      }
      const chart = buildWidgetChart(layout, reports, data, context);
      if (chart) figures.charts[layout.id] = chart;
    }
    return figures;
  }, [
    data,
    date,
    layouts,
    reports,
    energyUnit,
    weightUnit,
    waterUnit,
    firstDayOfWeek,
    goals,
    t,
  ]);
}
