import type { DailyHealthMetrics } from '../schemas/database/DailyHealthMetrics.zod.ts';
import type {
  HealthMetric,
  HealthMetricSamples,
} from '../schemas/database/HealthMetricSamples.zod.ts';

/**
 * The Body Battery and stress card (web Diary, mobile Dashboard): one chart with
 * the Body Battery line over the day's stress bars. Both apps read the day's
 * stored readings and daily totals and draw what `buildBodyBatteryStressDay`
 * returns; neither works out a level, a band or a duration itself.
 */

export type BodyBatteryLevel = 'low' | 'moderate' | 'good' | 'excellent';

/** The words for a Body Battery value, 0 to 100. */
export function bodyBatteryLevel(value: number): BodyBatteryLevel {
  if (value <= 25) return 'low';
  if (value <= 50) return 'moderate';
  if (value <= 75) return 'good';
  return 'excellent';
}

/** Calmest first, the order both apps list and stack them in. */
export const STRESS_BANDS = ['rest', 'low', 'medium', 'high'] as const;
export type StressBand = (typeof STRESS_BANDS)[number];

/** Garmin's bands: rest to 25, low to 50, medium to 75, high above. */
export function stressBand(level: number): StressBand {
  if (level <= 25) return 'rest';
  if (level <= 50) return 'low';
  if (level <= 75) return 'medium';
  return 'high';
}

/** One stretch of the day; a value is null where the watch has no reading. */
export interface BodyBatteryStressPoint {
  startMs: number;
  bodyBattery: number | null;
  stress: number | null;
}

interface BodyBatteryDay {
  source: string;
  /** The day's last reading; null when only the daily totals were sent. */
  latest: { value: number; atMs: number } | null;
  highest: number | null;
  lowest: number | null;
  charged: number | null;
  drained: number | null;
}

interface StressDay {
  source: string;
  average: number;
  highest: number | null;
  /** Seconds in each band; null when there are no readings to add up. */
  bandSeconds: Record<StressBand, number> | null;
}

export interface BodyBatteryStressDay {
  bodyBattery: BodyBatteryDay | null;
  stress: StressDay | null;
  /** Midnight to midnight; empty when there are no readings to chart. */
  points: BodyBatteryStressPoint[];
}

/** The calendar day on screen and the instants it starts and ends at. */
export interface LevelDayWindow {
  day: string;
  startMs: number;
  endMs: number;
}

interface LevelReading {
  ms: number;
  level: number;
}

const BUCKET_MS = 15 * 60_000;
/** A reading never stands for longer than this, whatever the usual spacing. */
const MAX_READING_MS = 15 * 60_000;
const DEFAULT_SPACING_MS = 3 * 60_000;

const isLevel = (value: unknown): value is number =>
  typeof value === 'number' && value >= 0 && value <= 100;

const levelOrNull = (value: unknown): number | null =>
  isLevel(value) ? value : null;

const dayOf = (value: unknown): string => String(value ?? '').slice(0, 10);

/**
 * The day's readings from the one source that has the most, oldest first. Two
 * devices' levels are on their own scales, so they are never mixed.
 */
function dayReadings(
  rows: readonly HealthMetricSamples[] | null | undefined,
  metric: HealthMetric,
  day: string
): { source: string; readings: LevelReading[] } | null {
  const bySource = new Map<string, LevelReading[]>();
  for (const row of rows ?? []) {
    if (row.metric !== metric || dayOf(row.entry_date) !== day) continue;
    const readings = bySource.get(row.source_provider) ?? [];
    for (const sample of row.samples ?? []) {
      const { t, level } = sample as { t?: unknown; level?: unknown };
      if (typeof t !== 'string' || !isLevel(level)) continue;
      const ms = Date.parse(t);
      if (Number.isFinite(ms)) readings.push({ ms, level });
    }
    bySource.set(row.source_provider, readings);
  }
  let best: { source: string; readings: LevelReading[] } | null = null;
  for (const [source, readings] of bySource) {
    if (readings.length > (best?.readings.length ?? 0)) {
      best = { source, readings };
    }
  }
  best?.readings.sort((a, b) => a.ms - b.ms);
  return best;
}

/** The daily totals of `source`, or of any source holding a value without one. */
function dailyRow(
  metrics: readonly DailyHealthMetrics[] | null | undefined,
  day: string,
  source: string | undefined,
  hasValue: (row: DailyHealthMetrics) => boolean
): DailyHealthMetrics | undefined {
  return (metrics ?? []).find(
    (row) =>
      dayOf(row.entry_date) === day &&
      (source === undefined || row.source_provider === source) &&
      hasValue(row)
  );
}

