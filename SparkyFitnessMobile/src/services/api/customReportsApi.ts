import {
  customReportDataResponseSchema,
  customReportResponseSchema,
  type CustomReportDataResponse,
  type CustomReportMetricKey,
  type CustomReportResponse,
  type SaveCustomReportBody,
} from '@workspace/shared';
import { apiFetch } from './apiClient';
import { addLog } from '../LogService';
import { putCacheRows } from '../../offline/cacheStore';
import {
  CACHE_COLLECTIONS,
  SINGLE_DOCUMENT_KEY,
} from '../../offline/collections';
import { readSavedSingle } from '../../offline/foodLibrary';
import { withOfflineFallback } from '../../offline/withOfflineFallback';

const SERVICE = 'Custom Reports API';

/**
 * Keeps the reports that still read. One a later version changed (a metric it dropped,
 * say) is left out so it cannot fail the whole list, as on the web.
 */
export function parseCustomReports(raw: unknown): CustomReportResponse[] {
  const items: unknown[] =
    typeof raw === 'object' &&
    raw !== null &&
    'reports' in raw &&
    Array.isArray(raw.reports)
      ? raw.reports
      : [];
  const reports: CustomReportResponse[] = [];
  for (const item of items) {
    const parsed = customReportResponseSchema.safeParse(item);
    if (parsed.success) reports.push(parsed.data);
    else
      addLog('Skipped a saved custom report that no longer reads', 'WARNING');
  }
  return reports;
}

/**
 * The person's saved reports, which are built on the web. With no connection the copy
 * the phone kept from the last answer is used (#1983).
 */
export const fetchCustomReports = (): Promise<CustomReportResponse[]> =>
  withOfflineFallback<CustomReportResponse[]>({
    fetch: async () =>
      parseCustomReports(
        await apiFetch<unknown>({
          endpoint: '/api/v2/custom-reports',
          serviceName: SERVICE,
          operation: 'fetch custom reports',
        })
      ),
    store: (db, serverConfigId, reports) =>
      putCacheRows(db, serverConfigId, CACHE_COLLECTIONS.customReports, [
        { key: SINGLE_DOCUMENT_KEY, payload: reports },
      ]),
    read: (db, serverConfigId) =>
      readSavedSingle<CustomReportResponse[]>(
        db,
        serverConfigId,
        CACHE_COLLECTIONS.customReports
      ),
  });

/** Each metric's stored value by day over the range (mood 10-100, energy in kcal, weights in kg). */
export async function fetchCustomReportData(
  metrics: readonly CustomReportMetricKey[],
  startDate: string,
  endDate: string
): Promise<CustomReportDataResponse> {
  const search = [
    `metrics=${encodeURIComponent(metrics.join(','))}`,
    `startDate=${startDate}`,
    `endDate=${endDate}`,
  ].join('&');
  const raw = await apiFetch<unknown>({
    endpoint: `/api/v2/custom-reports/data?${search}`,
    serviceName: SERVICE,
    operation: 'fetch custom report data',
  });
  return customReportDataResponseSchema.parse(raw);
}

/**
 * Saves a new report, or replaces the one `id` names (POST, or PUT with the whole
 * definition). Needs a connection: it is not queued in the offline outbox.
 */
export async function saveCustomReport(
  body: SaveCustomReportBody,
  id?: string
): Promise<CustomReportResponse> {
  const raw = await apiFetch<unknown>({
    endpoint: id
      ? `/api/v2/custom-reports/${encodeURIComponent(id)}`
      : '/api/v2/custom-reports',
    serviceName: SERVICE,
    operation: id ? 'update custom report' : 'create custom report',
    method: id ? 'PUT' : 'POST',
    body,
  });
  return customReportResponseSchema.parse(raw);
}

export const deleteCustomReport = (id: string): Promise<void> =>
  apiFetch<void>({
    endpoint: `/api/v2/custom-reports/${encodeURIComponent(id)}`,
    serviceName: SERVICE,
    operation: 'delete custom report',
    method: 'DELETE',
  });
