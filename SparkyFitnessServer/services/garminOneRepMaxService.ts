import {
  addDays,
  epleyOneRepMaxKg,
  todayInZone,
  type GarminOneRepMaxPushResponse,
} from '@workspace/shared';
import garminConnectService from '../integrations/garminconnect/garminConnectService.js';
import { getBestSets } from '../models/garminOneRepMaxRepository.js';
import { loadUserTimezone } from '../utils/timezoneLoader.js';

/** Older lifts say little about what someone can lift now. */
const LOOKBACK_DAYS = 90;
/** What Garmin accepts, in kg; a heavier estimate is left out. */
const GARMIN_MAX_KG = 453.5;
/** What the Garmin service takes in one request. */
const MAX_EXERCISES = 200;

/**
 * Sends the best estimated one-rep max of the last 90 days per exercise to
 * Garmin, which bases "% of 1RM" workout targets on them. A higher value
 * already on Garmin stays.
 */
export async function pushOneRepMaxes(
  userId: string
): Promise<GarminOneRepMaxPushResponse> {
  const today = todayInZone(await loadUserTimezone(userId));
  const sets = await getBestSets(userId, addDays(today, -LOOKBACK_DAYS));
  const entries = sets
    .map((set) => ({
      name: set.name.slice(0, 200),
      one_rep_max_kg: epleyOneRepMaxKg(set.weight_kg, set.reps),
      weight_kg: set.weight_kg,
      reps: set.reps,
    }))
    .filter((e) => e.one_rep_max_kg > 0 && e.one_rep_max_kg <= GARMIN_MAX_KG)
    .slice(0, MAX_EXERCISES);
  if (entries.length === 0) return { sent: [], kept: [], not_on_garmin: [] };
  const results = await garminConnectService.pushOneRepMaxes(userId, entries);
  const named = (status: string) =>
    results.filter((r) => r.status === status).map((r) => r.name);
  return {
    sent: named('sent'),
    kept: named('kept'),
    not_on_garmin: named('not_on_garmin'),
  };
}
