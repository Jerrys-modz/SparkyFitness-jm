import type { IntervalPlan } from '@workspace/shared';
import {
  averageCadence,
  buildCadenceBeatWav,
  cadenceBeatPhase,
  cadenceBeatWindows,
  type CadenceBeatMark,
  type CadenceBeatMode,
} from '../../src/utils/cadenceBeat';
import {
  afterCadenceBeatRun,
  cadenceBeatForRun,
  DEFAULT_CADENCE_BEAT_PREFERENCE,
} from '../../src/utils/cadenceBeatPreference';

const RATE = 22050;

/** The sample each beat starts at: the first sound after a silence. */
function beatStarts(wav: Uint8Array): number[] {
  const samples = new Int16Array(wav.buffer, 44);
  const starts: number[] = [];
  let quiet = Infinity;
  samples.forEach((value, i) => {
    if (value === 0) {
      quiet += 1;
      return;
    }
    // A tone is under 0.06 s and crosses zero; the gap between beats is longer.
    if (quiet > RATE * 0.05) starts.push(i);
    quiet = 0;
  });
  return starts;
}

describe('buildCadenceBeatWav', () => {
  it.each([
    [172, false, 60, 172],
    [172, true, 60, 86],
    [173, false, 60, 173],
    [173, true, 120, 173],
  ])(
    'at %i (every other: %s) is %i s holding %i whole beats',
    (target, everyOther, seconds, beats) => {
      const wav = buildCadenceBeatWav(target, 'click', everyOther);
      expect((wav.length - 44) / 2).toBe(seconds * RATE);
      const starts = beatStarts(wav);
      expect(starts).toHaveLength(beats);
      // Every beat is on time to within a sample, the seam included.
      const gap = (seconds * RATE) / beats;
      starts.forEach((start, i) =>
        expect(Math.abs(start - starts[0] - i * gap)).toBeLessThanOrEqual(1)
      );
    }
  );

  it('ends in silence, so the loop repeats without a click', () => {
    const samples = new Int16Array(
      buildCadenceBeatWav(220, 'wood', false).buffer,
      44
    );
    expect(samples.slice(-1000).every((value) => value === 0)).toBe(true);
  });
});

describe('cadenceBeatPhase', () => {
  const phase = (
    over: Partial<Parameters<typeof cadenceBeatPhase>[0]>,
    mode: CadenceBeatMode = 'whole'
  ) =>
    cadenceBeatPhase({
      mode,
      recording: true,
      plan: null,
      stepIndex: 0,
      marks: [],
      now: 0,
      ...over,
    });
  const plan = (style: IntervalPlan['style']): IntervalPlan => ({
    style,
    steps: [
      { kind: 'warmup', seconds: 60 },
      { kind: 'work', seconds: 60 },
      { kind: 'work', seconds: 20, effort: 'stride' },
      { kind: 'recovery', seconds: 60 },
    ],
  });

  it('is off while paused', () => {
    expect(phase({ recording: false })).toBe('none');
  });

  it('skips walk steps and strides', () => {
    const at = (stepIndex: number) =>
      phase({ plan: plan('runWalk'), stepIndex });
    expect([0, 1, 2, 3, 4].map(at)).toEqual([
      'none',
      'on',
      'none',
      'none',
      'on',
    ]);
  });

  it('plays on work steps only, and does not compare the easy ones', () => {
    const at = (stepIndex: number) =>
      phase({ plan: plan('fastEasy'), stepIndex }, 'work');
    expect([0, 1, 2, 3].map(at)).toEqual(['none', 'on', 'none', 'none']);
  });

  it('plays one minute in five of running, leaving pauses out', () => {
    const min = 60_000;
    const marks: CadenceBeatMark[] = [
      { t: 0, phase: 'on', steps: null },
      { t: min, phase: 'off', steps: null },
      { t: 2 * min, phase: 'none', steps: null },
      { t: 12 * min, phase: 'off', steps: null },
    ];
    const at = (minutes: number) =>
      phase({ marks, now: minutes * min }, 'oneInFive');
    expect(phase({}, 'oneInFive')).toBe('on');
    expect(at(14.9)).toBe('off');
    expect(at(15)).toBe('on');
  });
});

describe('averages', () => {
  it('takes only closed stretches of the phase asked for', () => {
    const marks: CadenceBeatMark[] = [
      { t: 0, phase: 'on', steps: 100 },
      { t: 60_000, phase: 'off', steps: 272 },
      { t: 90_000, phase: 'on', steps: 350 },
    ];
    expect(cadenceBeatWindows(marks, 'on')).toEqual([
      { start: 0, end: 60_000, startSteps: 100, endSteps: 272 },
    ]);
  });

  it('leaves out unknown steps, a restarted counter and too short a stretch', () => {
    const minute = { start: 0, end: 60_000 };
    expect(
      averageCadence([
        { ...minute, steps: 172 },
        { ...minute, steps: null },
        { ...minute, steps: -5000 },
      ])
    ).toBe(172);
    expect(averageCadence([{ start: 0, end: 20_000, steps: 57 }])).toBeNull();
    expect(averageCadence([{ ...minute, steps: 3 }])).toBeNull();
  });
});

describe('the saved preference', () => {
  const preference = { ...DEFAULT_CADENCE_BEAT_PREFERENCE, target: 172 };

  it('falls back to one minute in five without a plan', () => {
    const work = { ...preference, mode: 'work' as const };
    expect(cadenceBeatForRun(work, 164, false).mode).toBe('oneInFive');
    expect(cadenceBeatForRun(work, 164, true).mode).toBe('work');
  });

  it('counts only a run near the target it was set to', () => {
    const run = (target: number, onAverage: number | null) =>
      afterCadenceBeatRun(preference, { target, onAverage, offAverage: 164 })
        .runsNearTarget;
    expect(run(172, 171)).toBe(1);
    expect(run(172, 160)).toBe(0);
    expect(run(172, null)).toBe(0);
    expect(run(168, 168)).toBe(0);
  });
});
