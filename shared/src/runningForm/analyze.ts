import {
  MIN_LANDMARK_VISIBILITY,
  hasPerson,
  type BodySide,
  type PoseFrame,
} from '../repCounting/types.ts';
import { readShoulderTrunkRatio } from '../repCounting/form/measures.ts';

/**
 * Running form from one side-on video. Works on the leg nearest the camera,
 * because the far one is hidden for part of every stride. Numbers and ids only;
 * both the wording and the decision to show it belong to the app.
 */

/** How many times slower than life the video plays. */
export const RUN_VIDEO_SLOWDOWNS = [1, 2, 4, 8] as const;
export type RunVideoSlowdown = (typeof RUN_VIDEO_SLOWDOWNS)[number];

export const RUN_FOOT_STRIKES = ['heel', 'midfoot', 'forefoot'] as const;
export type RunFootStrike = (typeof RUN_FOOT_STRIKES)[number];

export type RunFormProblem =
  'no_person' | 'legs_hidden' | 'not_from_side' | 'too_few_strides';

export type RunFormFocus = 'shorter_steps' | 'leaning_back' | 'leaning_far';

/** The moment the near foot lands, in the video's own time. */
export interface RunLanding {
  timeMs: number;
  /** Shin from vertical in degrees; positive when the foot is ahead. */
  shinAngle: number;
  kneeBend: number;
}

export interface RunFormResult {
  side: BodySide;
  /** Whole strides of the near leg that were measured. */
  strides: number;
  /** Steps per minute, both feet. */
  cadence: number;
  /** False when nobody runs at this cadence, so the speed is likely wrong. */
  cadencePlausible: boolean;
  /** Trunk from vertical in degrees; positive is forward. */
  trunkLean: number | null;
  /** Up and down movement of the hips, as a share of leg length. */
  bounce: number | null;
  /** The same in centimetres, when the person's height is known. */
  bounceCm: number | null;
  /** Pictures per real second. */
  pictureRate: number;
  /** Null when there are too few pictures per second to see the landing. */
  landing: {
    shinAngle: number;
    kneeBend: number;
    footStrike: RunFootStrike | null;
  } | null;
  /** Empty when `landing` is null. */
  landings: RunLanding[];
  focus: RunFormFocus | null;
  /** A cadence to try with `shorter_steps`, when there is room to raise it. */
  targetCadence: number | null;
}

export type RunFormAnalysis =
  { ok: true; result: RunFormResult } | { ok: false; problem: RunFormProblem };

export interface RunFormOptions {
  /** Picture width over height. */
  aspectRatio: number;
  slowdown?: RunVideoSlowdown;
  heightCm?: number | null;
}

/** Below this a landing falls between two pictures. */
export const MIN_LANDING_PICTURE_RATE = 50;
const MIN_STRIDES = 3;
const MIN_LEG_SEEN_SHARE = 0.6;
const MAX_SIDE_VIEW_RATIO = 0.5;
/** Forward and back travel of the foot, in leg lengths, that is a stride. */
const MIN_FOOT_TRAVEL = 0.35;
const MAX_STRIDE_DIFFERENCE = 0.2;
const MAX_GAP_SHARE = 0.25;
/** The foot is down once it is this close to the floor, in leg lengths. */
const FLOOR_TOLERANCE = 0.02;
const MIN_RUN_CADENCE = 130;
const MAX_RUN_CADENCE = 230;
/** Hip to knee to ankle as a share of height (Winter, body segment lengths). */
const LEG_SHARE_OF_HEIGHT = 0.491;
/** Foot angle bands from Altman and Davis, 2012. */
const HEEL_STRIKE_DEG = 8;
const FOREFOOT_STRIKE_DEG = -1.6;
const FAR_AHEAD_SHIN_DEG = 10;
const LEANING_BACK_DEG = -2;
const LEANING_FAR_DEG = 18;
/** Step rate rises of 5 to 10% are what studies tried (Heiderscheit, 2011). */
const CADENCE_RAISE = 1.05;
const MAX_CADENCE_TO_RAISE = 180;
/** How far a clip may be from its run's average and still be that speed. */
const MAX_WATCH_MATCH = 0.2;
const SIMILAR_CADENCE = 0.05;

