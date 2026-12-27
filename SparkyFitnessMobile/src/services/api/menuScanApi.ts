import type { MenuScanResponse } from '@workspace/shared';
import { AI_TIMEOUT_MS } from '../../utils/concurrency';
import { apiFetch } from './apiClient';
import { ApiError } from './errors';

export interface MenuScanImage {
  image: string;
  mime_type: string;
}

/** Ranks the dishes on a photographed menu. Saves nothing. */
export function scanMenu(input: {
  images: MenuScanImage[];
  date: string;
  signal?: AbortSignal;
}): Promise<MenuScanResponse> {
  return apiFetch<MenuScanResponse>({
    endpoint: '/api/foods/scan-menu',
    serviceName: 'Menu Scan',
    operation: 'scan menu',
    method: 'POST',
    body: { images: input.images, date: input.date },
    timeoutMs: AI_TIMEOUT_MS,
    signal: input.signal,
  });
}

/** The server's reason for a failed scan, such as `NO_AI_CONFIGURED`. */
export function menuScanErrorCode(error: unknown): string | null {
  if (!(error instanceof ApiError)) return null;
  if (error.statusCode === 413) return 'IMAGE_TOO_LARGE';
  try {
    const parsed: unknown = JSON.parse(error.body ?? '');
    const code = (parsed as { code?: unknown } | null)?.code;
    return typeof code === 'string' ? code : null;
  } catch {
    return null;
  }
}
