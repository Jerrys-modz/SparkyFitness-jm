import {
  analyzeRunningForm,
  compareRunCadence,
  guessRunVideoSlowdown,
  runWatchNumbers,
  type PoseFrame,
  type PoseLandmark,
} from '@workspace/shared';

const ASPECT = 16 / 9;
const LEG = 0.36;
const DEG = 180 / Math.PI;

interface Runner {
  cadence?: number;
  fps?: number;
  seconds?: number;
  facing?: 1 | -1;
  /** Ankle ahead of the hip when it lands, in leg lengths. */
  reach?: number;
  lean?: number;
  /** Toe up at landing, in degrees. */
  toeUp?: number;
  noise?: number;
  slowdown?: number;
  shoulderWidth?: number;
}

/** A small repeatable random number, so a failure can be run again. */
function noiseSource(seed = 7) {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648 - 0.5;
  };
}

/** Someone on a treadmill, seen from the side, with known angles. */
function run(options: Runner = {}) {
  const {
    cadence = 170,
    fps = 120,
    seconds = 6,
    facing = 1,
    reach = 0.25,
    lean = 6,
    toeUp = 15,
    noise = 0,
    slowdown = 1,
    shoulderWidth = 0.02,
  } = options;
  const random = noiseSource();
  const jitter = () => random() * 2 * noise;
  const strideMs = 120_000 / cadence;
  const stance = 0.35;
  const near = facing === 1 ? 'right' : 'left';

  const legAt = (
    phase: number,
    hip: { x: number; y: number },
    floor: number
  ) => {
    let ahead: number;
    let lift = 0;
    let tilt: number;
    if (phase < stance) {
      const part = phase / stance;
      ahead = reach - (reach + 0.45) * part;
      tilt = part < 0.25 ? toeUp * (1 - part / 0.25) : 0;
      if (part > 0.7) tilt = -50 * ((part - 0.7) / 0.3);
    } else {
      const part = (phase - stance) / (1 - stance);
      // The foot goes a little past where it lands and is pulled back.
      const forward = (1 - Math.cos(Math.min(1, part / 0.9) * Math.PI)) / 2;
      const past = part > 0.9 ? 1 - (part - 0.9) / 0.1 : 1;
      ahead = -0.45 + (reach + 0.45) * forward + 0.04 * forward * past;
      lift = 0.3 * Math.sin(part * Math.PI) ** 0.8;
      tilt = -50 + (50 + toeUp) * Math.min(1, part / 0.8);
    }
    const half = 0.08;
    const t = tilt / DEG;
    // The lower end of the tilted foot rests on the floor.
    const middleY = floor - lift * LEG - Math.abs(Math.sin(t)) * half * LEG;
    const ankle = {
      x: hip.x + facing * ahead * LEG,
      y: middleY - 0.05 * LEG,
    };
    const foot = (end: 1 | -1) => ({
      x: ankle.x + facing * (0.04 + end * half * Math.cos(t)) * LEG,
      y: middleY - end * Math.sin(t) * half * LEG,
    });
    const dx = ankle.x - hip.x;
    const dy = ankle.y - hip.y;
    const reachNow = Math.min(Math.hypot(dx, dy), LEG * 0.999);
    const bend = Math.acos(reachNow / LEG);
    const along = Math.atan2(facing * dx, dy) + bend;
    const knee = {
      x: hip.x + facing * Math.sin(along) * (LEG / 2),
      y: hip.y + Math.cos(along) * (LEG / 2),
    };
    return { knee, ankle, heel: foot(-1), toe: foot(1) };
  };

  const poseAt = (ms: number) => {
    const phase = ((ms / strideMs) % 1) + 0;
    const floor = 0.9;
    const hip = {
      x: 0.5 * ASPECT,
      y: floor - LEG * 0.95 + 0.04 * LEG * Math.cos(phase * 4 * Math.PI - 1.2),
    };
    return { phase, hip, leg: legAt(phase, hip, floor), floor };
  };

  const frames: PoseFrame[] = [];
  for (let i = 0; i < seconds * fps; i++) {
    const ms = (i * 1000) / fps + 200;
    const { phase, hip, leg, floor } = poseAt(ms);
    const far = legAt((phase + 0.5) % 1, hip, floor);
    const shoulder = {
      x: hip.x + facing * Math.sin(lean / DEG) * 0.3,
      y: hip.y - Math.cos(lean / DEG) * 0.3,
    };
    const landmarks: PoseLandmark[] = Array.from({ length: 33 }, () => ({
      x: 0.5,
      y: 0.2,
      z: 0,
      visibility: 0.9,
    }));
    const put = (
      id: number,
      point: { x: number; y: number },
      visibility: number
    ) => {
      landmarks[id] = {
        x: (point.x + jitter()) / ASPECT,
        y: point.y + jitter(),
        z: 0,
        visibility,
      };
    };
    for (const side of ['left', 'right'] as const) {
      const add = side === 'left' ? 0 : 1;
      const limb = side === near ? leg : far;
      const seen = side === near ? 0.95 : 0.7;
      put(
        11 + add,
        { x: shoulder.x + (add - 0.5) * shoulderWidth, y: shoulder.y },
        seen
      );
      put(23 + add, hip, seen);
      put(25 + add, limb.knee, seen);
      put(27 + add, limb.ankle, seen);
      put(29 + add, limb.heel, seen);
      put(31 + add, limb.toe, seen);
    }
    frames.push({ timeMs: Math.round((ms - 200) * slowdown) + 1, landmarks });
  }

  const landed = poseAt(strideMs);
  const shin =
    Math.atan2(
      facing * (landed.leg.ankle.x - landed.leg.knee.x),
      landed.leg.ankle.y - landed.leg.knee.y
    ) * DEG;
  return { frames, shin, strideMs, near };
}

