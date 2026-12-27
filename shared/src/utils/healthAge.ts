/**
 * Health age: one number in years that compares a person's steps, exercise,
 * VO2 max, resting heart rate, overnight HRV, sleep and two lab results with
 * typical people. Each metric becomes a gap in years; the gaps are added to the
 * real age. It is not a measure of ageing and predicts nothing about lifespan.
 *
 * Source: Apple, "Development of Health Age"
 * (https://www.apple.com/health/pdf/Development_of_Health_Age_DEC_2026.pdf).
 * End points and zero points are Apple's printed tables; the points between
 * them and the typical values were read off Apple's charts, so they are
 * approximate. This is Sparky's own estimate, not Apple's number.
 *
 * Do not use the VO2 max norms in `vo2Max.ts` here: they come from lab
 * treadmill tests and sit well above the watch-based typical values below.
 */
import { addDays, compareDays } from './timezone.ts';
import { ageFromDateOfBirth } from './heartRateZones.ts';

export const HEALTH_AGE_METRICS = [
  'steps',
  'exercise',
  'vo2Max',
  'restingHeartRate',
  'hrv',
  'sleepScore',
  'hba1c',
  'ldl',
] as const;
export type HealthAgeMetric = (typeof HEALTH_AGE_METRICS)[number];

/** Without every one of these (and a date of birth) there is no number. */
export const HEALTH_AGE_REQUIRED_METRICS = [
  'steps',
  'exercise',
  'vo2Max',
  'restingHeartRate',
] as const satisfies readonly HealthAgeMetric[];

export const HEALTH_AGE_MIN_AGE = 18;
export const HEALTH_AGE_MAX_AGE = 80;
/** Not shown for this many days after a pregnancy ends. */
export const HEALTH_AGE_AFTER_PREGNANCY_DAYS = 84;

/** Days read back from the last day of the week, and the fewest with data. */
export const HEALTH_AGE_WINDOWS = {
  steps: { days: 60, minDays: 7 },
  exercise: { days: 60, minDays: 7 },
  vo2Max: { days: 30, minDays: 1 },
  restingHeartRate: { days: 60, minDays: 7 },
  hrv: { days: 60, minDays: 7 },
  sleepScore: { days: 60, minDays: 7 },
  hba1c: { days: 365, minDays: 1 },
  ldl: { days: 365, minDays: 1 },
} as const satisfies Record<HealthAgeMetric, { days: number; minDays: number }>;

type Curve = readonly (readonly [value: number, years: number])[];

/**
 * Value to years. VO2 max, resting heart rate and HRV are looked up by their
 * difference from the typical value for age and sex.
 */
export const HEALTH_AGE_CURVES = {
  steps: [
    [2000, 4],
    [3000, 2.3],
    [4000, 1.25],
    [6000, 0],
    [8000, -0.7],
    [10000, -1.1],
    [13000, -1.5],
  ],
  exercise: [
    [5, 2],
    [10, 1.1],
    [20, 0],
    [30, -0.6],
    [50, -1.3],
    [60, -1.5],
    [90, -2],
  ],
  vo2Max: [
    [-13, 4],
    [0, 0],
    [13, -4],
  ],
  restingHeartRate: [
    [-10, -1],
    [0, 0],
    [5, 0.7],
    [10, 1.7],
    [16, 3],
  ],
  hrv: [
    [-9, 2],
    [0, 0],
    [5, -0.55],
    [10, -0.75],
    [20, -1],
  ],
  sleepScore: [
    [60, 2.5],
    [80, 0],
    [95, -1.5],
  ],
  hba1c: [
    [5, -1],
    [5.6, 0],
    [6.5, 1.5],
    [10, 3.5],
  ],
  ldl: [
    [70, -2],
    [100, 0],
    [190, 2.5],
  ],
} as const satisfies Record<HealthAgeMetric, Curve>;

export type HealthAgeSex = 'male' | 'female';

