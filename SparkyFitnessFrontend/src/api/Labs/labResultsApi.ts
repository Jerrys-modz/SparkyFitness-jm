import { apiCall } from '@/api/api';
import type {
  CreateLabResultBody,
  DeleteLabImportsResponse,
  DeleteMarkerResultsResponse,
  ImportLabReportBody,
  ImportLabReportResponse,
  LabMarkerAliasResponse,
  LabMarkerNameResponse,
  LabMarkerRef,
  LabMarkerResponse,
  LabReportScanResponse,
  LabResultResponse,
  MergeLabMarkersBody,
  MergeLabMarkersResponse,
  UpdateLabMarkerBody,
  UpdateLabResultBody,
} from '@workspace/shared';

/** The most results one history request returns (the newest ones). */
export const LAB_HISTORY_LIMIT = 5000;

export interface LabHistoryQuery {
  markerKey?: string;
  markerId?: string;
  limit?: number;
}

export const listLabMarkers = (): Promise<LabMarkerResponse[]> =>
  apiCall('/v2/lab-results/markers', { method: 'GET' });

/** The newest result of every marker. */
export const listLatestLabResults = (): Promise<LabResultResponse[]> =>
  apiCall('/v2/lab-results/latest', { method: 'GET' });

export const listLabResults = (
  query: LabHistoryQuery
): Promise<LabResultResponse[]> =>
  apiCall('/v2/lab-results/entries', { method: 'GET', params: query });

export const createLabResult = (
  body: CreateLabResultBody
): Promise<LabResultResponse> =>
  apiCall('/v2/lab-results/entries', { method: 'POST', body });

export const updateLabResult = (
  id: string,
  body: UpdateLabResultBody
): Promise<LabResultResponse> =>
  apiCall(`/v2/lab-results/entries/${id}`, { method: 'PUT', body });

export const deleteLabResult = (id: string): Promise<void> =>
  apiCall(`/v2/lab-results/entries/${id}`, { method: 'DELETE' });

export const deleteLabMarker = (id: string): Promise<void> =>
  apiCall(`/v2/lab-results/markers/${id}`, { method: 'DELETE' });

export const updateLabMarker = (
  id: string,
  body: UpdateLabMarkerBody
): Promise<LabMarkerResponse> =>
  apiCall(`/v2/lab-results/markers/${id}`, {
    method: 'PUT',
    body,
    // The rename dialog shows a taken name inline.
    suppressErrorToast: true,
  });

/** Every result, newest first (up to `LAB_HISTORY_LIMIT`), for the by-date view. */
export const listAllLabResults = (): Promise<LabResultResponse[]> =>
  apiCall('/v2/lab-results/entries', {
    method: 'GET',
    params: { limit: LAB_HISTORY_LIMIT },
  });

export const mergeLabMarkers = (
  body: MergeLabMarkersBody
): Promise<MergeLabMarkersResponse> =>
  apiCall('/v2/lab-results/markers/merge', { method: 'POST', body });

export const listLabMarkerAliases = (): Promise<LabMarkerAliasResponse[]> =>
  apiCall('/v2/lab-results/markers/aliases', {
    method: 'GET',
    // Only the import uses them, and works without them.
    suppressErrorToast: true,
  });

export const listLabMarkerNames = (): Promise<LabMarkerNameResponse[]> =>
  apiCall('/v2/lab-results/markers/names', {
    method: 'GET',
    // A server older than built-in names answers 404; the catalog names stay.
    suppressErrorToast: true,
  });

export const setLabMarkerName = (
  markerKey: string,
  displayName: string
): Promise<LabMarkerNameResponse> =>
  apiCall(`/v2/lab-results/markers/names/${encodeURIComponent(markerKey)}`, {
    method: 'PUT',
    body: { display_name: displayName },
    // The rename dialog shows a taken name inline.
    suppressErrorToast: true,
  });

export const deleteLabMarkerName = (markerKey: string): Promise<void> =>
  apiCall(`/v2/lab-results/markers/names/${encodeURIComponent(markerKey)}`, {
    method: 'DELETE',
  });

/** Moves one result to another marker; its values stay as they are. */
export const moveLabResult = (
  id: string,
  to: LabMarkerRef
): Promise<LabResultResponse> =>
  apiCall(`/v2/lab-results/entries/${id}`, {
    method: 'PUT',
    body: to.marker_key
      ? { marker_key: to.marker_key }
      : { custom_marker_id: to.custom_marker_id },
  });

/** Reads a report. Nothing is saved; the rows come back for review. */
export const scanLabReport = (
  document: string,
  mimeType: string
): Promise<LabReportScanResponse> =>
  apiCall('/v2/lab-reports/scan', {
    method: 'POST',
    body: { document, mime_type: mimeType },
    // The import dialog reports a failure inline for the current report only.
    suppressErrorToast: true,
  });

export const importLabReport = (
  body: ImportLabReportBody
): Promise<ImportLabReportResponse> =>
  apiCall('/v2/lab-results/imports', { method: 'POST', body });

export const deleteLabImports = (): Promise<DeleteLabImportsResponse> =>
  apiCall('/v2/lab-results/imports', { method: 'DELETE' });

export const deleteBuiltinMarkerResults = (
  markerKey: string
): Promise<DeleteMarkerResultsResponse> =>
  apiCall('/v2/lab-results/entries', {
    method: 'DELETE',
    params: { markerKey },
  });
