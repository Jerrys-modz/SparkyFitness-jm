import { describe, expect, it } from 'vitest';
import { formatTreadmillPace, parseTreadmillPace } from '@workspace/shared';
import {
  applyBeltPace,
  isTreadmillRun,
} from '../services/garmin/garminTreadmillPace.js';
import {
  extractGarminLaps,
  type ExtractedGpsPoint,
} from '../services/garmin/garminTelemetryExtractors.js';

const START = Date.parse('2026-01-05T10:00:00Z');

/** Laps back to back: [kind, seconds, metres the watch guessed]. */
const lapsOf = (rows: [string | undefined, number, number][]) => {
  let at = START;
  return extractGarminLaps({
    laps: rows.map(([intensityType, duration, distance], i) => {
      const startTimeGMT = new Date(at).toISOString();
      at += duration * 1000;
      return {
        lapIndex: i + 1,
        startTimeGMT,
        duration,
        distance,
        averageSpeed: distance / duration,
        maxSpeed: distance / duration,
        intensityType,
      };
    }),
  });
};

const pointAt = (seconds: number, meters: number, speed: number) =>
  ({
    timestampMs: START + seconds * 1000,
    timestamp: new Date(START + seconds * 1000),
    distance_meters: meters,
    speed_mps: speed,
    stride_length_cm: 100,
  }) as ExtractedGpsPoint;

const structured = lapsOf([
  ['WARMUP', 300, 300],
  ['ACTIVE', 1200, 4000],
  ['COOLDOWN', 300, 300],
]);
const meters = (result: ReturnType<typeof applyBeltPace>) =>
  result?.laps.map((lap) => Math.round(lap.distance_meters ?? 0));

describe('applyBeltPace', () => {
  it('gives the running laps their time at the belt pace', () => {
    // 6:00 /km for 20 minutes.
    const result = applyBeltPace(structured, [], 4600, 360);
    expect(meters(result)).toEqual([300, 3333, 300]);
    expect(result?.totalMeters).toBeCloseTo(3933.33, 1);
    expect(result?.laps[1].avg_speed_mps).toBeCloseTo(1000 / 360);
  });

  it('keeps a total calibrated on the watch and shares out the rest', () => {
    const result = applyBeltPace(structured, [], 4133.33, 360);
    expect(meters(result)).toEqual([400, 3333, 400]);
    expect(result?.totalMeters).toBeCloseTo(4133.33, 1);
  });

  it('sees a calibration that changed the total only a little', () => {
    const result = applyBeltPace(structured, [], 4585, 360);
    expect(result?.totalMeters).toBeCloseTo(4585, 1);
    expect(applyBeltPace(structured, [], 4600.4, 360)?.totalMeters).toBeCloseTo(
      3933.33,
      1
    );
  });

  it('is not applied when a calibrated total does not fit the pace', () => {
    // Less than the running alone, then walking faster than the belt.
    expect(applyBeltPace(structured, [], 3000, 360)).toBeNull();
    expect(applyBeltPace(structured, [], 5400, 360)).toBeNull();
    const runningOnly = lapsOf([['ACTIVE', 1200, 4000]]);
    expect(applyBeltPace(runningOnly, [], 3500, 360)).toBeNull();
    expect(meters(applyBeltPace(runningOnly, [], 4000, 360))).toEqual([3333]);
  });

  it('is not applied when a lap has no kind or nothing was run', () => {
    expect(
      applyBeltPace(lapsOf([[undefined, 1200, 4000]]), [], 4000, 360)
    ).toBeNull();
    expect(
      applyBeltPace(lapsOf([['WARMUP', 300, 300]]), [], 300, 360)
    ).toBeNull();
    expect(applyBeltPace([], [], 4000, 360)).toBeNull();
  });

  it('counts no distance for standing still in a running step', () => {
    const laps = lapsOf([
      ['ACTIVE', 600, 2000],
      ['ACTIVE', 60, 5],
    ]);
    expect(meters(applyBeltPace(laps, [], 2005, 360))).toEqual([1667, 5]);
  });

  it('moves the per-second readings with their lap', () => {
    const points = [
      pointAt(0, 0, 1),
      pointAt(299, 300, 1),
      pointAt(900, 2300, 3.33),
      pointAt(1499, 4300, 3.33),
      pointAt(1799, 4600, 1),
    ];
    const result = applyBeltPace(structured, points, 4600, 360);
    expect(
      result?.points.map((p) => Math.round(p.distance_meters ?? -1))
    ).toEqual([0, 300, 1967, 3633, 3933]);
    expect(result?.points[2].speed_mps).toBeCloseTo((3.33 * 3333.33) / 4000);
    expect(result?.points[4].speed_mps).toBeCloseTo(1);
  });
});

describe('isTreadmillRun', () => {
  it.each([
    ['treadmill_running', true],
    ['indoor_running', true],
    ['running', false],
    ['walking', false],
    [undefined, false],
  ])('%s: %s', (type, expected) => {
    expect(isTreadmillRun(type)).toBe(expected);
  });
});

describe('treadmill pace text', () => {
  it('reads a pace per km or mile and shows it as typed', () => {
    expect(parseTreadmillPace('6:00', 'km')).toBe(360);
    expect(parseTreadmillPace(' 10 ', 'miles')).toBeCloseTo(372.82, 2);
    for (const pace of ['8:59', '9:30', '13:07']) {
      const stored = Number(parseTreadmillPace(pace, 'miles')?.toFixed(4));
      expect(formatTreadmillPace(stored, 'miles')).toBe(pace);
    }
  });

  it.each(['', '6:75', '1:00', '45:00', 'fast', '6.5'])(
    'refuses %j',
    (text) => {
      expect(parseTreadmillPace(text, 'km')).toBeNull();
    }
  );
});
