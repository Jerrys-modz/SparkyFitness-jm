import type {
  EcgTrace,
  GarminRecord,
  GarminRecordKind,
  GarminRecordOf,
} from '../schemas/api/GarminRecords.api.zod.ts';

/**
 * Reading Garmin's records, for the web and the app. Ids and numbers only: each
 * app words them itself.
 */

/** Kinds logged day after day, read for a date range; the rest come whole. */
export const GARMIN_DAILY_RECORD_KINDS = [
  'heat_altitude',
  'running_tolerance',
  'running_economy',
  'jet_lag',
  'lifestyle',
] as const satisfies readonly GarminRecordKind[];

/** What a personal record's stored value counts. */
export type GarminRecordMeasure =
  'seconds' | 'metres' | 'ascent' | 'watts' | 'grams' | 'steps' | 'days';

export type GarminPersonalRecordId =
  | 'run1k'
  | 'run1mi'
  | 'run5k'
  | 'run10k'
  | 'runHalf'
  | 'runMarathon'
  | 'longestRun'
  | 'longestRide'
  | 'mostAscent'
  | 'best20MinPower'
  | 'ride40k'
  | 'stepsDay'
  | 'stepsWeek'
  | 'stepsMonth'
  | 'stepStreakLongest'
  | 'stepStreakCurrent'
  | 'longestSwim';

const PERSONAL_RECORDS: Readonly<
  Record<number, readonly [GarminPersonalRecordId, GarminRecordMeasure]>
> = {
  1: ['run1k', 'seconds'],
  2: ['run1mi', 'seconds'],
  3: ['run5k', 'seconds'],
  4: ['run10k', 'seconds'],
  5: ['runHalf', 'seconds'],
  6: ['runMarathon', 'seconds'],
  7: ['longestRun', 'metres'],
  8: ['longestRide', 'metres'],
  9: ['mostAscent', 'ascent'],
  10: ['best20MinPower', 'watts'],
  11: ['ride40k', 'seconds'],
  12: ['stepsDay', 'steps'],
  13: ['stepsWeek', 'steps'],
  14: ['stepsMonth', 'steps'],
  15: ['stepStreakLongest', 'days'],
  16: ['stepStreakCurrent', 'days'],
  17: ['longestSwim', 'metres'],
};

export interface GarminPersonalRecordInfo {
  /** Null for a type without a name of ours; show `fallback` then. */
  id: GarminPersonalRecordId | null;
  /** Null when Garmin's unit for the type is not known. */
  measure: GarminRecordMeasure | null;
  fallback: string | null;
}

/** What a personal record is about, from Garmin's type id. */
export function garminPersonalRecordInfo(
  data: GarminRecordOf<'personal_record'>['data']
): GarminPersonalRecordInfo {
  const known = PERSONAL_RECORDS[data.type_id];
  if (known) return { id: known[0], measure: known[1], fallback: null };
  const type = data.type_id;
  let measure: GarminRecordMeasure | null = null;
  // Pool swims over a set distance, then the heaviest lifts per exercise.
  if (type >= 18 && type <= 26) measure = 'seconds';
  else if ((type >= 28 && type <= 32) || (type >= 45 && type <= 51)) {
    measure = 'grams';
  }
  return {
    id: null,
    measure,
    fallback: data.label_key ? readableGarminName(data.label_key) : null,
  };
}

/**
 * A Garmin constant or field name as words: `BENCH_PRESS` and `benchPress` both
 * give "Bench press". For names Garmin sends that have no translation here.
 */
export function readableGarminName(name: string): string {
  const words = name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_.\-\s]+/g, ' ')
    .trim()
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The recordings of one kind, newest first; undated ones last. */
export function garminRecordsOfKind<K extends GarminRecordKind>(
  records: readonly GarminRecord[],
  kind: K
): GarminRecordOf<K>[] {
  return records
    .filter((record): record is GarminRecordOf<K> => record.kind === kind)
    .sort((a, b) =>
      (b.time ?? b.date ?? '').localeCompare(a.time ?? a.date ?? '')
    );
}

/** Personal records in Garmin's own order of types. */
export function garminPersonalRecords(
  records: readonly GarminRecord[]
): GarminRecordOf<'personal_record'>[] {
  return garminRecordsOfKind(records, 'personal_record').sort(
    (a, b) => a.data.type_id - b.data.type_id
  );
}

/** The durations people compare on a power curve, in seconds. */
const POWER_CURVE_MARKS = [1, 5, 15, 30, 60, 300, 600, 1200, 1800, 3600];

/** The curve's points at the usual durations, for a short list. */
export function powerCurveHighlights(
  points: GarminRecordOf<'power_curve'>['data']['points']
): GarminRecordOf<'power_curve'>['data']['points'] {
  const shown = points.filter((point) =>
    POWER_CURVE_MARKS.includes(point.seconds)
  );
  return shown.length > 0 ? shown : points.slice(0, POWER_CURVE_MARKS.length);
}

export interface LifestyleHabit {
  name: string;
  /** Days answered yes, and days answered at all. */
  yes: number;
  answered: number;
}