const IDS = {
  left: { shoulder: 11, hip: 23, knee: 25, ankle: 27, heel: 29, toe: 31 },
  right: { shoulder: 12, hip: 24, knee: 26, ankle: 28, heel: 30, toe: 32 },
} as const;

interface Point {
  x: number;
  y: number;
}

interface LegSample {
  timeMs: number;
  shoulder: Point | null;
  hip: Point;
  knee: Point;
  ankle: Point;
  heel: Point | null;
  toe: Point | null;
}

const DEG = 180 / Math.PI;

function quantile(values: readonly number[], share: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (sorted.length - 1) * share;
  const low = sorted[Math.floor(at)]!;
  return low + (sorted[Math.ceil(at)]! - low) * (at - Math.floor(at));
}

const median = (values: readonly number[]) => quantile(values, 0.5);

const mean = (values: readonly number[]) =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

/** The leg seen best over the whole video is the one nearest the camera. */
function nearSide(frames: readonly PoseFrame[]): BodySide {
  const seen = (side: BodySide) => {
    const { hip, knee, ankle, heel, toe } = IDS[side];
    return mean(
      frames.map((frame) =>
        mean(
          [hip, knee, ankle, heel, toe].map(
            (id) => frame.landmarks[id]!.visibility
          )
        )
      )
    );
  };
  return seen('left') >= seen('right') ? 'left' : 'right';
}

function readLeg(
  frame: PoseFrame,
  side: BodySide,
  aspectRatio: number
): LegSample | null {
  const point = (id: number): Point | null => {
    const mark = frame.landmarks[id]!;
    return mark.visibility >= MIN_LANDMARK_VISIBILITY
      ? { x: mark.x * aspectRatio, y: mark.y }
      : null;
  };
  const ids = IDS[side];
  const hip = point(ids.hip);
  const knee = point(ids.knee);
  const ankle = point(ids.ankle);
  if (!hip || !knee || !ankle) return null;
  return {
    timeMs: frame.timeMs,
    shoulder: point(ids.shoulder),
    hip,
    knee,
    ankle,
    heel: point(ids.heel),
    toe: point(ids.toe),
  };
}

/** Middle of each value and its neighbours, so one misread picture is ignored. */
const withoutOddOnes = (values: readonly number[]) =>
  values.map((value, i) =>
    i === 0 || i === values.length - 1
      ? value
      : median([values[i - 1]!, value, values[i + 1]!])
  );

/** Where the foot is furthest forward and then furthest back, in turn. */
function findTurns(
  forward: readonly number[],
  swing: number
): { index: number; kind: 'front' | 'back' }[] {
  const turns: { index: number; kind: 'front' | 'back' }[] = [];
  let high = 0;
  let low = 0;
  let looking: 'front' | 'back' | null = null;
  for (let i = 1; i < forward.length; i++) {
    if (forward[i]! > forward[high]!) high = i;
    if (forward[i]! < forward[low]!) low = i;
    if (looking !== 'back' && forward[i]! < forward[high]! - swing) {
      // The first turn may be where the video starts, not a real one.
      if (looking !== null) turns.push({ index: high, kind: 'front' });
      looking = 'back';
      low = i;
    } else if (looking !== 'front' && forward[i]! > forward[low]! + swing) {
      if (looking !== null) turns.push({ index: low, kind: 'back' });
      looking = 'front';
      high = i;
    }
  }
  return turns;
}

interface Stride {
  /** Foot furthest forward, just before it lands. */
  from: number;
  /** Foot furthest back, around when it leaves the floor. */
  back: number;
  to: number;
  ms: number;
}

