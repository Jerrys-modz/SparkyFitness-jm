import { beforeEach, describe, expect, it, vi } from 'vitest';
import preferenceService from '../services/preferenceService.js';
import preferenceRepository from '../models/preferenceRepository.js';
import type { UserPreferencesMutator } from '@workspace/shared';

vi.mock('../models/preferenceRepository.js');

function update(value: unknown) {
  return preferenceService.updateUserPreferences('user-1', 'user-1', {
    nutrient_level_thresholds: value,
  } as unknown as UserPreferencesMutator);
}

describe('nutrient level thresholds preference validation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(preferenceRepository.updateUserPreferences).mockResolvedValue({
      user_id: 'user-1',
    });
    vi.mocked(preferenceRepository.upsertUserPreferences).mockResolvedValue({
      user_id: 'user-1',
    });
  });

  it.each([
    {},
    { usa: { high_min_percent: 15 } },
    { uk: { drink: { sugars: { low_max: 1, portion_high_above: 10 } } } },
  ])('accepts %j', async (value) => {
    await expect(update(value)).resolves.toEqual({ user_id: 'user-1' });
  });

  it.each([
    ['a Low at or above the High', { usa: { low_max_percent: 20 } }],
    [
      'a UK Low above the published High',
      { uk: { food: { salt: { low_max: 2 } } } },
    ],
    ['an unknown key', { usa: { medium: 10 } }],
    ['an unknown nutrient', { uk: { food: { energy: { low_max: 1 } } } }],
    ['a fractional %DV', { usa: { high_min_percent: 12.5 } }],
    ['a negative amount', { uk: { food: { fat: { low_max: -1 } } } }],
    ['more than 100 g', { uk: { food: { fat: { high_above: 101 } } } }],
    ['a string', 'high'],
  ])('rejects %s on update and upsert', async (_name, value) => {
    await expect(update(value)).rejects.toMatchObject({ status: 400 });
    await expect(
      preferenceService.upsertUserPreferences('user-1', {
        user_id: 'user-1',
        nutrient_level_thresholds: value,
      } as unknown as UserPreferencesMutator)
    ).rejects.toMatchObject({ status: 400 });
  });
});
