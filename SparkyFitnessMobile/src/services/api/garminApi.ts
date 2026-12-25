import {
  GARMIN_PERSONAL_PROVIDER_TYPE,
  type FixPastTreadmillRunsRequest,
  type GarminTreadmillPace,
  type PastTreadmillRuns,
  type RunTreadmillPace,
} from '@workspace/shared';

import { apiFetch } from './apiClient';

const SERVICE = 'Garmin API';

interface GarminStatusResponse {
  isLinked: boolean;
  /** `garmin` (sign-in) or `garmin_personal` (Personal API key). */
  providerType?: string;
}

export type PushRunWorkoutResult =
  | { status: 'no_workout' }
  | {
      status: 'pushed';
      workoutId: number | string;
      date: string;
      name: string;
      steps: number;
    };

export type PushRunWeekResult =
  | { status: 'no_workout' }
  | {
      status: 'pushed';
      workouts: {
        date: string;
        name: string;
        workoutId: number | string;
        replaced: boolean;
      }[];
    };

/** Sends the program's workouts for the coming week to Garmin Connect. */
export const pushRunWeekToGarmin = (
  indoor = false,
  scope: 'week' | 'program' = 'week'
): Promise<PushRunWeekResult> =>
  apiFetch<PushRunWeekResult>({
    endpoint: '/api/integrations/garmin/push-run-week',
    serviceName: SERVICE,
    operation: 'send run week to Garmin',
    method: 'POST',
    body: {
      ...(indoor ? { indoor } : {}),
      ...(scope === 'program' ? { scope } : {}),
    },
  });

export interface PushStrengthWorkoutResult {
  status: 'pushed';
  workoutId: number | string;
  date: string;
  name: string;
  exercises: number;
  /** Exercises Garmin's catalog had no name for; they go up as generic steps. */
  unmatched: string[];
}

/**
 * Whether workouts can be sent to Garmin Connect: an account linked by
 * sign-in. A Personal API key connection is read-only, so it cannot.
 */
export const fetchGarminLinked = async (): Promise<boolean> => {
  const status = await apiFetch<GarminStatusResponse>({
    endpoint: '/api/integrations/garmin/status',
    serviceName: SERVICE,
    operation: 'fetch Garmin status',
  });
  return (
    Boolean(status.isLinked) &&
    status.providerType !== GARMIN_PERSONAL_PROVIDER_TYPE
  );
};

/** The belt pace used for synced treadmill runs; null when it is off. */
export const fetchGarminTreadmillPace = (): Promise<GarminTreadmillPace> =>
  apiFetch<GarminTreadmillPace>({
    endpoint: '/api/integrations/garmin/treadmill-pace',
    serviceName: SERVICE,
    operation: 'fetch treadmill pace',
  });

/** Treadmill runs in the diary that the belt pace would change. */
export const fetchPastTreadmillRuns = (): Promise<PastTreadmillRuns> =>
  apiFetch<PastTreadmillRuns>({
    endpoint: '/api/integrations/garmin/treadmill-pace/past-runs',
    serviceName: SERVICE,
    operation: 'fetch past treadmill runs',
  });

export const fixPastTreadmillRuns = (
  body: FixPastTreadmillRunsRequest
): Promise<{ fixed: number }> =>
  apiFetch<{ fixed: number }>({
    endpoint: '/api/integrations/garmin/treadmill-pace/past-runs',
    serviceName: SERVICE,
    operation: 'fix past treadmill runs',
    method: 'POST',
    body,
  });

/** The belt pace one treadmill run was worked out with. */
export const fetchRunTreadmillPace = (
  entryId: string
): Promise<RunTreadmillPace> =>
  apiFetch<RunTreadmillPace>({
    endpoint: `/api/integrations/garmin/treadmill-pace/runs/${encodeURIComponent(entryId)}`,
    serviceName: SERVICE,
    operation: 'fetch the belt pace of a run',
  });

export const saveRunTreadmillPace = (
  entryId: string,
  secPerKm: number | null
): Promise<RunTreadmillPace> =>
  apiFetch<RunTreadmillPace>({
    endpoint: `/api/integrations/garmin/treadmill-pace/runs/${encodeURIComponent(entryId)}`,
    serviceName: SERVICE,
    operation: 'save the belt pace of a run',
    method: 'PUT',
    body: { secPerKm },
  });

export const saveGarminTreadmillPace = (
  secPerKm: number | null
): Promise<GarminTreadmillPace> =>
  apiFetch<GarminTreadmillPace>({
    endpoint: '/api/integrations/garmin/treadmill-pace',
    serviceName: SERVICE,
    operation: 'save treadmill pace',
    method: 'PUT',
    body: { secPerKm },
  });

/** Sends the run program's next workout to Garmin Connect, scheduled on `date`. */
export const pushRunWorkoutToGarmin = (
  date: string,
  indoor = false
): Promise<PushRunWorkoutResult> =>
  apiFetch<PushRunWorkoutResult>({
    endpoint: '/api/integrations/garmin/push-run-workout',
    serviceName: SERVICE,
    operation: 'send run workout to Garmin',
    method: 'POST',
    body: indoor ? { date, indoor } : { date },
  });

/** Sends a saved strength workout to Garmin Connect, scheduled on `date`. */
export const pushStrengthWorkoutToGarmin = (
  presetId: string,
  date: string
): Promise<PushStrengthWorkoutResult> =>
  apiFetch<PushStrengthWorkoutResult>({
    endpoint: '/api/integrations/garmin/push-strength-workout',
    serviceName: SERVICE,
    operation: 'send strength workout to Garmin',
    method: 'POST',
    body: { preset_id: presetId, date },
  });

export type PushStrengthPlanResult =
  | { status: 'no_workout' }
  | {
      status: 'pushed';
      from: string;
      to: string;
      workouts: {
        name: string;
        workoutId: number | string;
        days: number;
        replaced: boolean;
        unmatched: string[];
      }[];
      skipped: string[];
    };

/** Sends a weekly workout plan to Garmin Connect, on its weekdays for the next few weeks. */
export const pushStrengthPlanToGarmin = (
  planId: string
): Promise<PushStrengthPlanResult> =>
  apiFetch<PushStrengthPlanResult>({
    endpoint: '/api/integrations/garmin/push-strength-plan',
    serviceName: SERVICE,
    operation: 'send workout plan to Garmin',
    method: 'POST',
    body: { plan_id: planId },
  });
