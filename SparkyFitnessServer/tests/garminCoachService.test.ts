import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../models/garminCoachRepository.js', () => ({
  coachWorkoutsAreFresh: vi.fn(),
  replaceCoachWorkouts: vi.fn(),
}));
vi.mock('../models/garminOneRepMaxRepository.js', () => ({
  getBestSets: vi.fn(),
}));
vi.mock('../integrations/garminconnect/garminConnectService.js', () => ({
  default: { fetchCoachWorkouts: vi.fn(), pushOneRepMaxes: vi.fn() },
}));
vi.mock('../utils/timezoneLoader.js', () => ({
  loadUserTimezone: vi.fn(async () => 'UTC'),
}));
vi.mock('../config/logging.js', () => ({ log: vi.fn() }));

import * as repo from '../models/garminCoachRepository.js';
import { getBestSets } from '../models/garminOneRepMaxRepository.js';
import garminConnectService from '../integrations/garminconnect/garminConnectService.js';
import { syncCoachWorkouts } from '../services/garminCoachService.js';
import { pushOneRepMaxes } from '../services/garminOneRepMaxService.js';

const TODAY = '2026-12-31';
const workout = (date: string) => ({
  uuid: 'w',
  date,
  name: 'Threshold Run',
  sport: 'running' as const,
  minutes: 45,
  hard: true,
});

beforeEach(() => {
  vi.resetAllMocks();
});

describe('syncCoachWorkouts', () => {
  it('leaves today alone when Garmin did not answer for it', async () => {
    vi.mocked(garminConnectService.fetchCoachWorkouts).mockResolvedValue({
      workouts: [workout('2027-01-02')],
      rest_days: [],
    });
    await syncCoachWorkouts('u', TODAY, { scheduled: false });
    expect(repo.replaceCoachWorkouts).toHaveBeenCalledWith(
      'u',
      TODAY,
      [expect.objectContaining({ workout_date: '2027-01-02', is_hard: true })],
      false
    );
  });

  it('clears today when Garmin made it a rest day', async () => {
    vi.mocked(garminConnectService.fetchCoachWorkouts).mockResolvedValue({
      workouts: [],
      rest_days: [TODAY],
    });
    await syncCoachWorkouts('u', TODAY, { scheduled: false });
    expect(repo.replaceCoachWorkouts).toHaveBeenCalledWith(
      'u',
      TODAY,
      [],
      true
    );
  });

  it('skips a scheduled read while the last one is fresh', async () => {
    vi.mocked(repo.coachWorkoutsAreFresh).mockResolvedValue(true);
    await syncCoachWorkouts('u', TODAY, { scheduled: true });
    expect(garminConnectService.fetchCoachWorkouts).not.toHaveBeenCalled();
  });

  it('never fails the sync, and keeps the stored plan', async () => {
    vi.mocked(garminConnectService.fetchCoachWorkouts).mockRejectedValue(
      new Error('404')
    );
    await expect(
      syncCoachWorkouts('u', TODAY, { scheduled: false })
    ).resolves.toBeUndefined();
    expect(repo.replaceCoachWorkouts).not.toHaveBeenCalled();
  });
});

describe('pushOneRepMaxes', () => {
  it('sends the estimate with the set it comes from', async () => {
    vi.mocked(getBestSets).mockResolvedValue([
      { name: 'Barbell Bench Press', weight_kg: 90, reps: 3 },
      { name: 'Sled', weight_kg: 460, reps: 1 },
    ]);
    vi.mocked(garminConnectService.pushOneRepMaxes).mockResolvedValue([
      { name: 'Barbell Bench Press', status: 'sent' },
    ]);
    expect(await pushOneRepMaxes('u')).toEqual({
      sent: ['Barbell Bench Press'],
      kept: [],
      not_on_garmin: [],
    });
    const [, entries] = vi.mocked(garminConnectService.pushOneRepMaxes).mock
      .calls[0]!;
    expect(entries).toHaveLength(1);
    expect(entries[0]!.one_rep_max_kg).toBeCloseTo(99, 5);
  });

  it('does not call Garmin with nothing to send', async () => {
    vi.mocked(getBestSets).mockResolvedValue([]);
    await pushOneRepMaxes('u');
    expect(garminConnectService.pushOneRepMaxes).not.toHaveBeenCalled();
  });
});
