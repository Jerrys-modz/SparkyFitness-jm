import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import {
  consumeGarminWorkoutDiscarded,
  useActiveWorkoutStore,
} from '../stores/activeWorkoutStore';
import { useAppPreferencesStore } from '../stores/appPreferencesStore';
import { currentGarminPages } from '../services/garminPages';
import { getGarminSync } from '../services/garminSync';
import {
  lastGarminPush,
  setGarminWorkoutTopic,
} from '../services/garminWorkoutFeed';
import { addLog } from '../services/LogService';
import { buildGarminSnapshot } from '../utils/garminSnapshot';
import {
  buildGarminWorkoutTopic,
  GARMIN_NO_WORKOUT,
  GARMIN_WORKOUT_DISCARDED,
} from '../utils/garminWorkoutTopic';
import { isTempSetId } from '../utils/workoutSession';
import { buildWatchWorkoutStartPayload } from './useStartLiveWorkout';
import { usePreferences } from './usePreferences';

type ActiveWorkoutState = ReturnType<typeof useActiveWorkoutStore.getState>;

/**
 * Keeps the Garmin watches' Workout topic in step with the live strength
 * session: built from the same plan the Apple Watch and Wear OS are armed
 * with, so every watch shows the phone's own targets and rest. Each change is
 * published with the last context push, which carries the Goals topic and the
 * owner; the sync sends a watch only the topics it does not hold.
 *
 * Waits while a set still has a temporary id: the watch echoes the set id
 * back when it logs the set, and a temporary one means nothing to the phone.
 */
export function useGarminWorkoutFeed(enabled: boolean): void {
  const { t } = useTranslation();
  const { preferences } = usePreferences();
  const unit: 'kg' | 'lb' =
    preferences?.default_weight_unit === 'lbs' ||
    preferences?.default_weight_unit === 'st_lbs'
      ? 'lb'
      : 'kg';

  useEffect(() => {
    if (!enabled) return;

    const topicFor = (state: ActiveWorkoutState) => {
      const { session } = state;
      if (session == null || session.type !== 'preset') {
        return GARMIN_NO_WORKOUT;
      }
      if (
        session.exercises.some((exercise) =>
          exercise.sets.some((set) => isTempSetId(set.id))
        )
      ) {
        return null;
      }
      return buildGarminWorkoutTopic(
        buildWatchWorkoutStartPayload(
          session,
          t,
          state.watchArmedAt ?? Date.now()
        ),
        { unit }
      );
    };

    const sync = (
      state: ActiveWorkoutState,
      ended?: { discarded: boolean }
    ): void => {
      const topic = ended?.discarded
        ? GARMIN_WORKOUT_DISCARDED
        : topicFor(state);
      if (topic === null || !setGarminWorkoutTopic(topic)) return;
      const garmin = getGarminSync();
      const push = lastGarminPush();
      if (!garmin || !push) return;
      garmin
        .publish(
          buildGarminSnapshot(
            push.context,
            topic,
            currentGarminPages(push.context.offFeatures)
          ),
          push.epoch
        )
        .catch((error: unknown) =>
          addLog(`Garmin workout publish failed: ${String(error)}`, 'WARNING')
        );
    };

    sync(useActiveWorkoutStore.getState());
    // A page turned on or off, or moved, in Settings → Garmin goes to the
    // watch without waiting for the next push.
    const unsubscribePages = useAppPreferencesStore.subscribe((state, prev) => {
      if (
        state.garminPageOrder !== prev.garminPageOrder ||
        state.hiddenGarminPages !== prev.hiddenGarminPages
      ) {
        sync(useActiveWorkoutStore.getState());
      }
    });
    const unsubscribeWorkout = useActiveWorkoutStore.subscribe(
      (state, prev) => {
        if (
          state.session === prev.session &&
          state.steps === prev.steps &&
          state.watchArmedAt === prev.watchArmedAt
        ) {
          return;
        }
        // A session that just ended: a discard tells the watch to drop its
        // recording, a finish lets it keep the activity.
        const endedId =
          prev.sessionId != null && state.sessionId == null
            ? prev.sessionId
            : null;
        sync(
          state,
          endedId != null
            ? { discarded: consumeGarminWorkoutDiscarded(endedId) }
            : undefined
        );
      }
    );
    return () => {
      unsubscribePages();
      unsubscribeWorkout();
    };
  }, [enabled, t, unit]);
}
