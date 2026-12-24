/** 2:00 to 25:00 per km: outside it the number is a typo, not a run. */
export const TREADMILL_PACE_MIN_SEC_PER_KM = 120;
export const TREADMILL_PACE_MAX_SEC_PER_KM = 1500;

const KM_PER_UNIT = { km: 1, miles: 1.609344 } as const;
type PaceUnit = keyof typeof KM_PER_UNIT;

/**
 * A typed belt pace ("12:00", or "12" for whole minutes) per km or mile, as
 * seconds per km. Null when it is not a pace a treadmill runs at.
 */
export function parseTreadmillPace(
  text: string,
  unit: PaceUnit
): number | null {
  const match = /^(\d{1,2})(?::([0-5]\d))?$/.exec(text.trim());
  if (!match) return null;
  const secPerKm =
    (Number(match[1]) * 60 + Number(match[2] ?? 0)) / KM_PER_UNIT[unit];
  return secPerKm >= TREADMILL_PACE_MIN_SEC_PER_KM &&
    secPerKm <= TREADMILL_PACE_MAX_SEC_PER_KM
    ? secPerKm
    : null;
}

/** A stored belt pace as m:ss per km or mile, as it was typed. */
export function formatTreadmillPace(secPerKm: number, unit: PaceUnit): string {
  const seconds = Math.round(secPerKm * KM_PER_UNIT[unit]);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
