import type { CreateMedicationEntryInput } from '@workspace/shared';
import { apiFetch } from '../../src/services/api/apiClient';
import {
  readCheckInDay,
  readLatestCheckIn,
  saveCheckIn,
} from '../../src/offline/checkIns';
import { putCacheRows } from '../../src/offline/cacheStore';
import { CACHE_COLLECTIONS } from '../../src/offline/collections';
import {
  deleteCustomEntry,
  readCustomCategories,
  readCustomEntriesForDay,
  saveCustomEntry,
} from '../../src/offline/customMeasurements';
import { refreshDailyTracking } from '../../src/offline/dailyTracking';
import { setServerKnownUnreachable } from '../../src/offline/connection';
import { __setOfflineDbForTests } from '../../src/offline/db';
import {
  readCurrentFast,
  readFastingHistory,
  saveFastEnd,
  saveFastStart,
} from '../../src/offline/fasting';
import { registerDailyTrackingHandlers } from '../../src/offline/handlers/dailyTracking';
import { __clearOutboxHandlersForTests } from '../../src/offline/handlers/registry';
import {
  addMedicationEntry,
  changeMedicationEntry,
  readMedicationEntries,
  readMedications,
  removeMedicationEntry,
} from '../../src/offline/medications';
import {
  addMoodCheckin,
  changeMoodCheckin,
  readMoodDay,
  readMoodRange,
  removeMoodCheckin,
} from '../../src/offline/mood';
import { listUnconfirmedOutbox } from '../../src/offline/outbox';
import {
  readRoutinesForDay,
  saveRoutineTick,
} from '../../src/offline/routines';
import {
  IDENTITY_COLLECTION,
  IDENTITY_KEY,
  drainOutbox,
} from '../../src/offline/syncEngine';
import type { OfflineDb } from '../../src/offline/types';
import { addDays, getTodayDate } from '../../src/utils/dateUtils';
import { DailyTrackingServer } from '../helpers/dailyTrackingServer';
import { createTestDb } from '../helpers/offlineTestDb';

jest.mock('../../src/services/LogService', () => ({ addLog: jest.fn() }));
jest.mock('../../src/services/storage', () => ({
  getActiveServerConfigId: jest.fn(async () => 's1'),
  getActiveServerConfig: jest.fn(async () => ({
    id: 's1',
    url: 'https://one',
  })),
}));
jest.mock('../../src/services/api/apiClient', () => ({
  apiFetch: jest.fn(),
  normalizeUrl: (url: string) => url,
}));
jest.mock('../../src/hooks/queryClient', () => ({
  queryClient: { invalidateQueries: jest.fn(async () => undefined) },
}));

const SERVER = { id: 's1', url: 'https://one' } as Parameters<
  typeof saveRoutineTick
>[1];
const TODAY = getTodayDate();
const YESTERDAY = addDays(TODAY, -1);
const MED = '22222222-2222-4222-8222-222222222222';
const dose: CreateMedicationEntryInput = {
  medication_id: MED,
  status: 'taken',
  entry_date: TODAY,
};

