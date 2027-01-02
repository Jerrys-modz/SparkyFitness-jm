import { GARMIN_PERSONAL_PROVIDER_TYPE } from '@workspace/shared';
import { getActiveServerConfigId } from '../storage';
import { apiFetch } from './apiClient';

const SERVICE = 'Garmin API';

interface GarminStatusResponse {
  isLinked: boolean;
  /** `garmin` (sign-in) or `garmin_personal` (Personal API key). */
  providerType?: string;
  /** Opaque; changes when another Garmin account is linked. Absent from an older server. */
  accountKey?: string;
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

const fetchGarminStatus = (): Promise<GarminStatusResponse> =>
  apiFetch<GarminStatusResponse>({
    endpoint: '/api/integrations/garmin/status',
    serviceName: SERVICE,
    operation: 'fetch Garmin status',
  });

/** Whether Garmin data syncs in, by sign-in or by Personal API key. */
export const fetchGarminConnected = async (): Promise<boolean> =>
  Boolean((await fetchGarminStatus()).isLinked);

export interface GarminLink {
  /**
   * Whether workouts can be sent to Garmin Connect: an account linked by
   * sign-in. A Personal API key connection is read-only, so it cannot.
   */
  canSend: boolean;
  /** Which Garmin account it is, or null when the server does not say. */
  accountKey: string | null;
  /** The saved server that answered. */
  serverId: string | null;
}

export const fetchGarminLink = async (): Promise<GarminLink> => {
  const serverId = await getActiveServerConfigId();
  const status = await fetchGarminStatus();
  return {
    canSend:
      Boolean(status.isLinked) &&
      status.providerType !== GARMIN_PERSONAL_PROVIDER_TYPE,
    accountKey: status.accountKey ?? null,
    serverId,
  };
};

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
