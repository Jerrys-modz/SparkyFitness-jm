import { describe, expect, it } from 'vitest';
import {
  addDays,
  bodySignalAccuracy,
  bodySignalAlertNights,
  computeBodySignals,
  isBodySignalAlert,
  type BodySignalNight,
  type BodySignalNights,
} from '@workspace/shared';

const TODAY = '2026-12-16';

/** Thirty steady nights before the gap, with a little natural wobble. */
function history(
  centre: number,
  wobble: number,
  source = 'garmin'
): BodySignalNight[] {
  const out: BodySignalNight[] = [];
  for (let i = 4; i < 34; i++) {
    out.push({
      day: addDays(TODAY, -i),
      source,
      value: centre + (i % 2 === 0 ? wobble : -wobble),
    });
  }
  return out;
}

const night = (
  value: number,
  day = TODAY,
  source = 'garmin'
): BodySignalNight => ({ day, source, value });

function usual(): Record<keyof BodySignalNights, BodySignalNight[]> {
  return {
    restingHeartRate: history(55, 1),
    hrv: history(60, 3),
    respiration: history(14, 0.2),
    skinTemperature: history(0, 0.1, 'Oura:deviation'),
    spo2: history(96, 0.5),
  };
}

describe('computeBodySignals', () => {
  it('reads an ordinary night as normal', () => {
    const nights = usual();
    nights.restingHeartRate.push(night(56));
    nights.hrv.push(night(58));
    nights.respiration.push(night(14.1));
    const result = computeBodySignals({ day: TODAY, nights });
    expect(result.level).toBe('normal');
    expect(result.raisedCount).toBe(0);
    expect(result.night).toBe(TODAY);
    expect(result.signals).toHaveLength(3);
  });

  it('needs two raised signals; one alone stays normal', () => {
    const nights = usual();
    nights.restingHeartRate.push(night(62));
    nights.hrv.push(night(59));
    const result = computeBodySignals({ day: TODAY, nights });
    expect(result.level).toBe('normal');
    expect(result.raisedCount).toBe(1);
  });

  it('flags resting heart rate up and HRV down together as unusual', () => {
    const nights = usual();
    nights.restingHeartRate.push(night(62));
    nights.hrv.push(night(44));
    const result = computeBodySignals({ day: TODAY, nights });
    expect(result.level).toBe('unusual');
    expect(isBodySignalAlert(result.level)).toBe(true);
    const hrv = result.signals.find((s) => s.vital === 'hrv')!;
    expect(hrv.raised).toBe(true);
    expect(hrv.changePercent).toBeLessThan(-20);
  });

  it('never counts a change in the harmless direction', () => {
    const nights = usual();
    nights.restingHeartRate.push(night(48));
    nights.hrv.push(night(90));
    const result = computeBodySignals({ day: TODAY, nights });
    expect(result.level).toBe('normal');
  });

  it('calls three raised signals very unusual', () => {
    const nights = usual();
    nights.restingHeartRate.push(night(62));
    nights.hrv.push(night(44));
    nights.skinTemperature.push(night(0.8, TODAY, 'Oura:deviation'));
    const result = computeBodySignals({ day: TODAY, nights });
    expect(result.level).toBe('veryUnusual');
    const skin = result.signals.find((s) => s.vital === 'skinTemperature')!;
    expect(skin.raised).toBe(true);
    // A deviation's usual is near 0, so it has no percentage.
    expect(skin.changePercent).toBeNull();
  });

  it('calls two raised signals two nights running very unusual', () => {
    const nights = usual();
    const yesterday = addDays(TODAY, -1);
    nights.restingHeartRate.push(night(61, yesterday), night(62));
    nights.respiration.push(night(15.5, yesterday), night(15.6));
    const result = computeBodySignals({ day: TODAY, nights });
    expect(result.level).toBe('veryUnusual');
    expect(result.nightsInARow).toBe(2);
  });

  it('needs the minimum change even when the person barely varies', () => {
    const nights: BodySignalNights = {
      restingHeartRate: [...history(55, 0), night(57.5)],
      respiration: [...history(14, 0), night(14.6)],
    };
    const result = computeBodySignals({ day: TODAY, nights });
    expect(result.level).toBe('normal');
  });

  it('is learning until the usual has enough nights', () => {
    const nights: BodySignalNights = {
      restingHeartRate: [...history(55, 1).slice(0, 5), night(62)],
      hrv: [...history(60, 3).slice(0, 5), night(40)],
    };
    const result = computeBodySignals({ day: TODAY, nights });
    expect(result.level).toBe('learning');
    expect(result.learning).toEqual(['restingHeartRate', 'hrv']);
  });

  it('has no data with nothing from last night', () => {
    const result = computeBodySignals({ day: TODAY, nights: usual() });
    expect(result.level).toBe('noData');
    expect(result.night).toBeNull();
  });

  it('falls back to yesterday when today has not synced yet', () => {
    const nights = usual();
    const yesterday = addDays(TODAY, -1);
    nights.restingHeartRate.push(night(55, yesterday));
    nights.hrv.push(night(61, yesterday));
    const result = computeBodySignals({ day: TODAY, nights });
    expect(result.night).toBe(yesterday);
    expect(result.level).toBe('normal');
  });

  it('leaves the nights just before out of the usual', () => {
    // Three already-raised nights in the gap do not lift the baseline.
    const nights = usual();
    for (let i = 1; i <= 3; i++) {
      nights.restingHeartRate.push(night(64, addDays(TODAY, -i)));
    }
    nights.restingHeartRate.push(night(63));
    nights.hrv.push(night(44));
    const result = computeBodySignals({ day: TODAY, nights });
    const rhr = result.signals.find((s) => s.vital === 'restingHeartRate')!;
    expect(rhr.baseline).toBe(55);
    expect(rhr.raised).toBe(true);
  });

  it('compares a source only with its own history', () => {
    const nights = usual();
    nights.hrv = [...history(60, 3, 'garmin'), night(30, TODAY, 'oura')];
    nights.restingHeartRate.push(night(56));
    const result = computeBodySignals({ day: TODAY, nights });
    expect(result.learning).toContain('hrv');
    expect(result.signals.some((s) => s.vital === 'hrv')).toBe(false);
  });

  it('lists what was logged as explanations, without hiding the result', () => {
    const nights = usual();
    nights.restingHeartRate.push(night(62));
    nights.hrv.push(night(44));
    const result = computeBodySignals({
      day: TODAY,
      nights,
      context: { alcoholGrams: 28.4, hardTraining: true, lutealPhase: true },
    });
    expect(result.level).toBe('unusual');
    expect(result.explanations).toEqual([
      { kind: 'alcohol', grams: 28 },
      { kind: 'hardTraining' },
      { kind: 'lutealPhase' },
    ]);
  });

  it('does not name the luteal phase for vitals it does not move', () => {
    const nights = usual();
    nights.hrv.push(night(44));
    nights.respiration.push(night(15.6));
    const result = computeBodySignals({
      day: TODAY,
      nights,
      context: { alcoholGrams: 5, lutealPhase: true },
    });
    expect(result.level).toBe('unusual');
    expect(result.explanations).toEqual([]);
  });
});

