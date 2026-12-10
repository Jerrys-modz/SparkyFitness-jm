import type { SleepSeriesPoint } from '@workspace/shared';

/**
 * A device's code, worded: `POSITIVE_LONG_AND_DEEP` → "Long and deep",
 * `NO_CHANGE` → "No change". The tone prefix is dropped; the words carry it.
 */
export const wordDeviceCode = (code: string | undefined): string | null => {
  if (!code) return null;
  const words = code
    .trim()
    .replace(/^(POSITIVE|NEGATIVE|NEUTRAL)_/i, '')
    .replace(/[_\s]+/g, ' ')
    .trim()
    .toLowerCase();
  if (!words) return null;
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** The point nearest an instant, when one lies within `withinMs` of it. */
export const nearestPoint = (
  points: readonly SleepSeriesPoint[],
  ms: number,
  withinMs: number
): { index: number; point: SleepSeriesPoint } | null => {
  let best: { index: number; point: SleepSeriesPoint } | null = null;
  let bestGap = Infinity;
  points.forEach((point, index) => {
    const gap = Math.abs(Date.parse(point.t) - ms);
    if (gap < bestGap) {
      bestGap = gap;
      best = { index, point };
    }
  });
  return bestGap <= withinMs ? best : null;
};

/** The average of a series' values, or null without any. */
export const seriesAverage = (
  points: readonly SleepSeriesPoint[]
): number | null => {
  const values = points
    .map((p) => p.v)
    .filter((v): v is number => typeof v === 'number');
  if (values.length === 0) return null;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
};
