import { BAND_MIN_NIGHTS, baselineStats } from './baselineBand.ts';
import { addDays } from './timezone.ts';

/**
 * Body signals: whether last night's vitals look different from the person's
 * own usual in the way they often do a day or two before someone feels ill.
 *
 * Studies of wearable data before respiratory infections (Mishra 2020, Nat
 * Biomed Eng; Natarajan 2020, npj Digit Med; Mason 2022, Sci Rep) found
 * resting heart rate rising, HRV falling, breathing and skin temperature
 * rising, often before symptoms. Any one of them moves for ordinary reasons
 * too, so a signal counts only when it clears a fixed minimum and sits well
 * outside the person's normal night-to-night spread, and the pattern needs two
 * of them at once.
 *
 * This never names an illness and never says "danger". It is an estimate
 * against the person's own history, and what they logged (alcohol, a hard
 * day, the cycle) is shown beside it as a possible explanation, never used to
 * hide it. The cut-offs are an app convention, published so anyone can check
 * them; see docs/src/features/daily-scores.md.
 */

export const BODY_SIGNAL_VITALS = [
  'restingHeartRate',
  'hrv',
  'respiration',
  'skinTemperature',
  'spo2',
] as const;
export type BodySignalVital = (typeof BODY_SIGNAL_VITALS)[number];

/**
 * `noData`: fewer than two measurements were recorded last night.
 * `learning`: they were, but the usual range needs more nights.
 * `normal`: nothing, or one measurement, is outside the usual.
 * `unusual`: two are.
 * `veryUnusual`: three or more are, or two were two nights running.
 */
export const BODY_SIGNAL_LEVELS = [
  'noData',
  'learning',
  'normal',
  'unusual',
  'veryUnusual',
] as const;
export type BodySignalLevel = (typeof BODY_SIGNAL_LEVELS)[number];

/** Something logged that can move the same vitals. */
export const BODY_SIGNAL_EXPLANATIONS = [
  'alcohol',
  'hardTraining',
  'lutealPhase',
] as const;
export type BodySignalExplanationKind =
  (typeof BODY_SIGNAL_EXPLANATIONS)[number];

/** One night's value of one vital, from one source. */
export interface BodySignalNight {
  /** The wake day, YYYY-MM-DD. */
  day: string;
  /** Skin temperature deviations use a source ending in `:deviation`. */
  source: string;
  value: number;
}

export type BodySignalNights = Partial<
  Record<BodySignalVital, readonly BodySignalNight[]>
>;

/** What the person logged around the night, for the explanations. */
export interface BodySignalContext {
  /** Grams of alcohol logged on the evening before the night. */
  alcoholGrams?: number | null;
  /** The day before was a hard or very hard Strain day. */
  hardTraining?: boolean;
  /** The cycle hub puts the night in the luteal phase. */
  lutealPhase?: boolean;
}

export interface BodySignalsInput {
  /** The day being looked at (today, in the person's timezone). */
  day: string;
  nights: BodySignalNights;
  context?: BodySignalContext;
}

export interface BodySignal {
  vital: BodySignalVital;
  source: string;
  /** Last night's value, in the vital's own unit (ms for HRV, °C, %, bpm). */
  current: number;
  /** The usual: the median of the baseline nights. */
  baseline: number;
  /** `current - baseline`, in the vital's unit. */
  change: number;
  /** The change as a percentage of the usual; null for a deviation, whose
   * usual is near 0. */
  changePercent: number | null;
  nights: number;
  /** Outside the usual in the direction that matters. */
  raised: boolean;
}

export interface BodySignalExplanation {
  kind: BodySignalExplanationKind;
  /** For `alcohol`: the grams logged. */
  grams?: number;
}

export interface BodySignals {
  level: BodySignalLevel;
  /** The wake day the result is about; null without any reading. */
  night: string | null;
  /** Every vital measured that night with a usual to compare against. */
  signals: BodySignal[];
  /** Vitals measured that night whose usual needs more nights. */
  learning: BodySignalVital[];
  raisedCount: number;
  /** Nights in a row (1 or 2) with at least two raised signals. */
  nightsInARow: number;
  /** Shown with an `unusual` or `veryUnusual` result only. */
  explanations: BodySignalExplanation[];
  /** How often past alerts were followed by symptoms; the owner only. */
  accuracy?: BodySignalAccuracy;
}

/** One past alert: the first night of a run of alert nights. */
export interface BodySignalAlertNight {
  night: string;
  raised: BodySignalVital[];
}

export interface BodySignalAccuracy {
  /** Alerts whose follow-up days are over, or that were already followed. */
  alerts: number;
  /** Of those, the ones with a symptom logged within the follow-up days. */
  followed: number;
  /** The nights looked back over. */
  windowNights: number;
  /** The latest alerts, newest first; `followed` is null while still open. */
  recent: {
    night: string;
    raised: BodySignalVital[];
    followed: boolean | null;
  }[];
}

