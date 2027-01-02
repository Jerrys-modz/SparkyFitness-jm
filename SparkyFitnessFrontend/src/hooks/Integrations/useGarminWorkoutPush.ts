import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  GARMIN_PERSONAL_PROVIDER_TYPE,
  garminSendNotes,
  type GarminSendNote,
} from '@workspace/shared';
import { garminKeys } from '@/api/keys/integrations';
import {
  pushRunWeekToGarmin,
  pushRunWorkoutToGarmin,
  pushStrengthPlanToGarmin,
  pushStrengthWorkoutToGarmin,
} from '@/api/Integrations/integrations';
import { fetchGarminStatus } from '@/api/Settings/externalProviderService';
import { useToast } from '@/hooks/use-toast';
import { rememberProgramSentToGarmin } from './useGarminProgramSent';

/**
 * Whether workouts can be sent to Garmin Connect: a Garmin account linked by
 * sign-in. A Personal API key connection is read-only, so it cannot (shares
 * the status query's cache).
 */
export const useGarminLinked = (enabled: boolean): boolean => {
  const { data } = useQuery({
    queryKey: garminKeys.status,
    queryFn: fetchGarminStatus,
    enabled,
  });
  return (
    Boolean(data?.isLinked) &&
    data?.providerType !== GARMIN_PERSONAL_PROVIDER_TYPE
  );
};

/** The hint of a finished send, plus what else the person should know about it. */
const useSentDescription = () => {
  const { t } = useTranslation();
  const word = (note: GarminSendNote): string => {
    switch (note.id) {
      case 'remaining':
        return t(
          'garminPush.remaining',
          '{{count}} workouts are still to send.',
          { count: note.count }
        );
      case 'stopped':
        switch (note.reason) {
          case 'sign_in_needed':
            return t(
              'garminPush.stoppedSignIn',
              'Garmin needs you to sign in again. Then send again to add the rest.'
            );
          case 'rate_limited':
            return t(
              'garminPush.stoppedRateLimit',
              'Garmin asked to slow down. Wait a while, then send again to add the rest.'
            );
          case 'link_removed':
          case 'link_changed':
            return t(
              'garminPush.stoppedLink',
              'Your Garmin connection changed during the send. Check it, then send again to add the rest.'
            );
          default:
            return t(
              'garminPush.stoppedGarmin',
              'Garmin stopped answering. Send again to add the rest.'
            );
        }
      case 'skipped':
        return t(
          'garminPush.skipped',
          'Not sent: {{names}}. A workout needs exercises, must not be too long, and cannot hold a weighted carry.',
          { names: note.names.join(', ') }
        );
      case 'superseded':
        return t(
          'garminPush.superseded',
          'A newer send was already on Garmin, so that one was kept.'
        );
      case 'keptExisting':
        return t(
          'garminPush.keptExisting',
          'Garmin already had a workout with the same name that SparkyFitness did not send. It was left as it is, and the new one was added next to it.'
        );
    }
  };
  return (hint: string, sent: Parameters<typeof garminSendNotes>[0]) =>
    [hint, ...garminSendNotes(sent).map(word)].join(' ');
};

/** Sends the next run program workout to Garmin Connect and says how it went. */
export const usePushRunWorkoutToGarminMutation = () => {
  const { t } = useTranslation();
  const { toast } = useToast();
  const describe = useSentDescription();
  return useMutation({
    mutationFn: ({ date, indoor }: { date: string; indoor?: boolean }) =>
      pushRunWorkoutToGarmin(date, indoor),
    onSuccess: (result) => {
      if (result.status === 'pushed') {
        toast({
          title: t(
            'trainingPrograms.banner.garminSent',
            'Sent to Garmin Connect'
          ),
          description: describe(
            t(
              'trainingPrograms.banner.garminSentHint',
              '{{name}} will reach your watch with its next sync, under Training → Workouts.',
              { name: result.name }
            ),
            { workouts: [result] }
          ),
        });
      } else {
        toast({
          title: t(
            'trainingPrograms.banner.garminNothing',
            'No workout to send'
          ),
        });
      }
    },
    meta: {
      errorMessage: t(
        'trainingPrograms.banner.garminError',
        'Could not send the workout to Garmin Connect.'
      ),
    },
  });
};

/**
 * Sends the coming week of run program workouts to Garmin Connect, or with
 * `scope: 'program'` every workout the program has left.
 */