describe('daily tracking with no connection', () => {
  let db: OfflineDb & { close(): void };
  let server: DailyTrackingServer;

  const waiting = async () => listUnconfirmedOutbox(db, 's1');
  const reconnect = async () => {
    server.link = 'online';
    await drainOutbox('manual');
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    db = await createTestDb();
    __setOfflineDbForTests(db);
    __clearOutboxHandlersForTests();
    registerDailyTrackingHandlers();
    await putCacheRows(db, 's1', IDENTITY_COLLECTION, [
      { key: IDENTITY_KEY, payload: { id: 'u1' } },
    ]);
    server = new DailyTrackingServer();
    server.categories = [
      {
        id: 'daily',
        name: 'Mg',
        measurement_type: 'mg',
        frequency: 'Daily',
        data_type: 'numeric',
      },
      {
        id: 'hourly',
        name: 'Hr',
        measurement_type: 'x',
        frequency: 'Hourly',
        data_type: 'numeric',
      },
    ];
    server.medications = [
      {
        id: MED,
        name: 'Iron',
        display_name: null,
        dose_amount: 5,
        dose_unit: 'mg',
        is_active: true,
        schedules: [],
      },
    ];
    (apiFetch as jest.Mock).mockImplementation(server.answer);
  });

  afterEach(async () => {
    setServerKnownUnreachable(false);
    await drainOutbox('manual');
    __setOfflineDbForTests(null);
    db.close();
  });

  describe('measurements', () => {
    it('keeps a day’s values, shows them and uploads them once', async () => {
      await saveCheckIn({ entryDate: TODAY, weight: 80 });
      await readCheckInDay(TODAY);
      server.link = 'offline';

      await saveCheckIn({ entryDate: TODAY, weight: 81 });
      await saveCheckIn({ entryDate: TODAY, waist: 90 });

      expect(await readCheckInDay(TODAY)).toMatchObject({
        weight: 81,
        waist: 90,
      });
      expect(await readLatestCheckIn(TODAY)).toMatchObject({ weight: 81 });
      expect(await waiting()).toHaveLength(1);

      await reconnect();
      expect(server.checkIns.get(TODAY)).toMatchObject({
        weight: 81,
        waist: 90,
      });
      expect(await waiting()).toHaveLength(0);

      // The saved copy has them as well once nothing waits any more.
      server.link = 'offline';
      expect(await readCheckInDay(TODAY)).toMatchObject({
        weight: 81,
        waist: 90,
      });
    });

    it('reports a day that was never saved instead of an empty one', async () => {
      await readCheckInDay(TODAY);
      server.link = 'offline';
      await expect(readCheckInDay(YESTERDAY)).rejects.toThrow();
    });

    it('does not queue what the server refuses', async () => {
      server.refuse.set('POST /api/measurements/check-in', 400);
      await expect(
        saveCheckIn({ entryDate: TODAY, weight: 80 })
      ).rejects.toThrow('refused');
      expect(await waiting()).toHaveLength(0);
    });

    it('keeps a daily custom value and its removal', async () => {
      await readCustomCategories();
      await readCustomEntriesForDay(TODAY);
      server.link = 'offline';
      await saveCustomEntry({
        category_id: 'daily',
        entry_date: TODAY,
        value: 4,
        source: 'manual',
      });
      const [entry] = await readCustomEntriesForDay(TODAY);
      expect(entry).toMatchObject({ value: '4', category_id: 'daily' });

      await reconnect();
      expect(server.custom).toHaveLength(1);

      server.link = 'offline';
      const [saved] = await readCustomEntriesForDay(TODAY);
      await deleteCustomEntry(saved.id, TODAY);
      expect(await readCustomEntriesForDay(TODAY)).toEqual([]);
      await reconnect();
      expect(server.custom).toEqual([]);
    });

    it('does not keep a reading that a repeat would add twice', async () => {
      await readCustomCategories();
      server.link = 'offline';
      await expect(
        saveCustomEntry({
          category_id: 'hourly',
          entry_date: TODAY,
          value: 4,
          source: 'manual',
        })
      ).rejects.toThrow();
      expect(await waiting()).toHaveLength(0);
    });
  });

  describe('routines', () => {
    it('keeps the last state of a tick and carries it to the next day', async () => {
      await readRoutinesForDay(YESTERDAY);
      server.link = 'offline';
      const tick = { routineId: 'r1', date: YESTERDAY };
      await saveRoutineTick({ ...tick, done: true }, SERVER);
      await saveRoutineTick({ ...tick, done: false }, SERVER);
      await saveRoutineTick({ ...tick, done: true }, SERVER);

      expect((await readRoutinesForDay(YESTERDAY)).routines[0]).toMatchObject({
        done: true,
        streak: 1,
      });
      expect((await readRoutinesForDay(TODAY)).routines[0]).toMatchObject({
        done: null,
        streak: 1,
        due: true,
      });
      expect(await waiting()).toHaveLength(1);

      await reconnect();
      expect([...server.ticks]).toEqual([[`r1|${YESTERDAY}`, true]]);
    });
  });

  describe('fasting', () => {
    const start = {
      startTime: `${YESTERDAY}T18:00:00.000Z`,
      targetEndTime: `${TODAY}T10:00:00.000Z`,
      fastingType: '16:8',
    };

    it('starts and ends a fast on the phone and uploads both in order', async () => {
      await readCurrentFast();
      server.link = 'offline';
      const fast = await saveFastStart(start);
      expect((await readCurrentFast())?.id).toBe(fast.id);

      await saveFastEnd({
        id: fast.id,
        startTime: start.startTime,
        endTime: start.targetEndTime,
      });
      expect(await readCurrentFast()).toBeNull();

      await reconnect();
      expect(server.fasts).toHaveLength(1);
      expect(server.fasts[0]).toMatchObject({
        status: 'COMPLETED',
        client_id: fast.id,
      });
      expect(await waiting()).toHaveLength(0);
    });

    it('lists a fast ended on the phone among the past ones', async () => {
      await readCurrentFast();
      server.link = 'offline';
      const fast = await saveFastStart(start);
      await saveFastEnd({
        id: fast.id,
        startTime: start.startTime,
        endTime: start.targetEndTime,
      });
      await putCacheRows(db, 's1', CACHE_COLLECTIONS.fastingHistory, [
        { key: '20', payload: [] },
      ]);
      const [ended] = await readFastingHistory(10, 0);
      expect(ended).toMatchObject({
        status: 'COMPLETED',
        duration_minutes: 960,
      });
    });

    it('does not start a second fast when only the answer was lost', async () => {
      server.link = 'answer lost';
      await saveFastStart(start);
      expect(await waiting()).toHaveLength(1);
      await reconnect();
      expect(server.fasts).toHaveLength(1);
    });
  });

  describe('moods', () => {
    it('adds, edits and shows a check-in, sent as one entry', async () => {
      await readMoodDay(TODAY);
      server.link = 'offline';
      const entry = await addMoodCheckin({ mood_value: 60, entry_date: TODAY });
      const edited = await changeMoodCheckin(entry.id, {
        notes: 'Better',
        mood_value: 70,
      });
      expect(edited).toMatchObject({ mood_value: 70, notes: 'Better' });
      expect(await readMoodDay(TODAY)).toMatchObject([
        { id: entry.id, mood_value: 70, notes: 'Better' },
      ]);
      expect(await readMoodRange(TODAY, TODAY)).toHaveLength(1);
      expect(await waiting()).toHaveLength(1);

      await reconnect();
      expect(server.moods).toMatchObject([
        { id: entry.id, mood_value: 70, notes: 'Better' },
      ]);
    });

    it('leaves nothing behind when the first upload may have arrived', async () => {
      await readMoodDay(TODAY);
      server.link = 'answer lost';
      const entry = await addMoodCheckin({ mood_value: 60, entry_date: TODAY });
      expect(server.moods).toHaveLength(1);
      await removeMoodCheckin(entry.id);
      expect(await readMoodDay(TODAY)).toEqual([]);
      await reconnect();
      expect(server.moods).toEqual([]);
    });

    it('sends nothing for one added and removed while away', async () => {
      await readMoodDay(TODAY);
      setServerKnownUnreachable(true);
      server.link = 'offline';
      const entry = await addMoodCheckin({ mood_value: 60, entry_date: TODAY });
      await removeMoodCheckin(entry.id);
      expect(await waiting()).toHaveLength(0);
      expect(await readMoodDay(TODAY)).toEqual([]);
    });

    it('moves an edited check-in to its new day', async () => {
      server.moods = [
        {
          id: 'm1',
          entry_date: TODAY,
          mood_value: 50,
          entry_timestamp: `${TODAY}T08:00:00.000Z`,
        },
      ];
      await readMoodDay(YESTERDAY);
      await readMoodDay(TODAY);
      server.link = 'offline';
      await changeMoodCheckin('m1', { entry_date: YESTERDAY });
      expect(await readMoodDay(TODAY)).toEqual([]);
      expect(await readMoodDay(YESTERDAY)).toMatchObject([
        { id: 'm1', mood_value: 50 },
      ]);

      await reconnect();
      server.link = 'offline';
      expect(await readMoodDay(TODAY)).toEqual([]);
      expect(await readMoodDay(YESTERDAY)).toMatchObject([{ id: 'm1' }]);
    });
  });

  describe('medication doses', () => {
    const today = { fromDate: TODAY, toDate: TODAY };

    beforeEach(async () => {
      await readMedications();
      await readMedicationEntries({ fromDate: YESTERDAY, toDate: TODAY });
    });

    it('logs a dose with the medication’s name and amount', async () => {
      server.link = 'offline';
      const entry = await addMedicationEntry(dose);
      expect(await readMedicationEntries(today)).toMatchObject([
        {
          id: entry.id,
          status: 'taken',
          med_name_snapshot: 'Iron',
          dose_amount_snapshot: 5,
          dose_unit_snapshot: 'mg',
        },
      ]);
      expect(await readMedications({ activeOnly: true })).toHaveLength(1);

      await reconnect();
      expect(server.doses).toMatchObject([{ id: entry.id, status: 'taken' }]);
      // The time it was taken, not the time it was uploaded.
      expect(server.doses[0].taken_at).toEqual(expect.any(String));
    });

    it('logs a dose once when an upload’s answer is lost', async () => {
      server.link = 'offline';
      await addMedicationEntry(dose);
      server.link = 'answer lost';
      await drainOutbox('manual');
      expect(server.doses).toHaveLength(1);
      await reconnect();
      expect(server.doses).toHaveLength(1);
      expect(await waiting()).toHaveLength(0);
    });

    it('deletes a dose whose upload may already have arrived', async () => {
      server.link = 'offline';
      const entry = await addMedicationEntry(dose);
      server.link = 'answer lost';
      await drainOutbox('manual');
      server.link = 'offline';
      await removeMedicationEntry(entry.id);
      expect(await readMedicationEntries(today)).toEqual([]);
      await reconnect();
      expect(server.doses).toEqual([]);
    });

    it('changes and removes a dose the server has', async () => {
      server.doses = [
        { id: 'd1', ...dose, taken_at: `${TODAY}T08:00:00.000Z` },
      ];
      await readMedicationEntries(today);
      server.link = 'offline';
      await changeMedicationEntry('d1', { status: 'skipped' });
      expect(await readMedicationEntries(today)).toMatchObject([
        { id: 'd1', status: 'skipped' },
      ]);
      await reconnect();
      expect(server.doses).toMatchObject([{ id: 'd1', status: 'skipped' }]);

      server.link = 'offline';
      await removeMedicationEntry('d1');
      await reconnect();
      expect(server.doses).toEqual([]);
    });

    it('does not turn days it never saved into missed doses', async () => {
      server.link = 'offline';
      await expect(
        readMedicationEntries({ fromDate: addDays(TODAY, -5), toDate: TODAY })
      ).rejects.toThrow();
    });
  });

  it('saves what the screens need while there is a connection', async () => {
    server.moods = [
      {
        id: 'm1',
        entry_date: YESTERDAY,
        mood_value: 50,
        entry_timestamp: `${YESTERDAY}T08:00:00.000Z`,
      },
    ];
    server.doses = [{ id: 'd1', ...dose, taken_at: `${TODAY}T08:00:00.000Z` }];
    // Some routes are not on this server: the others are saved all the same.
    await expect(refreshDailyTracking(db, 's1')).rejects.toThrow();
    server.link = 'offline';

    expect(await readCheckInDay(YESTERDAY)).toEqual({});
    expect(await readCustomCategories()).toHaveLength(2);
    expect(await readMoodRange(addDays(TODAY, -6), TODAY)).toHaveLength(1);
    expect(
      await readMedicationEntries({
        fromDate: addDays(TODAY, -13),
        toDate: TODAY,
      })
    ).toHaveLength(1);
    expect((await readRoutinesForDay(TODAY)).routines).toHaveLength(1);
    expect(await readCurrentFast()).toBeNull();
  });
});