interface VitalRule {
  /** The direction that counts. */
  direction: 'up' | 'down';
  /** The smallest change that counts, in the vital's unit (ln units for HRV). */
  minChange: number;
  /** The smallest spread the comparison uses, in the same unit. */
  minSpread: number;
  /** HRV is judged on ln(value), the scale its spread is steady on. */
  logScale?: boolean;
  /** Skin temperature may be a deviation from the device's own usual, so 0
   * and below are real readings. */
  signed?: boolean;
}

/**
 * The minimum changes: resting heart rate +4 bpm (wearables measure it to
 * within 1 to 1.8 bpm), HRV 20% lower, breathing +1 a minute, skin temperature
 * +0.5 °C, blood oxygen 2 points lower.
 */
export const BODY_SIGNAL_RULES: Record<BodySignalVital, VitalRule> = {
  restingHeartRate: { direction: 'up', minChange: 4, minSpread: 2 },
  hrv: {
    direction: 'down',
    minChange: Math.log(1 / 0.8),
    minSpread: 0.05,
    logScale: true,
  },
  respiration: { direction: 'up', minChange: 1, minSpread: 0.3 },
  skinTemperature: {
    direction: 'up',
    minChange: 0.5,
    minSpread: 0.1,
    signed: true,
  },
  spo2: { direction: 'down', minChange: 2, minSpread: 0.5 },
};

/** Standard deviations past the usual a change must also reach. */
export const BODY_SIGNAL_SPREADS = 1.5;
/** Nights the usual is built from. */
export const BODY_SIGNAL_BASELINE_NIGHTS = 60;
/**
 * Nights just before the one judged that the usual leaves out, so an illness
 * already starting does not move its own yardstick.
 */
export const BODY_SIGNAL_GAP_NIGHTS = 3;
/** Raised signals the pattern needs. */
export const BODY_SIGNAL_MIN_RAISED = 2;
/** Raised signals that make it `veryUnusual` on one night. */
const VERY_UNUSUAL_RAISED = 3;
/** Grams of alcohol (about one US standard drink) worth naming. */
export const BODY_SIGNAL_ALCOHOL_GRAMS = 14;

const round = (n: number, places: number) => {
  const f = 10 ** places;
  return Math.round(n * f) / f;
};

interface Judged {
  signals: BodySignal[];
  learning: BodySignalVital[];
}

function judgeVital(
  vital: BodySignalVital,
  nights: readonly BodySignalNight[],
  night: string
): BodySignal | 'learning' | null {
  const rule = BODY_SIGNAL_RULES[vital];
  const usable = nights.filter(
    (n) => Number.isFinite(n.value) && (rule.signed || n.value > 0)
  );
  const tonight = usable.filter((n) => n.day === night);
  if (tonight.length === 0) return null;

  const baselineEnd = addDays(night, -BODY_SIGNAL_GAP_NIGHTS);
  const baselineStart = addDays(baselineEnd, -BODY_SIGNAL_BASELINE_NIGHTS);
  const baselineOf = (source: string) =>
    usable.filter(
      (n) =>
        n.source === source && n.day >= baselineStart && n.day < baselineEnd
    );
  // With two sources the same night, the one with the longer history.
  const reading = [...tonight].sort(
    (a, b) => baselineOf(b.source).length - baselineOf(a.source).length
  )[0]!;
  const scale = (v: number) => (rule.logScale ? Math.log(v) : v);
  const stats = baselineStats(
    baselineOf(reading.source).map((n) => scale(n.value))
  );
  if (!stats || stats.nights < BAND_MIN_NIGHTS) return 'learning';

  const spread = Math.max(stats.spread ?? 0, rule.minSpread);
  const current = scale(reading.value);
  const towardConcern =
    rule.direction === 'up' ? current - stats.median : stats.median - current;
  const baseline = rule.logScale ? Math.exp(stats.median) : stats.median;
  const change = reading.value - baseline;
  return {
    vital,
    source: reading.source,
    current: round(reading.value, 2),
    baseline: round(baseline, 2),
    change: round(change, 2),
    changePercent:
      baseline > 0 && !reading.source.endsWith(':deviation')
        ? round((change / baseline) * 100, 1)
        : null,
    nights: stats.nights,
    raised:
      towardConcern >= rule.minChange &&
      towardConcern >= BODY_SIGNAL_SPREADS * spread,
  };
}

function judgeNight(nights: BodySignalNights, night: string): Judged {
  const signals: BodySignal[] = [];
  const learning: BodySignalVital[] = [];
  for (const vital of BODY_SIGNAL_VITALS) {
    const result = judgeVital(vital, nights[vital] ?? [], night);
    if (result === 'learning') learning.push(vital);
    else if (result) signals.push(result);
  }
  return { signals, learning };
}

const raisedOf = (judged: Judged) =>
  judged.signals.filter((s) => s.raised).length;

function explanationsFor(
  signals: readonly BodySignal[],
  context: BodySignalContext | undefined
): BodySignalExplanation[] {
  if (!context) return [];
  const out: BodySignalExplanation[] = [];
  const grams = context.alcoholGrams ?? 0;
  if (grams >= BODY_SIGNAL_ALCOHOL_GRAMS) {
    out.push({ kind: 'alcohol', grams: Math.round(grams) });
  }
  if (context.hardTraining) out.push({ kind: 'hardTraining' });
  // The luteal phase raises temperature and resting heart rate, nothing else.
  const cycleVitals = signals.some(
    (s) =>
      s.raised &&
      (s.vital === 'skinTemperature' || s.vital === 'restingHeartRate')
  );
  if (context.lutealPhase && cycleVitals) out.push({ kind: 'lutealPhase' });
  return out;
}