export const usePushRunWeekToGarminMutation = (
  scope: 'week' | 'program' = 'week'
) => {
  const { t } = useTranslation();
  const { toast } = useToast();
  const describe = useSentDescription();
  return useMutation({
    mutationFn: (indoor: boolean) => pushRunWeekToGarmin(indoor, scope),
    onSuccess: (result) => {
      if (scope === 'program' && result.status === 'pushed') {
        const lastDay = result.workouts
          .map((w) => w.date)
          .reduce((a, b) => (a > b ? a : b), '');
        if (lastDay) rememberProgramSentToGarmin(lastDay);
      }
      if (result.status === 'pushed') {
        toast({
          title: result.partial
            ? t('garminPush.sentPartly', 'Partly sent to Garmin Connect')
            : t(
                'trainingPrograms.banner.garminWeekSent',
                'Sent to Garmin Connect'
              ),
          description: describe(
            t(
              'trainingPrograms.banner.garminWeekSentHint',
              '{{count}} workouts are on your Garmin calendar and will reach your watch with its next sync.',
              { count: result.workouts.length }
            ),
            result
          ),
        });
      } else {
        toast({
          title: t(
            'trainingPrograms.banner.garminNothing',
            'No workout to send'
          ),
        });
      }
    },
    meta: {
      errorMessage: t(
        'trainingPrograms.banner.garminError',
        'Could not send the workout to Garmin Connect.'
      ),
    },
  });
};

/** Sends a saved strength workout to Garmin Connect and says how it went. */
export const usePushStrengthWorkoutToGarminMutation = () => {
  const { t } = useTranslation();
  const { toast } = useToast();
  const describe = useSentDescription();
  return useMutation({
    mutationFn: ({
      presetId,
      date,
    }: {
      presetId: string | number;
      date: string;
    }) => pushStrengthWorkoutToGarmin(presetId, date),
    onSuccess: (result) => {
      toast({
        title: t('workoutPresetsManager.garminSent', 'Sent to Garmin Connect'),
        description: describe(
          result.unmatched.length > 0
            ? t(
                'workoutPresetsManager.garminSentUnmatched',
                '{{name}} will reach your watch with its next sync. Garmin has no exact match for: {{exercises}}. They are sent as generic steps with their names as notes.',
                { name: result.name, exercises: result.unmatched.join(', ') }
              )
            : t(
                'workoutPresetsManager.garminSentHint',
                '{{name}} will reach your watch with its next sync, under Training → Workouts.',
                { name: result.name }
              ),
          { workouts: [result] }
        ),
      });
    },
    meta: {
      errorMessage: t(
        'workoutPresetsManager.garminError',
        'Could not send the workout to Garmin Connect.'
      ),
    },
  });
};

/** Sends a weekly workout plan to Garmin Connect and says how it went. */
export const usePushStrengthPlanToGarminMutation = () => {
  const { t } = useTranslation();
  const { toast } = useToast();
  const describe = useSentDescription();
  return useMutation({
    mutationFn: ({
      planId,
      weeks,
    }: {
      planId: string | number;
      weeks?: number;
    }) => pushStrengthPlanToGarmin(planId, weeks),
    onSuccess: (result) => {
      if (result.status === 'pushed') {
        const days = result.workouts.reduce((sum, w) => sum + w.days, 0);
        const unmatched = [
          ...new Set(result.workouts.flatMap((w) => w.unmatched)),
        ];
        toast({
          title: result.partial
            ? t('garminPush.sentPartly', 'Partly sent to Garmin Connect')
            : t('workoutPlansManager.garminSent', 'Sent to Garmin Connect'),
          description: describe(
            unmatched.length > 0
              ? t(
                  'workoutPlansManager.garminSentUnmatched',
                  '{{days}} workouts from {{from}} to {{to}} are on your Garmin calendar. Garmin has no exact match for: {{exercises}}. They are sent as generic steps with their names as notes.',
                  {
                    days,
                    from: result.from,
                    to: result.to,
                    exercises: unmatched.join(', '),
                  }
                )
              : t(
                  'workoutPlansManager.garminSentHint',
                  '{{days}} workouts from {{from}} to {{to}} are on your Garmin calendar and will reach your watch with its next sync.',
                  { days, from: result.from, to: result.to }
                ),
            result
          ),
        });
      } else {
        toast({
          title: t('workoutPlansManager.garminNothing', 'No workout to send'),
        });
      }
    },
    meta: {
      errorMessage: t(
        'workoutPlansManager.garminError',
        'Could not send the plan to Garmin Connect.'
      ),
    },
  });
};
