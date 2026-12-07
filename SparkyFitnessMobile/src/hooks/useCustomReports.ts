import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  buildCustomReportRows,
  customReportMetricsUsed,
  toWeekStart,
  type CustomReportResponse,
  type CustomReportRow,
} from '@workspace/shared';
import {
  fetchCustomReportData,
  fetchCustomReports,
} from '../services/api/customReportsApi';
import { ApiError } from '../services/api/errors';
import { normalizeWeightUnit } from '../utils/workoutSession';
import { customReportDataQueryKey, customReportsQueryKey } from './queryKeys';
import { useEnergyUnit } from './useEnergyUnit';
import { usePreferences } from './usePreferences';
import { useRefetchOnFocus } from './useRefetchOnFocus';

const NO_REPORTS: CustomReportResponse[] = [];
const NO_ROWS: CustomReportRow[] = [];

const isNotFound = (error: unknown): boolean =>
  error instanceof ApiError && error.statusCode === 404;

/**
 * The person's saved reports. They are built on the web, so a server from before custom
 * reports (a 404) is reported as `serverTooOld` rather than as a failure.
 */
export function useCustomReportList(options: { enabled?: boolean } = {}) {
  const enabled = options.enabled ?? true;
  const query = useQuery({
    queryKey: customReportsQueryKey,
    queryFn: fetchCustomReports,
    enabled,
  });
  // The default staleTime is Infinity, so a report saved on the web shows on focus.
  useRefetchOnFocus(query.refetch, enabled);

  const serverTooOld = isNotFound(query.error);
  return {
    reports: query.data ?? NO_REPORTS,
    isLoading: query.isLoading,
    isError: query.isError && !serverTooOld,
    serverTooOld,
    refetch: query.refetch,
  };
}

interface UseCustomReportRowsOptions {
  report: CustomReportResponse | undefined;
  startDate: string;
  endDate: string;
}

/**
 * One report's table over a window: the daily values of the metrics it reads, then the
 * shared `buildCustomReportRows` (smoothing, buckets and formulas), in the account's
 * energy and weight units and first day of the week.
 */
export function useCustomReportRows({
  report,
  startDate,
  endDate,
}: UseCustomReportRowsOptions) {
  const { preferences } = usePreferences();
  const energyUnit = useEnergyUnit();
  const weightUnit = normalizeWeightUnit(preferences?.default_weight_unit);
  const firstDayOfWeek = toWeekStart(preferences?.first_day_of_week);

  const metrics = useMemo(
    () => (report ? customReportMetricsUsed(report.config) : []),
    [report]
  );
  const enabled = report !== undefined && metrics.length > 0;
  const query = useQuery({
    queryKey: customReportDataQueryKey(metrics, startDate, endDate),
    queryFn: () => fetchCustomReportData(metrics, startDate, endDate),
    enabled,
  });
  useRefetchOnFocus(query.refetch, enabled);

  const rows = useMemo(
    () =>
      report && query.data
        ? buildCustomReportRows(report.config, query.data.metrics, {
            firstDayOfWeek,
            units: { energyUnit, weightUnit },
          })
        : NO_ROWS,
    [report, query.data, firstDayOfWeek, energyUnit, weightUnit]
  );

  return {
    rows,
    units: { energyUnit, weightUnit },
    isLoading: enabled && query.isLoading,
    isError: query.isError && !isNotFound(query.error),
    serverTooOld: isNotFound(query.error),
    refetch: query.refetch,
  };
}
