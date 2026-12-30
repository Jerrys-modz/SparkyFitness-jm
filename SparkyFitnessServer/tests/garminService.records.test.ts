import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays, todayInZone } from '@workspace/shared';

vi.mock('../utils/timezoneLoader.js', () => ({
  loadUserTimezone: vi.fn().mockResolvedValue('UTC'),
}));
vi.mock('../services/measurementService.js', () => ({
  default: { processHealthData: vi.fn().mockResolvedValue({}) },
}));
vi.mock('../services/garmin/garminHealthProcessor.js', () => ({
  processGarminHealthAndWellnessData: vi.fn().mockResolvedValue({}),
  processGarminSleepData: vi.fn().mockResolvedValue({}),
  processGarminNutritionData: vi
    .fn()
    .mockResolvedValue({ processedEntries: 0 }),
}));
vi.mock('../services/garmin/garminActivityProcessor.js', () => ({
  processActivitiesAndWorkouts: vi
    .fn()
    .mockResolvedValue({ processedEntries: 0, failedDefinitions: 0 }),
  processGarminWorkoutSession: vi.fn(),
  processGarminWorkoutDefinition: vi.fn(),
  processGarminSimpleActivity: vi.fn(),
}));
vi.mock('../models/garminRecordRepository.js', () => ({
  listKnownEcgIds: vi.fn().mockResolvedValue(['known']),
}));
vi.mock('../services/garmin/garminRecordProcessor.js', () => ({
  processGarminRecords: vi.fn().mockResolvedValue({ processedEntries: 2 }),
}));

import garminConnectService from '../integrations/garminconnect/garminConnectService.js';
import { syncGarminData } from '../services/garminService.js';

const today = todayInZone('UTC');
const current = { start: addDays(today, -6), end: today };
const older = { start: addDays(today, -13), end: addDays(today, -7) };

describe('Garmin sync: records', () => {
  const fetchRecords = () =>
    vi.spyOn(garminConnectService, 'fetchGarminRecordsChunk');

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(
      garminConnectService,
      'fetchGarminHealthAndWellnessChunk'
    ).mockResolvedValue({ data: {} });
    vi.spyOn(
      garminConnectService,
      'fetchGarminActivitiesAndWorkoutsChunk'
    ).mockResolvedValue({ activities: [], workouts: [] });
    vi.spyOn(
      garminConnectService,
      'fetchGarminNutritionDiaryChunk'
    ).mockResolvedValue({ nutrition_data: [] });
    vi.spyOn(garminConnectService, 'getGarminDateChunks').mockReturnValue([
      older,
      current,
    ]);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reads the newest days first and the standing records once', async () => {
    const fetch = fetchRecords().mockResolvedValue({ records: [] });
    const result = await syncGarminData('user-1', 'manual');
    expect(fetch.mock.calls).toEqual([
      [
        'user-1',
        current.start,
        current.end,
        { includeCurrent: true, knownEcgIds: ['known'] },
      ],
      [
        'user-1',
        older.start,
        older.end,
        { includeCurrent: false, knownEcgIds: ['known'] },
      ],
    ]);
    expect(result.records).toEqual({ processedEntries: 4 });
  });

  it('stops at a rate limit and keeps what came with it', async () => {
    const fetch = fetchRecords().mockResolvedValue({
      records: [],
      rate_limited: true,
    });
    const result = await syncGarminData('user-1', 'manual');
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(result.records).toEqual({ processedEntries: 2 });
  });

  it.each([
    ['fails', () => fetchRecords().mockRejectedValue(new Error('boom'))],
    [
      'comes from an older Garmin service',
      () => fetchRecords().mockResolvedValue(null),
    ],
  ])('does not fail the sync when it %s', async (_name, arrange) => {
    arrange();
    const result = await syncGarminData('user-1', 'manual');
    expect(result.records).toEqual({ processedEntries: 0 });
    expect(JSON.stringify(result)).not.toContain('boom');
  });
});