const read = (
  runner: Runner,
  options: Partial<Parameters<typeof analyzeRunningForm>[1]> = {}
) => {
  const made = run(runner);
  const analysis = analyzeRunningForm(made.frames, {
    aspectRatio: ASPECT,
    ...options,
  });
  if (!analysis.ok) throw new Error(analysis.problem);
  return { ...made, result: analysis.result };
};

describe('analyzeRunningForm', () => {
  it.each([
    [150, 1],
    [170, -1],
    [190, 1],
  ] as const)('reads cadence %i facing %i', (cadence, facing) => {
    const { result, near } = read({ cadence, facing });
    expect(Math.abs(result.cadence - cadence)).toBeLessThan(2);
    expect(result.side).toBe(near);
    // The near shoulder sits half a (thin) body width to one side.
    expect(Math.abs(result.trunkLean! - 6)).toBeLessThan(2.5);
  });

  it.each([60, 120])('finds the landing at %i pictures a second', (fps) => {
    const { result, shin, strideMs } = read({ fps });
    expect(Math.abs(result.landing!.shinAngle - shin)).toBeLessThan(4);
    for (const landing of result.landings) {
      const phase = ((landing.timeMs - 1 + 200) / strideMs) % 1;
      const offMs = (phase > 0.5 ? phase - 1 : phase) * strideMs;
      expect(Math.abs(offMs)).toBeLessThan(25);
    }
  });

  it('holds up when the body points wobble', () => {
    const { result, shin } = read({ noise: 0.004 });
    expect(Math.abs(result.cadence - 170)).toBeLessThan(4);
    expect(Math.abs(result.landing!.shinAngle - shin)).toBeLessThan(5);
  });

  it.each([
    [18, 'heel'],
    [3, 'midfoot'],
    [-12, 'forefoot'],
  ] as const)('reads a foot tilted %i degrees as %s', (toeUp, strike) => {
    expect(read({ toeUp }).result.landing!.footStrike).toBe(strike);
  });

  it('suggests shorter steps only when the foot lands far ahead', () => {
    const far = read({ reach: 0.45, cadence: 160 }).result;
    expect(far.focus).toBe('shorter_steps');
    expect(far.targetCadence).toBe(Math.round(far.cadence * 1.05));
    const near = read({ reach: 0.12 }).result;
    expect(near.focus).toBeNull();
    expect(near.targetCadence).toBeNull();
  });

  it('notices leaning back', () => {
    expect(read({ reach: 0.12, lean: -6 }).result.focus).toBe('leaning_back');
  });

  it('leaves the landing out of a 30 picture video', () => {
    const { result } = read({ fps: 30 });
    expect(result.landing).toBeNull();
    expect(result.landings).toEqual([]);
    expect(Math.abs(result.cadence - 170)).toBeLessThan(4);
  });

  it('reads slow motion once its speed is known', () => {
    const asPlayed = read({ slowdown: 8 }).result;
    expect(asPlayed.cadencePlausible).toBe(false);
    expect(asPlayed.focus).toBeNull();
    expect(guessRunVideoSlowdown(asPlayed.cadence)).toBe(8);
    const { result } = read({ slowdown: 8 }, { slowdown: 8 });
    expect(Math.abs(result.cadence - 170)).toBeLessThan(2);
    expect(result.landing).not.toBeNull();
  });

  it('gives bounce in centimetres only with a height', () => {
    expect(read({}).result.bounceCm).toBeNull();
    const { result } = read({}, { heightCm: 180 });
    // 8% of an 88 cm leg.
    expect(result.bounceCm).toBeGreaterThan(6);
    expect(result.bounceCm).toBeLessThan(8);
  });

  it('says what is wrong with a video it cannot read', () => {
    const problem = (frames: PoseFrame[]) => {
      const analysis = analyzeRunningForm(frames, { aspectRatio: ASPECT });
      return analysis.ok ? null : analysis.problem;
    };
    expect(problem([])).toBe('no_person');
    expect(problem([{ timeMs: 1, landmarks: [] }])).toBe('no_person');
    expect(problem(run({ shoulderWidth: 0.25 }).frames)).toBe('not_from_side');
    expect(problem(run({ seconds: 1 }).frames)).toBe('too_few_strides');
    const standing = run().frames.map((frame, _, all) => ({
      ...frame,
      landmarks: all[0]!.landmarks,
    }));
    expect(problem(standing)).toBe('too_few_strides');
    const hidden = run().frames.map((frame) => ({
      ...frame,
      landmarks: frame.landmarks.map((point, id) =>
        id >= 25 ? { ...point, visibility: 0.1 } : point
      ),
    }));
    expect(problem(hidden)).toBe('legs_hidden');
  });
});

