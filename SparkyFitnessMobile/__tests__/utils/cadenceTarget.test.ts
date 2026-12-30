import {
  cadenceCeiling,
  clampCadenceTarget,
  firstCadenceTarget,
  isNearCadenceTarget,
  nextCadenceTarget,
  usualCadence,
} from '@workspace/shared';

describe('usualCadence', () => {
  it('needs three measured runs', () => {
    expect(usualCadence([164, 165])).toBeNull();
    expect(usualCadence([164, 0, 165])).toBeNull();
    expect(usualCadence([163, 164, 165])).toBe(164);
  });

  it('averages the newest ten', () => {
    expect(usualCadence([100, 100, ...Array(10).fill(164)])).toBe(164);
  });
});

describe('targets', () => {
  it('suggests 5% above the usual', () => {
    expect(firstCadenceTarget(164)).toBe(172);
  });

  it('suggests nothing from a cadence counted on one foot', () => {
    expect(firstCadenceTarget(82)).toBeNull();
  });

  it('keeps a hand-set target in range', () => {
    expect(clampCadenceTarget(90)).toBe(120);
    expect(clampCadenceTarget(300)).toBe(220);
  });

  it('offers a small step after four runs near the target', () => {
    const at = (runsNearTarget: number) =>
      nextCadenceTarget({ target: 172, runsNearTarget, firstUsual: 164 });
    expect(at(3)).toBeNull();
    expect(at(4)).toBe(176);
  });

  it('never offers above 10% over the first usual', () => {
    expect(cadenceCeiling(164)).toBe(180);
    const from = (target: number) =>
      nextCadenceTarget({ target, runsNearTarget: 9, firstUsual: 164 });
    expect(from(176)).toBe(180);
    expect(from(180)).toBeNull();
    expect(from(190)).toBeNull();
  });

  it('counts a run within 3% as near', () => {
    expect(isNearCadenceTarget(168, 172)).toBe(true);
    expect(isNearCadenceTarget(164, 172)).toBe(false);
    expect(isNearCadenceTarget(null, 172)).toBe(false);
  });
});