const TYPICAL_AGES = [20, 30, 40, 50, 60, 70, 80] as const;

type TypicalMetric = 'vo2Max' | 'restingHeartRate' | 'hrv';

export const HEALTH_AGE_TYPICAL: Record<
  TypicalMetric,
  Record<HealthAgeSex, readonly number[]>
> = {
  vo2Max: {
    male: [39.5, 37.1, 34.7, 32.4, 30.0, 27.7, 25.3],
    female: [29.8, 28.7, 27.7, 26.7, 25.6, 24.6, 23.6],
  },
  restingHeartRate: {
    male: [64, 64, 64.5, 64, 62, 58.5, 58],
    female: [68, 67.5, 67.5, 66.5, 64, 62.3, 61],
  },
  hrv: {
    male: [50, 43, 37, 32, 28.5, 27.3, 28],
    female: [43.5, 39.3, 34, 30, 27.5, 25, 24],
  },
};

/** Straight lines between the points; the end value past either end. */
function interpolate(points: Curve, x: number): number {
  const first = points[0];
  if (!first) return 0;
  if (x <= first[0]) return first[1];
  for (let i = 1; i < points.length; i += 1) {
    const [x1, y1] = points[i] as readonly [number, number];
    const [x0, y0] = points[i - 1] as readonly [number, number];
    if (x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return (points[points.length - 1] as readonly [number, number])[1];
}

/** The gap in years for a value (or a difference from typical). */
export function healthAgeYears(metric: HealthAgeMetric, x: number): number {
  return interpolate(HEALTH_AGE_CURVES[metric], x);
}

/** The typical value for an age; with no sex set, the mean of both. */
export function healthAgeTypical(
  metric: TypicalMetric,
  age: number,
  sex: HealthAgeSex | null
): number {
  const forSex = (s: HealthAgeSex) =>
    interpolate(
      TYPICAL_AGES.map(
        (a, i) => [a, HEALTH_AGE_TYPICAL[metric][s][i] as number] as const
      ),
      age
    );
  return sex ? forSex(sex) : (forSex('male') + forSex('female')) / 2;
}

const HBA1C_UNITS = { percent: ['%'], mmolPerMol: ['mmol/mol'] };
const LDL_UNITS = { mgPerDl: ['mg/dl'], mmolPerL: ['mmol/l'] };

const normalizeUnit = (unit: string) => unit.trim().toLowerCase();

/** HbA1c in percent, or null for a unit that is not understood. */
export function hba1cPercent(value: number, unit: string): number | null {
  const u = normalizeUnit(unit);
  if (HBA1C_UNITS.percent.includes(u)) return value;
  if (HBA1C_UNITS.mmolPerMol.includes(u)) return value * 0.0915 + 2.15;
  return null;
}

/** LDL in mg/dL, or null for a unit that is not understood. */
export function ldlMgPerDl(value: number, unit: string): number | null {
  const u = normalizeUnit(unit);
  if (LDL_UNITS.mgPerDl.includes(u)) return value;
  if (LDL_UNITS.mmolPerL.includes(u)) return value * 38.67;
  return null;
}

/** One value for one calendar day; at most one per day in each series. */
export interface HealthAgeDayValue {
  day: string;
  value: number;
}

export interface HealthAgeLabValue {
  day: string;
  value: number;
  unit: string;
}

export interface HealthAgePregnancy {
  /** First day of the pregnancy. */
  startedOn: string;
  /** Null while it is under way. */
  endedOn: string | null;
}

export interface HealthAgeData {
  dateOfBirth: string | null;
  sex: HealthAgeSex | null;
  steps: HealthAgeDayValue[];
  /** Minutes a day, already one source a day. */
  exercise: HealthAgeDayValue[];
  vo2Max: HealthAgeDayValue[];
  restingHeartRate: HealthAgeDayValue[];
  /** SDNN only: nights recorded by Apple Health. */
  hrv: HealthAgeDayValue[];
  /** True when there are HRV nights that are not SDNN and so were left out. */
  hasOtherHrv: boolean;
  sleepScore: HealthAgeDayValue[];
  hba1c: HealthAgeLabValue[];
  ldl: HealthAgeLabValue[];
  pregnancies: HealthAgePregnancy[];
}

export type HealthAgeLeftOutReason =
  'noData' | 'notEnoughDays' | 'hrvNotSdnn' | 'unknownUnit';

export interface HealthAgePart {
  id: HealthAgeMetric;
  /** Average over the window (latest result for labs); null when left out. */
  value: number | null;
  /** The value that counts as no change: typical for age and sex, or fixed. */
  typical: number | null;
  /** Null when left out, which counts as 0 in the total. */
  years: number | null;
  reason: HealthAgeLeftOutReason | null;
  /** Days with data in the window. */
  days: number;
}

export type HealthAgeStatus =
  'ok' | 'missing' | 'underAge' | 'overAge' | 'pregnancy';

export interface HealthAgeNextStep {
  metric: 'steps' | 'exercise' | 'sleepScore';
  from: number;
  to: number;
  /** Years the change would take off (positive). */
  years: number;
}

export interface HealthAgeResult {
  status: HealthAgeStatus;
  asOf: string;
  age: number | null;
  /** To one decimal; null unless status is ok. */
  healthAge: number | null;
  /** Health age minus age, to one decimal. */
  difference: number | null;
  /** True when the typical values are the mean of both sexes. */
  sexAveraged: boolean;
  /** Sorted by size, then the parts that were left out. */
  parts: HealthAgePart[];
  missing: ('dateOfBirth' | HealthAgeMetric)[];
  nextStep: HealthAgeNextStep | null;
}

const round = (value: number, places: number): number => {
  const scale = 10 ** places;
  return Math.round(value * scale) / scale || 0;
};

const inWindow = (day: string, asOf: string, days: number) =>
  compareDays(day, asOf) <= 0 && compareDays(day, addDays(asOf, 1 - days)) >= 0;

const isPregnancyHidden = (
  pregnancies: HealthAgePregnancy[],
  asOf: string
): boolean =>
  pregnancies.some(
    (p) =>
      compareDays(p.startedOn, asOf) <= 0 &&
      (p.endedOn === null ||
        compareDays(
          asOf,
          addDays(p.endedOn, HEALTH_AGE_AFTER_PREGNANCY_DAYS)
        ) <= 0)
  );

function seriesPart(
  id: Exclude<HealthAgeMetric, 'hba1c' | 'ldl'>,
  series: HealthAgeDayValue[],
  asOf: string,
  age: number,
  sex: HealthAgeSex | null
): HealthAgePart {
  const { days: windowDays, minDays } = HEALTH_AGE_WINDOWS[id];
  const values = series
    .filter((d) => inWindow(d.day, asOf, windowDays))
    .map((d) => d.value);
  const typical =
    id === 'steps'
      ? 6000
      : id === 'exercise'
        ? 20
        : id === 'sleepScore'
          ? 80
          : round(healthAgeTypical(id, age, sex), 1);
  if (values.length < minDays) {
    return {
      id,
      value: null,
      typical,
      years: null,
      reason: values.length === 0 ? 'noData' : 'notEnoughDays',
      days: values.length,
    };
  }
  const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
  const x =
    id === 'vo2Max' || id === 'restingHeartRate' || id === 'hrv'
      ? mean - healthAgeTypical(id, age, sex)
      : mean;
  return {
    id,
    value: round(mean, 1),
    typical,
    years: round(healthAgeYears(id, x), 2),
    reason: null,
    days: values.length,
  };
}

function labPart(
  id: 'hba1c' | 'ldl',
  results: HealthAgeLabValue[],
  asOf: string
): HealthAgePart {
  const convert = id === 'hba1c' ? hba1cPercent : ldlMgPerDl;
  const typical = id === 'hba1c' ? 5.6 : 100;
  const recent = results
    .filter((r) => inWindow(r.day, asOf, HEALTH_AGE_WINDOWS[id].days))
    .sort((a, b) => compareDays(b.day, a.day));
  for (const result of recent) {
    const value = convert(result.value, result.unit);
    if (value === null) continue;
    return {
      id,
      value: round(value, 1),
      typical,
      years: round(healthAgeYears(id, value), 2),
      reason: null,
      days: 1,
    };
  }
  return {
    id,
    value: null,
    typical,
    years: null,
    reason: recent.length > 0 ? 'unknownUnit' : 'noData',
    days: 0,
  };
}

const NEXT_STEPS = [
  { metric: 'steps', step: 1000, unit: 100 },
  { metric: 'exercise', step: 10, unit: 1 },
  { metric: 'sleepScore', step: 5, unit: 1 },
] as const;

/** Smallest gain worth suggesting, in years. */
const MIN_NEXT_STEP_YEARS = 0.1;

/**
 * The one change with the most to gain among steps, exercise and sleep. Labs,
 * heart rate and medication are never suggested.
 */
export function healthAgeNextStep(
  parts: readonly HealthAgePart[]
): HealthAgeNextStep | null {
  let best: HealthAgeNextStep | null = null;
  for (const { metric, step, unit } of NEXT_STEPS) {
    const value = parts.find((p) => p.id === metric)?.value;
    if (value === null || value === undefined) continue;
    const curve = HEALTH_AGE_CURVES[metric];
    const limit = curve[curve.length - 1]![0];
    const from = Math.round(value / unit) * unit;
    const to = Math.min(from + step, limit);
    if (to <= from) continue;
    const years = healthAgeYears(metric, from) - healthAgeYears(metric, to);
    if (years >= MIN_NEXT_STEP_YEARS && years > (best?.years ?? 0)) {
      best = { metric, from, to, years };
    }
  }
  return best && { ...best, years: round(best.years, 1) };
}

/** Health age as of one day, from data already reduced to one value a day. */
export function computeHealthAge(
  data: HealthAgeData,
  asOf: string
): HealthAgeResult {
  const age = ageFromDateOfBirth(data.dateOfBirth, asOf);
  const empty: HealthAgeResult = {
    status: 'missing',
    asOf,
    age,
    healthAge: null,
    difference: null,
    sexAveraged: data.sex === null,
    parts: [],
    missing: [],
    nextStep: null,
  };
  if (isPregnancyHidden(data.pregnancies, asOf)) {
    return { ...empty, status: 'pregnancy' };
  }
  if (age === null) return { ...empty, missing: ['dateOfBirth'] };
  if (age < HEALTH_AGE_MIN_AGE) return { ...empty, status: 'underAge' };
  if (age > HEALTH_AGE_MAX_AGE) return { ...empty, status: 'overAge' };

  const parts = HEALTH_AGE_METRICS.map((id) => {
    if (id === 'hba1c' || id === 'ldl') return labPart(id, data[id], asOf);
    const part = seriesPart(id, data[id], asOf, age, data.sex);
    if (id === 'hrv' && part.years === null && data.hasOtherHrv) {
      return { ...part, reason: 'hrvNotSdnn' as const };
    }
    return part;
  }).sort((a, b) =>
    a.years === null || b.years === null
      ? Number(a.years === null) - Number(b.years === null)
      : Math.abs(b.years) - Math.abs(a.years)
  );

  const missing = HEALTH_AGE_REQUIRED_METRICS.filter(
    (id) => parts.find((p) => p.id === id)?.years === null
  );
  if (missing.length > 0) return { ...empty, parts, missing };

  const total = parts.reduce((sum, p) => sum + (p.years ?? 0), 0);
  return {
    ...empty,
    status: 'ok',
    healthAge: round(age + total, 1),
    difference: round(total, 1),
    parts,
    nextStep: healthAgeNextStep(parts),
  };
}