describe('bodySignalAlertNights', () => {
  it('counts nights in a row as one alert, from its first night', () => {
    const nights = usual();
    for (const day of [addDays(TODAY, -2), addDays(TODAY, -1)]) {
      nights.restingHeartRate.push(night(63, day));
      nights.hrv.push(night(42, day));
    }
    const alerts = bodySignalAlertNights(nights, addDays(TODAY, -3), TODAY);
    expect(alerts).toEqual([
      { night: addDays(TODAY, -2), raised: ['restingHeartRate', 'hrv'] },
    ]);
  });

  it('finds nothing in ordinary nights', () => {
    const nights = usual();
    nights.restingHeartRate.push(night(56, addDays(TODAY, -1)));
    nights.hrv.push(night(58, addDays(TODAY, -1)));
    expect(bodySignalAlertNights(nights, addDays(TODAY, -3), TODAY)).toEqual(
      []
    );
  });
});

describe('bodySignalAccuracy', () => {
  const alert = (daysAgo: number) => ({
    night: addDays(TODAY, -daysAgo),
    raised: ['restingHeartRate' as const, 'hrv' as const],
  });

  it('counts an alert followed by a symptom within three days', () => {
    const result = bodySignalAccuracy({
      alerts: [alert(30), alert(10)],
      symptomDays: [addDays(TODAY, -27)],
      today: TODAY,
    });
    expect(result.alerts).toBe(2);
    expect(result.followed).toBe(1);
    expect(result.recent.map((r) => r.followed)).toEqual([false, true]);
  });

  it('leaves out an alert still within its follow-up days', () => {
    const open = bodySignalAccuracy({
      alerts: [alert(1)],
      symptomDays: [],
      today: TODAY,
    });
    expect(open.alerts).toBe(0);
    expect(open.recent[0]?.followed).toBeNull();
    const followed = bodySignalAccuracy({
      alerts: [alert(1)],
      symptomDays: [TODAY],
      today: TODAY,
    });
    expect(followed).toMatchObject({ alerts: 1, followed: 1 });
  });

  it('a symptom four days later does not count', () => {
    const result = bodySignalAccuracy({
      alerts: [alert(20)],
      symptomDays: [addDays(TODAY, -16)],
      today: TODAY,
    });
    expect(result).toMatchObject({ alerts: 1, followed: 0 });
  });
});