/** The average level of each quarter hour of the day. */
function bucketLevels(
  readings: readonly LevelReading[],
  { startMs, endMs }: LevelDayWindow
): (number | null)[] {
  // From the window, not a fixed 96: a clock-change day is 23 or 25 hours.
  const count = Math.max(0, Math.ceil((endMs - startMs) / BUCKET_MS));
  const sums = Array.from({ length: count }, () => ({ total: 0, n: 0 }));
  for (const { ms, level } of readings) {
    const bucket = sums[Math.floor((ms - startMs) / BUCKET_MS)];
    if (!bucket) continue;
    bucket.total += level;
    bucket.n += 1;
  }
  return sums.map(({ total, n }) => (n > 0 ? Math.round(total / n) : null));
}

/**
 * Each reading stands until the next one. Where the watch stopped measuring (a
 * workout, off the wrist) it stands for the day's usual spacing only, so the
 * gap is not counted as stress or rest.
 */
function secondsInBands(
  readings: readonly LevelReading[]
): Record<StressBand, number> {
  const gaps = readings
    .slice(1)
    .map((reading, index) => reading.ms - (readings[index]?.ms ?? 0))
    .filter((gap) => gap > 0)
    .sort((a, b) => a - b);
  const spacing = Math.min(
    gaps[Math.floor(gaps.length / 2)] ?? DEFAULT_SPACING_MS,
    MAX_READING_MS
  );
  const seconds: Record<StressBand, number> = {
    rest: 0,
    low: 0,
    medium: 0,
    high: 0,
  };
  readings.forEach(({ ms, level }, index) => {
    const next = readings[index + 1];
    const gap = next ? next.ms - ms : spacing;
    seconds[stressBand(level)] +=
      Math.min(gap, gap > spacing * 2 ? spacing : gap) / 1000;
  });
  return seconds;
}

type DaySeries = ReturnType<typeof dayReadings>;

function bodyBatteryOf(
  found: DaySeries,
  metrics: readonly DailyHealthMetrics[] | null | undefined,
  day: string
): BodyBatteryDay | null {
  const daily = dailyRow(
    metrics,
    day,
    found?.source,
    (row) => levelOrNull(row.body_battery_highest) !== null
  );
  const source = found?.source ?? daily?.source_provider;
  if (source === undefined) return null;

  const readings = found?.readings ?? [];
  const levels = readings.map((reading) => reading.level);
  const last = readings[readings.length - 1];
  return {
    source,
    latest: last ? { value: last.level, atMs: last.ms } : null,
    highest:
      levelOrNull(daily?.body_battery_highest) ??
      (levels.length > 0 ? Math.max(...levels) : null),
    lowest:
      levelOrNull(daily?.body_battery_lowest) ??
      (levels.length > 0 ? Math.min(...levels) : null),
    charged: daily?.body_battery_charged ?? null,
    drained: daily?.body_battery_drained ?? null,
  };
}

function stressOf(
  found: DaySeries,
  metrics: readonly DailyHealthMetrics[] | null | undefined,
  day: string
): StressDay | null {
  const daily = dailyRow(
    metrics,
    day,
    found?.source,
    (row) => levelOrNull(row.avg_stress_level) !== null
  );
  const source = found?.source ?? daily?.source_provider;
  const levels = (found?.readings ?? []).map((reading) => reading.level);
  const average =
    levelOrNull(daily?.avg_stress_level) ??
    (levels.length > 0
      ? Math.round(
          levels.reduce((sum, level) => sum + level, 0) / levels.length
        )
      : null);
  if (source === undefined || average === null) return null;

  return {
    source,
    average,
    highest:
      levelOrNull(daily?.max_stress_level) ??
      (levels.length > 0 ? Math.max(...levels) : null),
    bandSeconds: found ? secondsInBands(found.readings) : null,
  };
}

/** The day's Body Battery and stress, or null when no source reported either. */
export function buildBodyBatteryStressDay(
  input: {
    bodyBatteryRows: readonly HealthMetricSamples[] | null | undefined;
    stressRows: readonly HealthMetricSamples[] | null | undefined;
    metrics: readonly DailyHealthMetrics[] | null | undefined;
  },
  window: LevelDayWindow
): BodyBatteryStressDay | null {
  const batterySeries = dayReadings(
    input.bodyBatteryRows,
    'body_battery',
    window.day
  );
  const stressSeries = dayReadings(input.stressRows, 'stress', window.day);
  const bodyBattery = bodyBatteryOf(batterySeries, input.metrics, window.day);
  const stress = stressOf(stressSeries, input.metrics, window.day);
  if (!bodyBattery && !stress) return null;

  const battery = bucketLevels(batterySeries?.readings ?? [], window);
  const stressLevels = bucketLevels(stressSeries?.readings ?? [], window);
  const hasPoint = [...battery, ...stressLevels].some((v) => v !== null);
  return {
    bodyBattery,
    stress,
    points: hasPoint
      ? battery.map((value, index) => ({
          startMs: window.startMs + index * BUCKET_MS,
          bodyBattery: value,
          stress: stressLevels[index] ?? null,
        }))
      : [],
  };
}
