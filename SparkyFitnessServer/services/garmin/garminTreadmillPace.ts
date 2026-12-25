import type {
  ExtractedGpsPoint,
  ExtractedLap,
} from './garminTelemetryExtractors.js';

export const TREADMILL_TYPES: ReadonlySet<string> = new Set([
  'treadmill_running',
  'indoor_running',
]);

/** Slower than this by the watch's own reading, the person stood on the rails. */
const MIN_RUNNING_MPS = 1;

/** An uncalibrated total is the sum of its laps; this leaves room for rounding. */
const CALIBRATED_DIFFERENCE = 0.001;

export function isTreadmillRun(typeKey: string | undefined): boolean {
  return typeKey !== undefined && TREADMILL_TYPES.has(typeKey);
}

export interface BeltPaceResult {
  totalMeters: number;
  laps: ExtractedLap[];
  points: ExtractedGpsPoint[];
}

const speedOf = (meters: number, seconds: number) =>
  seconds > 0 ? meters / seconds : 0;

/**
 * Works out a treadmill run's distances from the belt pace: each running lap
 * covers its time at that pace, whatever the watch guessed from arm swing.
 *
 * "Calibrate & Save" on the watch puts the treadmill's own distance on the
 * activity but leaves the laps as guessed. That total is kept, and what the
 * running does not cover goes to the walking laps. Without a calibration the
 * walking laps keep the watch's distance and the total is the sum.
 *
 * Null when the pace cannot be applied: a lap has no kind, distance or time,
 * nothing was run, or a calibrated total does not fit the pace (the belt was
 * set to something else that day). The run is then left to the usual scaling.
 */
export function applyBeltPace(
  laps: readonly ExtractedLap[],
  points: readonly ExtractedGpsPoint[],
  activityMeters: number | null,
  secPerKm: number
): BeltPaceResult | null {
  if (laps.length === 0) return null;
  if (laps.some((lap) => !lap.lap_type || lap.distance_meters === null)) {
    return null;
  }
  const beltMps = 1000 / secPerKm;
  const measured = laps.map((lap) => lap.distance_meters ?? 0);
  const isRunning = laps.map(
    (lap, i) =>
      lap.lap_type === 'active' &&
      speedOf(measured[i]!, lap.duration_seconds) >= MIN_RUNNING_MPS
  );
  if (!isRunning.includes(true)) return null;

  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
  const measuredTotal = sum(measured);
  const meters = laps.map((lap, i) =>
    isRunning[i] ? lap.duration_seconds * beltMps : measured[i]!
  );

  const calibrated =
    activityMeters !== null &&
    activityMeters > 0 &&
    Math.abs(activityMeters / measuredTotal - 1) >= CALIBRATED_DIFFERENCE;
  if (calibrated) {
    const running = sum(meters.filter((_, i) => isRunning[i]));
    const rest = sum(meters.filter((_, i) => !isRunning[i]));
    const restSeconds = sum(
      laps.filter((_, i) => !isRunning[i]).map((lap) => lap.duration_seconds)
    );
    const left = activityMeters - running;
    // Walking cannot be negative or faster than the running.
    if (rest > 0) {
      if (left <= 0 || speedOf(left, restSeconds) >= beltMps) return null;
      laps.forEach((_, i) => {
        if (!isRunning[i]) meters[i] = (measured[i]! * left) / rest;
      });
    } else {
      // Running only: the treadmill's own total beats a set pace.
      return null;
    }
  }

  const newLaps = laps.map((lap, i) => {
    const factor = measured[i]! > 0 ? meters[i]! / measured[i]! : 1;
    const scale = (value: number | null) =>
      value === null ? null : value * factor;
    return {
      ...lap,
      distance_meters: meters[i]!,
      avg_speed_mps: scale(lap.avg_speed_mps),
      max_speed_mps: scale(lap.max_speed_mps),
      avg_moving_speed_mps: scale(lap.avg_moving_speed_mps),
    };
  });
  return {
    totalMeters: sum(meters),
    laps: newLaps,
    points: rescalePoints(laps, meters, points),
  };
}

/** Moves the per-second readings to the new lap distances, lap by lap. */
function rescalePoints(
  laps: readonly ExtractedLap[],
  meters: readonly number[],
  points: readonly ExtractedGpsPoint[]
): ExtractedGpsPoint[] {
  const starts = laps.map((lap) => lap.start_time.getTime());
  const lapOf = (timestampMs: number) => {
    let index = 0;
    while (index + 1 < starts.length && starts[index + 1]! <= timestampMs) {
      index++;
    }
    return index;
  };
  const lapIndexes = points.map((point) => lapOf(point.timestampMs));

  // What the stream itself measured in each lap: it comes from another Garmin
  // request than the laps and need not agree with them.
  const last = laps.map(() => null as number | null);
  points.forEach((point, i) => {
    if (typeof point.distance_meters === 'number') {
      last[lapIndexes[i]!] = point.distance_meters;
    }
  });
  let measuredStart = 0;
  let newStart = 0;
  const windows = laps.map((_, i) => {
    const covered = Math.max((last[i] ?? measuredStart) - measuredStart, 0);
    const window = {
      measuredStart,
      newStart,
      factor: covered > 0 ? meters[i]! / covered : 1,
    };
    measuredStart += covered;
    newStart += meters[i]!;
    return window;
  });

  return points.map((point, i) => {
    const window = windows[lapIndexes[i]!]!;
    const scale = (value: number | null | undefined) =>
      typeof value === 'number' ? value * window.factor : null;
    return {
      ...point,
      speed_mps: scale(point.speed_mps),
      stride_length_cm: scale(point.stride_length_cm),
      distance_meters:
        typeof point.distance_meters === 'number'
          ? window.newStart +
            Math.max(point.distance_meters - window.measuredStart, 0) *
              window.factor
          : null,
    };
  });
}