/** How often each logged behaviour was answered yes, most often first. */
export function lifestyleHabits(
  records: readonly GarminRecord[]
): LifestyleHabit[] {
  const habits = new Map<string, LifestyleHabit>();
  for (const { data } of garminRecordsOfKind(records, 'lifestyle')) {
    const habit = habits.get(data.name) ?? {
      name: data.name,
      yes: 0,
      answered: 0,
    };
    habit.answered += 1;
    if (data.done) habit.yes += 1;
    habits.set(data.name, habit);
  }
  return [...habits.values()].sort(
    (a, b) => b.yes - a.yes || a.name.localeCompare(b.name)
  );
}

export interface EcgStrip {
  /** SVG path of this part of the trace. */
  path: string;
  /** Where the strip starts, in seconds. */
  startSeconds: number;
}

/** Seconds of trace on one line, as ECG print-outs have. */
const ECG_STRIP_SECONDS = 10;
/** Standard paper scales: 25 mm/s and 10 mm/mV. */
const ECG_MM_PER_SECOND = 25;
const ECG_MM_PER_MV = 10;

/**
 * An ECG as strips of equal length, one below the other, in millimetres of ECG
 * paper: draw each in a `0 0 width height` view box. Every strip has the same
 * scale and centre, so they compare.
 */
export function ecgStrips(
  trace: EcgTrace,
  stripSeconds = ECG_STRIP_SECONDS
): {
  strips: EcgStrip[];
  width: number;
  height: number;
} {
  const perStrip = Math.max(1, Math.round(trace.sample_rate * stripSeconds));
  let low = Infinity;
  let high = -Infinity;
  for (const value of trace.samples_mv) {
    if (value < low) low = value;
    if (value > high) high = value;
  }
  // At least 2 mV tall, on whole 5 mm squares.
  const middle = (low + high) / 2;
  const span = Math.max(2, (high - low) * 1.1);
  const height = Math.ceil((span * ECG_MM_PER_MV) / 5) * 5;
  const strips: EcgStrip[] = [];
  for (let start = 0; start < trace.samples_mv.length; start += perStrip) {
    const path = trace.samples_mv
      .slice(start, start + perStrip)
      .map((value, index) => {
        const x = (index / trace.sample_rate) * ECG_MM_PER_SECOND;
        const y = height / 2 - (value - middle) * ECG_MM_PER_MV;
        return `${index === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)}`;
      })
      .join('');
    strips.push({ path, startSeconds: start / trace.sample_rate });
  }
  return { strips, width: stripSeconds * ECG_MM_PER_SECOND, height };
}

export interface GarminAmountUnits {
  distance: 'km' | 'miles';
  weight: 'kg' | 'lbs';
}

export interface GarminAmount {
  value: number;
  unit: 'km' | 'mi' | 'm' | 'ft' | 'W' | 'kg' | 'lb' | null;
  /** Most decimals worth showing. */
  decimals: number;
}

const METRES_PER_FOOT = 0.3048;
const LBS_PER_KG = 2.2046226218;

/**
 * A stored amount in the person's units. Null for `seconds`, which are shown
 * as a time (`formatRaceTime`).
 */
export function garminAmount(
  value: number,
  measure: GarminRecordMeasure | null,
  units: GarminAmountUnits
): GarminAmount | null {
  const imperial = units.distance === 'miles';
  switch (measure) {
    case 'seconds':
      return null;
    case 'metres':
      return imperial
        ? { value: value / 1609.344, unit: 'mi', decimals: 2 }
        : { value: value / 1000, unit: 'km', decimals: 2 };
    case 'ascent':
      return imperial
        ? { value: value / METRES_PER_FOOT, unit: 'ft', decimals: 0 }
        : { value, unit: 'm', decimals: 0 };
    case 'watts':
      return { value, unit: 'W', decimals: 0 };
    case 'grams':
      return units.weight === 'lbs'
        ? { value: (value / 1000) * LBS_PER_KG, unit: 'lb', decimals: 1 }
        : { value: value / 1000, unit: 'kg', decimals: 1 };
    default:
      return { value, unit: null, decimals: 0 };
  }
}

/** A power curve's duration as a short label: `5s`, `20m`, `1h`. */
export function shortDuration(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) {
    const rest = seconds % 60;
    return rest === 0
      ? `${seconds / 60}m`
      : `${Math.floor(seconds / 60)}m${rest}s`;
  }
  const minutes = Math.round((seconds % 3600) / 60);
  const hours = Math.floor(seconds / 3600);
  return minutes === 0 ? `${hours}h` : `${hours}h${minutes}m`;
}

export type EcgResult = 'sinus' | 'afib' | 'inconclusive';

/** Garmin's own reading of an ECG; null for one this version does not know. */
export function ecgResult(
  classification: string | undefined
): EcgResult | null {
  if (!classification) return null;
  if (classification.startsWith('SINUS')) return 'sinus';
  if (/^(AFIB|ATRIAL_FIB)/.test(classification)) return 'afib';
  if (classification.startsWith('INCONCLUSIVE')) return 'inconclusive';
  return null;
}

/** Units of the readings in a Health Snapshot. */
export const HEALTH_SNAPSHOT_UNITS: Readonly<Record<string, string>> = {
  heart_rate: 'bpm',
  respiration: 'brpm',
  spo2: '%',
  rmssd_hrv: 'ms',
  sdrr_hrv: 'ms',
};