function findStrides(
  samples: readonly LegSample[],
  forward: readonly number[],
  swing: number
): Stride[] {
  const turns = findTurns(forward, swing);
  const all: Stride[] = [];
  for (let i = 0; i + 2 < turns.length; i++) {
    const [from, back, to] = [turns[i]!, turns[i + 1]!, turns[i + 2]!];
    if (from.kind !== 'front') continue;
    const ms = samples[to.index]!.timeMs - samples[from.index]!.timeMs;
    let longestGap = 0;
    for (let k = from.index + 1; k <= to.index; k++) {
      const gap = samples[k]!.timeMs - samples[k - 1]!.timeMs;
      longestGap = Math.max(longestGap, gap);
    }
    if (longestGap > ms * MAX_GAP_SHARE) continue;
    all.push({ from: from.index, back: back.index, to: to.index, ms });
  }
  if (all.length === 0) return [];
  // A mixed-up pair of legs, or the normal-speed ends of a slow-motion clip.
  const usual = median(all.map((stride) => stride.ms));
  return all.filter(
    (stride) => Math.abs(stride.ms - usual) <= usual * MAX_STRIDE_DIFFERENCE
  );
}

/** Toe up is positive. */
function footAngle(sample: LegSample, facing: number): number | null {
  if (!sample.heel || !sample.toe) return null;
  return (
    Math.atan2(
      sample.heel.y - sample.toe.y,
      facing * (sample.toe.x - sample.heel.x)
    ) * DEG
  );
}

function landingOf(
  samples: readonly LegSample[],
  stride: Stride,
  legLength: number,
  facing: number
): (RunLanding & { strikeAngle: number | null }) | null {
  const stance = samples.slice(stride.from, stride.back + 1);
  const lowest = stance.map((s) =>
    Math.max(s.heel?.y ?? -Infinity, s.toe?.y ?? -Infinity)
  );
  const known = lowest.filter(Number.isFinite);
  if (known.length < stance.length * 0.8) return null;
  const floor = quantile(known, 0.8);
  const index = lowest.findIndex(
    (y) => y >= floor - FLOOR_TOLERANCE * legLength
  );
  const at = stance[index];
  if (!at) return null;

  const shin = {
    x: facing * (at.ankle.x - at.knee.x),
    y: at.ankle.y - at.knee.y,
  };
  const thigh = { x: facing * (at.knee.x - at.hip.x), y: at.knee.y - at.hip.y };
  const shinAngle = Math.atan2(shin.x, shin.y) * DEG;
  const thighAngle = Math.atan2(thigh.x, thigh.y) * DEG;

  // Against the foot lying flat under the hips, so shoe shape and a tilted
  // phone cancel out.
  const flat = stance.find((s) => facing * (s.ankle.x - s.hip.x) <= 0);
  const landed = footAngle(at, facing);
  const flatAngle = flat ? footAngle(flat, facing) : null;
  return {
    timeMs: at.timeMs,
    shinAngle,
    kneeBend: Math.max(0, thighAngle - shinAngle),
    strikeAngle:
      landed !== null && flatAngle !== null ? landed - flatAngle : null,
  };
}

function bounceOf(samples: readonly LegSample[], stride: Stride): number {
  const part = samples.slice(stride.from, stride.to + 1);
  const first = part[0]!;
  const last = part.at(-1)!;
  // Someone drifting up or down the picture is not bouncing.
  const drift = (last.hip.y - first.hip.y) / (last.timeMs - first.timeMs);
  const heights = withoutOddOnes(
    part.map((s) => s.hip.y - drift * (s.timeMs - first.timeMs))
  );
  return Math.max(...heights) - Math.min(...heights);
}

const isRunCadence = (cadence: number) =>
  cadence >= MIN_RUN_CADENCE && cadence <= MAX_RUN_CADENCE;