describe('guessRunVideoSlowdown', () => {
  it('leaves a running cadence alone and gives up on nonsense', () => {
    expect(guessRunVideoSlowdown(170)).toBe(1);
    expect(guessRunVideoSlowdown(85)).toBe(2);
    expect(guessRunVideoSlowdown(42)).toBe(4);
    expect(guessRunVideoSlowdown(5)).toBe(1);
  });
});

describe('with a watch', () => {
  it('uses its cadence to tell a brisk walk from a half-speed run', () => {
    expect(guessRunVideoSlowdown(112)).toBe(2);
    expect(guessRunVideoSlowdown(112, 115)).toBe(1);
    // A watch number that fits no speed is set aside.
    expect(guessRunVideoSlowdown(85, 120)).toBe(2);
  });

  it('reads the run columns and drops glitches', () => {
    expect(
      runWatchNumbers({
        cadence: 164,
        ground_contact_time_ms: 302,
        vertical_oscillation_mm: 88,
        stride_length_cm: 5,
      })
    ).toEqual({
      cadence: 164,
      groundContactMs: 302,
      bounceCm: 8.8,
      strideLengthCm: null,
    });
    expect(runWatchNumbers({ cadence: null })).toBeNull();
  });

  it('compares the clip with the run average', () => {
    expect(compareRunCadence(168, 164)).toBe('similar');
    expect(compareRunCadence(182, 164)).toBe('different');
    expect(compareRunCadence(168, null)).toBeNull();
  });
});
