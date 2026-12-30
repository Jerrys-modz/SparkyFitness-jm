import type { IntervalPlan, IntervalStep } from '@workspace/shared';

/** When the beat plays: the whole run, one minute in five, or work steps only. */
export type CadenceBeatMode = 'whole' | 'oneInFive' | 'work';
export type CadenceBeatSound = 'click' | 'wood';
export type CadenceBeatVolume = 'low' | 'medium' | 'high';

/** The beat one recording plays. */
export interface CadenceBeatSettings {
  /** Steps per minute, both feet. */
  target: number;
  mode: CadenceBeatMode;
  sound: CadenceBeatSound;
  /** Sound every other step (one foot) instead of every step. */
  everyOther: boolean;
  volume: CadenceBeatVolume;
}

/**
 * `on` and `off` are running with and without the beat at a comparable effort,
 * the two stretches the summary compares. `none` is everything else: a pause, a
 * walk or stride step, or a stretch run at another speed.
 */
export type CadenceBeatPhase = 'on' | 'off' | 'none';

/** A change of phase, with the Android step counter at that moment. */
export interface CadenceBeatMark {
  /** Epoch ms. */
  t: number;
  phase: CadenceBeatPhase;
  /** Steps since boot; null on iOS, which can be asked afterwards. */
  steps: number | null;
}

const CYCLE_SECONDS = 5 * 60;
const BEAT_SECONDS = 60;

/** Running time so far, beat or not: the clock "one minute in five" runs on. */
function comparableSeconds(
  marks: readonly CadenceBeatMark[],
  now: number
): number {
  return (
    marks.reduce((sum, mark, i) => {
      if (mark.phase === 'none') return sum;
      return sum + Math.max(0, (marks[i + 1]?.t ?? now) - mark.t);
    }, 0) / 1000
  );
}

/** A plan that alternates running and walking walks everything but its runs. */
const isWalkStep = (plan: IntervalPlan, step: IntervalStep): boolean =>
  plan.style === 'briskWalk' ||
  (plan.style === 'runWalk' && step.kind !== 'work');

/**
 * What the beat should be doing now. `stepIndex` is the plan step under way
 * (past the last one once the plan is done).
 */
export function cadenceBeatPhase({
  mode,
  recording,
  plan,
  stepIndex,
  marks,
  now,
}: {
  mode: CadenceBeatMode;
  recording: boolean;
  plan: IntervalPlan | null;
  stepIndex: number;
  marks: readonly CadenceBeatMark[];
  now: number;
}): CadenceBeatPhase {
  if (!recording) return 'none';
  const step = plan?.steps[stepIndex];
  if (plan && step && (isWalkStep(plan, step) || step.effort === 'stride')) {
    return 'none';
  }
  if (mode === 'whole') return 'on';
  // The easy stretches are run slower, and cadence follows speed, so they are
  // not something to compare the work steps with.
  if (mode === 'work') return step?.kind === 'work' ? 'on' : 'none';
  return comparableSeconds(marks, now) % CYCLE_SECONDS < BEAT_SECONDS
    ? 'on'
    : 'off';
}

export interface CadenceBeatWindow {
  start: number;
  end: number;
  startSteps: number | null;
  endSteps: number | null;
}

/** The closed stretches spent in `phase`. */
export function cadenceBeatWindows(
  marks: readonly CadenceBeatMark[],
  phase: CadenceBeatPhase
): CadenceBeatWindow[] {
  return marks.flatMap((mark, i) => {
    const next = marks[i + 1];
    return mark.phase === phase && next && next.t > mark.t
      ? [
          {
            start: mark.t,
            end: next.t,
            startSteps: mark.steps,
            endSteps: next.steps,
          },
        ]
      : [];
  });
}

/** Less running than this says nothing about cadence. */
const MIN_MEASURED_SECONDS = 50;
/** Outside this it is a stalled or double-counting sensor, not a run. */
const PLAUSIBLE_CADENCE = { min: 40, max: 260 };

/** Steps per minute over the windows whose steps are known, or null. */
export function averageCadence(
  windows: readonly { start: number; end: number; steps: number | null }[]
): number | null {
  let steps = 0;
  let seconds = 0;
  for (const window of windows) {
    if (window.steps == null || window.steps < 0) continue;
    steps += window.steps;
    seconds += (window.end - window.start) / 1000;
  }
  if (seconds < MIN_MEASURED_SECONDS) return null;
  const cadence = steps / (seconds / 60);
  return cadence >= PLAUSIBLE_CADENCE.min && cadence <= PLAUSIBLE_CADENCE.max
    ? Math.round(cadence)
    : null;
}

/** What the summary says about the beat. */
export interface CadenceBeatResult {
  target: number;
  onAverage: number | null;
  offAverage: number | null;
}

export const CADENCE_BEAT_VOLUME: Record<CadenceBeatVolume, number> = {
  low: 0.25,
  medium: 0.55,
  high: 1,
};

const SAMPLE_RATE = 22050;
const WAV_HEADER_BYTES = 44;

/** One beat: a short tone that dies away, so it stays clear under music. */
const TONES: Record<
  CadenceBeatSound,
  { hz: number; seconds: number; decay: number }
> = {
  click: { hz: 1900, seconds: 0.03, decay: 170 },
  wood: { hz: 820, seconds: 0.06, decay: 75 },
};

/**
 * A loop of the beat as a 16-bit mono WAV. It lasts exactly one minute (two
 * when an odd target sounds on every other step), which is always a whole
 * number of beats, so the tempo is exact however often it repeats, and it
 * repeats in the silence after a beat, where nothing can click.
 */
export function buildCadenceBeatWav(
  target: number,
  sound: CadenceBeatSound,
  everyOther: boolean
): Uint8Array {
  const minutes = everyOther && target % 2 !== 0 ? 2 : 1;
  const beats = (target * minutes) / (everyOther ? 2 : 1);
  const samples = minutes * 60 * SAMPLE_RATE;
  const bytes = new Uint8Array(WAV_HEADER_BYTES + samples * 2);
  const view = new DataView(bytes.buffer);
  const text = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i++) {
      bytes[offset + i] = value.charCodeAt(i);
    }
  };
  text(0, 'RIFF');
  view.setUint32(4, bytes.length - 8, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, samples * 2, true);

  const { hz, seconds, decay } = TONES[sound];
  const tone = Array.from(
    { length: Math.round(seconds * SAMPLE_RATE) },
    (_, i) => {
      const at = i / SAMPLE_RATE;
      return Math.round(
        Math.sin(2 * Math.PI * hz * at) * Math.exp(-decay * at) * 0.8 * 32767
      );
    }
  );
  for (let beat = 0; beat < beats; beat++) {
    const start = Math.round((beat * samples) / beats);
    tone.forEach((value, i) =>
      view.setInt16(WAV_HEADER_BYTES + (start + i) * 2, value, true)
    );
  }
  return bytes;
}