/**
 * The slowdown that makes a cadence read at normal speed a running one; 1 when
 * none does. With the cadence a watch measured on that run, the slowdown that
 * matches it. A guess for the person to confirm: a brisk walk looks the same
 * as a run at half speed.
 */
export function guessRunVideoSlowdown(
  cadenceAsPlayed: number,
  watchCadence?: number | null
): RunVideoSlowdown {
  const matching =
    watchCadence != null && watchCadence > 0
      ? RUN_VIDEO_SLOWDOWNS.find(
          (slow) =>
            Math.abs(cadenceAsPlayed * slow - watchCadence) <=
            watchCadence * MAX_WATCH_MATCH
        )
      : undefined;
  return (
    matching ??
    RUN_VIDEO_SLOWDOWNS.find((slow) => isRunCadence(cadenceAsPlayed * slow)) ??
    1
  );
}

/** What a watch measured on the run the video was filmed on. */
export interface RunWatchNumbers {
  cadence: number | null;
  groundContactMs: number | null;
  bounceCm: number | null;
  strideLengthCm: number | null;
}

/** Plausible human ranges; anything else is a sensor glitch. */
const WATCH_RANGES = {
  cadence: [100, 260],
  ground_contact_time_ms: [100, 600],
  vertical_oscillation_mm: [10, 200],
  stride_length_cm: [30, 300],
} as const;

/** A logged run's own columns; null when its watch measured none of them. */
export function runWatchNumbers(run: {
  cadence?: number | null;
  ground_contact_time_ms?: number | null;
  vertical_oscillation_mm?: number | null;
  stride_length_cm?: number | null;
}): RunWatchNumbers | null {
  const read = (key: keyof typeof WATCH_RANGES) => {
    const value = run[key] == null ? NaN : Number(run[key]);
    const [low, high] = WATCH_RANGES[key];
    return value >= low && value <= high ? value : null;
  };
  const bounceMm = read('vertical_oscillation_mm');
  const numbers = {
    cadence: read('cadence'),
    groundContactMs: read('ground_contact_time_ms'),
    bounceCm: bounceMm === null ? null : bounceMm / 10,
    strideLengthCm: read('stride_length_cm'),
  };
  return Object.values(numbers).some((value) => value !== null)
    ? numbers
    : null;
}

/**
 * Whether a short clip's cadence fits the whole run's average. `different`
 * means another pace or another run, or a wrong video speed, not a fault.
 */
export function compareRunCadence(
  videoCadence: number,
  watchCadence: number | null
): 'similar' | 'different' | null {
  if (watchCadence === null) return null;
  return Math.abs(videoCadence - watchCadence) <= watchCadence * SIMILAR_CADENCE
    ? 'similar'
    : 'different';
}

