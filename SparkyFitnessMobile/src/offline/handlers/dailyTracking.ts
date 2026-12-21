import { invalidateMedicationEntryCaches } from '../../hooks/invalidateMedicationEntryCaches';
import { queryClient } from '../../hooks/queryClient';
import {
  customMeasurementsRootQueryKey,
  cycleCorrelationsQueryKey,
  dailySummaryRootQueryKey,
  fastingRootQueryKey,
  goalWeightPlanQueryKey,
  latestManualCustomEntriesRootQueryKey,
  latestMeasurementsOnOrBeforeRootQueryKey,
  moodEntriesRootQueryKey,
  routinesQueryKeyRoot,
} from '../../hooks/queryKeys';
import { refreshHealthSyncCache } from '../../hooks/refreshHealthSyncCache';
import {
  saveCustomMeasurement,
  upsertCheckIn,
} from '../../services/api/measurementsApi';
import { setRoutineDone } from '../../services/api/routinesApi';
import { getActiveServerConfig } from '../../services/storage';
import { accountGeneration } from '../accountGeneration';
import {
  CHECK_IN_SAVE,
  CHECK_IN_SAVE_VERSION,
  type CheckInSavePayload,
} from '../checkIns';
import { CACHE_COLLECTIONS } from '../collections';
import {
  CUSTOM_MEASUREMENT_SET,
  CUSTOM_MEASUREMENT_SET_VERSION,
  deleteValueOnServer,
  keepRemovedValue,
  keepSavedValue,
  type CustomMeasurementSetPayload,
} from '../customMeasurements';
import {
  FAST_END,
  FAST_END_VERSION,
  FAST_START,
  FAST_START_VERSION,
  endFastOnServer,
  startFastOnServer,
  type FastEndPayload,
  type FastStartPayload,
} from '../fasting';
import {
  MEDICATION_ENTRY_SAVE,
  MEDICATION_ENTRY_SAVE_VERSION,
  sendMedicationEntryChange,
  type MedicationEntryChange,
} from '../medications';
import {
  MOOD_CHECKIN_SAVE,
  MOOD_CHECKIN_SAVE_VERSION,
  sendMoodChange,
  type MoodCheckinChange,
} from '../mood';
import {
  ROUTINE_TICK,
  ROUTINE_TICK_VERSION,
  type RoutineTickPayload,
} from '../routines';
import { sendResultFromError } from '../syncEngine';
import type { OutboxHandler, OutboxRow, SendContext } from '../types';
import { writeCacheDocument } from '../writeThrough';
import { registerOutboxHandler } from './registry';

/**
 * A handler for one kind: `send` throws for anything but success, and what the
 * error means for the row (try again, sign in, refused) is the queue's own
 * rule. Version 1 is the first shape of every kind here.
 */
function handlerFor(
  kind: string,
  payloadVersion: number,
  send: (row: OutboxRow, context: SendContext | undefined) => Promise<unknown>,
  onSynced: () => void
): OutboxHandler {
  return {
    kind,
    payloadVersion,
    upgrade: (payload) => payload,
    send: async (row, context) => {
      try {
        await send(row, context);
        return { outcome: 'synced' };
      } catch (error) {
        return sendResultFromError(error);
      }
    },
    onSynced,
  };
}

function invalidate(...queryKeys: (readonly unknown[])[]): void {
  for (const queryKey of queryKeys) {
    void queryClient.invalidateQueries({ queryKey });
  }
}

const checkIn = handlerFor(
  CHECK_IN_SAVE,
  CHECK_IN_SAVE_VERSION,
  async (row, context) => {
    const startedUnder = accountGeneration();
    const saved = await upsertCheckIn(
      row.payload as CheckInSavePayload,
      context?.serverConfig
    );
    await writeCacheDocument(
      startedUnder,
      CACHE_COLLECTIONS.checkInDay,
      row.entityId,
      saved
    );
  },
  () => {
    invalidate(
      latestMeasurementsOnOrBeforeRootQueryKey,
      goalWeightPlanQueryKey
    );
    refreshHealthSyncCache(queryClient);
  }
);

const customMeasurement = handlerFor(
  CUSTOM_MEASUREMENT_SET,
  CUSTOM_MEASUREMENT_SET_VERSION,
  async (row, context) => {
    const startedUnder = accountGeneration();
    const payload = row.payload as CustomMeasurementSetPayload;
    if (payload.op === 'delete') {
      const { date, categoryId, entryId } = payload;
      await deleteValueOnServer(payload, context?.serverConfig);
      await keepRemovedValue(startedUnder, date, categoryId, entryId);
      return;
    }
    const saved = await saveCustomMeasurement(
      payload.body,
      context?.serverConfig
    );
    await keepSavedValue(startedUnder, payload.body, saved);
  },
  () => {
    invalidate(latestManualCustomEntriesRootQueryKey);
    refreshHealthSyncCache(queryClient);
  }
);

const routineTick = handlerFor(
  ROUTINE_TICK,
  ROUTINE_TICK_VERSION,
  async (row, context) => {
    const { routineId, date, done } = row.payload as RoutineTickPayload;
    const serverConfig =
      context?.serverConfig ?? (await getActiveServerConfig());
    if (!serverConfig) throw new Error('No server to save the routine to');
    await setRoutineDone(routineId, date, done, serverConfig);
  },
  () =>
    invalidate(
      routinesQueryKeyRoot,
      customMeasurementsRootQueryKey,
      dailySummaryRootQueryKey
    )
);

const refreshFasting = (): void =>
  invalidate(fastingRootQueryKey, dailySummaryRootQueryKey);

const fastStart = handlerFor(
  FAST_START,
  FAST_START_VERSION,
  (row, context) =>
    startFastOnServer(
      row.entityId,
      row.payload as FastStartPayload,
      accountGeneration(),
      context?.serverConfig
    ),
  refreshFasting
);

const fastEnd = handlerFor(
  FAST_END,
  FAST_END_VERSION,
  (row, context) =>
    endFastOnServer(
      row.entityId,
      row.payload as FastEndPayload,
      accountGeneration(),
      context?.serverConfig
    ),
  refreshFasting
);

const moodCheckin = handlerFor(
  MOOD_CHECKIN_SAVE,
  MOOD_CHECKIN_SAVE_VERSION,
  (row, context) =>
    sendMoodChange(
      row.entityId,
      row.payload as MoodCheckinChange,
      context?.serverConfig
    ),
  () => invalidate(moodEntriesRootQueryKey, cycleCorrelationsQueryKey)
);

const medicationEntry = handlerFor(
  MEDICATION_ENTRY_SAVE,
  MEDICATION_ENTRY_SAVE_VERSION,
  (row, context) =>
    sendMedicationEntryChange(
      row.entityId,
      row.payload as MedicationEntryChange,
      context?.serverConfig
    ),
  () => invalidateMedicationEntryCaches(queryClient)
);

/** Makes queued check-ins, ticks, fasts, moods and doses sendable. */
export function registerDailyTrackingHandlers(): void {
  registerOutboxHandler(checkIn);
  registerOutboxHandler(customMeasurement);
  registerOutboxHandler(routineTick);
  registerOutboxHandler(fastStart);
  registerOutboxHandler(fastEnd);
  registerOutboxHandler(moodCheckin);
  registerOutboxHandler(medicationEntry);
}