/** Last night's body signals against the person's usual. */
export function computeBodySignals(input: BodySignalsInput): BodySignals {
  const hasReading = (day: string) =>
    BODY_SIGNAL_VITALS.some((vital) =>
      (input.nights[vital] ?? []).some(
        (n) =>
          n.day === day &&
          Number.isFinite(n.value) &&
          (BODY_SIGNAL_RULES[vital].signed || n.value > 0)
      )
    );
  const night = [input.day, addDays(input.day, -1)].find(hasReading) ?? null;
  const empty: BodySignals = {
    level: 'noData',
    night,
    signals: [],
    learning: [],
    raisedCount: 0,
    nightsInARow: 0,
    explanations: [],
  };
  if (!night) return empty;

  const judged = judgeNight(input.nights, night);
  const base = { ...empty, signals: judged.signals, learning: judged.learning };
  if (judged.signals.length < BODY_SIGNAL_MIN_RAISED) {
    const measured = judged.signals.length + judged.learning.length;
    return {
      ...base,
      level:
        judged.learning.length > 0 && measured >= BODY_SIGNAL_MIN_RAISED
          ? 'learning'
          : 'noData',
    };
  }

  const raisedCount = raisedOf(judged);
  if (raisedCount < BODY_SIGNAL_MIN_RAISED) {
    return { ...base, level: 'normal', raisedCount };
  }
  const before = judgeNight(input.nights, addDays(night, -1));
  const nightsInARow = raisedOf(before) >= BODY_SIGNAL_MIN_RAISED ? 2 : 1;
  return {
    ...base,
    level:
      raisedCount >= VERY_UNUSUAL_RAISED || nightsInARow === 2
        ? 'veryUnusual'
        : 'unusual',
    raisedCount,
    nightsInARow,
    explanations: explanationsFor(judged.signals, input.context),
  };
}

/** Days after an alert night (the night included) that count as followed. */
export const BODY_SIGNAL_FOLLOW_DAYS = 3;
/** Nights looked back over for the accuracy line. */
export const BODY_SIGNAL_ACCURACY_NIGHTS = 90;
const RECENT_ALERTS = 5;

/**
 * Past alerts between `start` and `end` (wake days). Nights in a row, or an
 * alert within the follow-up days of the last one, are one alert, counted
 * from its first night.
 */
export function bodySignalAlertNights(
  nights: BodySignalNights,
  start: string,
  end: string
): BodySignalAlertNight[] {
  const out: BodySignalAlertNight[] = [];
  let lastAlert: string | null = null;
  for (let night = start; night <= end; night = addDays(night, 1)) {
    const judged = judgeNight(nights, night);
    if (raisedOf(judged) < BODY_SIGNAL_MIN_RAISED) continue;
    const joinsLast =
      lastAlert !== null &&
      addDays(lastAlert, BODY_SIGNAL_FOLLOW_DAYS) >= night;
    lastAlert = night;
    if (joinsLast) continue;
    out.push({
      night,
      raised: judged.signals.filter((s) => s.raised).map((s) => s.vital),
    });
  }
  return out;
}

/**
 * "X of Y alerts were followed by symptoms within 3 days." An alert whose
 * follow-up days are not over yet counts once a symptom is logged, and not
 * before. `symptomDays` are the days with any symptom the person logged.
 */
export function bodySignalAccuracy(input: {
  alerts: readonly BodySignalAlertNight[];
  symptomDays: Iterable<string>;
  today: string;
  windowNights?: number;
}): BodySignalAccuracy {
  const days = new Set(input.symptomDays);
  let alerts = 0;
  let followed = 0;
  const recent: BodySignalAccuracy['recent'] = [];
  for (const alert of input.alerts) {
    let hit = false;
    for (let i = 0; i <= BODY_SIGNAL_FOLLOW_DAYS && !hit; i += 1) {
      hit = days.has(addDays(alert.night, i));
    }
    const open = addDays(alert.night, BODY_SIGNAL_FOLLOW_DAYS) > input.today;
    if (hit || !open) {
      alerts += 1;
      if (hit) followed += 1;
    }
    recent.push({
      night: alert.night,
      raised: alert.raised,
      followed: hit ? true : open ? null : false,
    });
  }
  recent.sort((a, b) => (a.night < b.night ? 1 : -1));
  return {
    alerts,
    followed,
    windowNights: input.windowNights ?? BODY_SIGNAL_ACCURACY_NIGHTS,
    recent: recent.slice(0, RECENT_ALERTS),
  };
}

/** Whether a result is worth a note: two or more raised signals. */
export const isBodySignalAlert = (level: BodySignalLevel): boolean =>
  level === 'unusual' || level === 'veryUnusual';