export function analyzeRunningForm(
  frames: readonly PoseFrame[],
  options: RunFormOptions
): RunFormAnalysis {
  const { aspectRatio, slowdown = 1, heightCm } = options;
  const people = frames.filter(hasPerson);
  if (people.length === 0) return { ok: false, problem: 'no_person' };

  const ratios = people
    .map((frame) => readShoulderTrunkRatio(frame, aspectRatio))
    .filter((ratio): ratio is number => ratio !== null);
  if (ratios.length > 0 && median(ratios) > MAX_SIDE_VIEW_RATIO) {
    return { ok: false, problem: 'not_from_side' };
  }

  const side = nearSide(people);
  const samples = people
    .map((frame) => readLeg(frame, side, aspectRatio))
    .filter((sample): sample is LegSample => sample !== null);
  if (
    samples.length < 2 ||
    samples.length < people.length * MIN_LEG_SEEN_SHARE
  ) {
    return { ok: false, problem: 'legs_hidden' };
  }

  const feet = samples.filter((s) => s.heel !== null && s.toe !== null);
  if (feet.length === 0) return { ok: false, problem: 'legs_hidden' };
  const facing = median(feet.map((s) => s.toe!.x - s.heel!.x)) >= 0 ? 1 : -1;
  const legLength = median(
    samples.map(
      (s) =>
        Math.hypot(s.hip.x - s.knee.x, s.hip.y - s.knee.y) +
        Math.hypot(s.knee.x - s.ankle.x, s.knee.y - s.ankle.y)
    )
  );
  if (!(legLength > 0)) return { ok: false, problem: 'legs_hidden' };

  const forward = withoutOddOnes(
    samples.map((s) => (facing * (s.ankle.x - s.hip.x)) / legLength)
  );
  const travel = quantile(forward, 0.95) - quantile(forward, 0.05);
  const strides =
    travel >= MIN_FOOT_TRAVEL
      ? findStrides(samples, forward, travel * 0.4)
      : [];
  if (strides.length < MIN_STRIDES) {
    return { ok: false, problem: 'too_few_strides' };
  }

  const cadence = (120_000 / mean(strides.map((s) => s.ms))) * slowdown;
  const pictureGap = median(
    samples.slice(1).map((s, i) => s.timeMs - samples[i]!.timeMs)
  );
  const pictureRate = (1000 / pictureGap) * slowdown;

  const leans = strides.flatMap((stride) =>
    samples
      .slice(stride.from, stride.to)
      .flatMap((s) =>
        s.shoulder
          ? [
              Math.atan2(
                facing * (s.shoulder.x - s.hip.x),
                s.hip.y - s.shoulder.y
              ) * DEG,
            ]
          : []
      )
  );
  const trunkLean = leans.length > 0 ? mean(leans) : null;
  const bounce =
    median(strides.map((stride) => bounceOf(samples, stride))) / legLength;

  const found =
    pictureRate >= MIN_LANDING_PICTURE_RATE
      ? strides
          .map((stride) => landingOf(samples, stride, legLength, facing))
          .filter((landing) => landing !== null)
      : [];
  const clear = found.length >= MIN_STRIDES ? found : [];
  const strikes = clear
    .map(({ strikeAngle }) => strikeAngle)
    .filter((angle): angle is number => angle !== null);
  const strike = strikes.length >= MIN_STRIDES ? median(strikes) : null;
  const landing =
    clear.length > 0
      ? {
          shinAngle: median(clear.map((l) => l.shinAngle)),
          kneeBend: median(clear.map((l) => l.kneeBend)),
          footStrike:
            strike === null
              ? null
              : strike > HEEL_STRIKE_DEG
                ? ('heel' as const)
                : strike < FOREFOOT_STRIKE_DEG
                  ? ('forefoot' as const)
                  : ('midfoot' as const),
        }
      : null;

  // One thing at a time, and nothing while the speed itself is in doubt.
  const cadencePlausible = isRunCadence(cadence);
  let focus: RunFormFocus | null = null;
  if (cadencePlausible) {
    if (landing && landing.shinAngle > FAR_AHEAD_SHIN_DEG) {
      focus = 'shorter_steps';
    } else if (trunkLean !== null && trunkLean < LEANING_BACK_DEG) {
      focus = 'leaning_back';
    } else if (trunkLean !== null && trunkLean > LEANING_FAR_DEG) {
      focus = 'leaning_far';
    }
  }

  return {
    ok: true,
    result: {
      side,
      strides: strides.length,
      cadence,
      cadencePlausible,
      trunkLean,
      bounce,
      bounceCm:
        heightCm != null && heightCm > 0
          ? bounce * LEG_SHARE_OF_HEIGHT * heightCm
          : null,
      pictureRate,
      landing,
      landings: clear.map(({ timeMs, shinAngle, kneeBend }) => ({
        timeMs,
        shinAngle,
        kneeBend,
      })),
      focus,
      targetCadence:
        focus === 'shorter_steps' && cadence < MAX_CADENCE_TO_RAISE
          ? Math.round(cadence * CADENCE_RAISE)
          : null,
    },
  };
}
