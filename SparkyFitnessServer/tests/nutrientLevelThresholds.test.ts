import { describe, expect, it } from 'vitest';
import {
  applyNutrientLevelThresholds,
  nutrientLevelThresholdsAreCustom,
  resolveNutrientLevelThresholds,
  ukNutrientLevels,
  usaNutrientLevels,
  type NutrientLevels,
} from '@workspace/shared';

const soda = {
  serving_size: 330,
  serving_unit: 'ml',
  calories: 139,
  sugars: 35,
  fat: 0,
  saturated_fat: 0,
  sodium: 10,
};

describe('resolveNutrientLevelThresholds', () => {
  it('returns the published thresholds for nothing or junk', () => {
    const published = resolveNutrientLevelThresholds({});
    expect(resolveNutrientLevelThresholds(undefined)).toEqual(published);
    expect(resolveNutrientLevelThresholds({ usa: 'x' })).toEqual(published);
    expect(published.usa).toEqual({ low_max_percent: 5, high_min_percent: 20 });
    expect(nutrientLevelThresholdsAreCustom('usa', published)).toBe(false);
    expect(nutrientLevelThresholdsAreCustom('uk', published)).toBe(false);
  });

  it('merges a partial override and flags only its region as custom', () => {
    const t = resolveNutrientLevelThresholds({
      uk: { food: { sugars: { high_above: 15 } } },
    });
    expect(t.uk.food.sugars).toEqual({
      low_max: 5,
      high_above: 15,
      portion_high_above: 27,
    });
    expect(nutrientLevelThresholdsAreCustom('uk', t)).toBe(true);
    expect(nutrientLevelThresholdsAreCustom('usa', t)).toBe(false);
  });
});

describe('applyNutrientLevelThresholds', () => {
  const variant = {
    serving_size: 1,
    serving_unit: 'serving',
    saturated_fat: 3, // 15% DV
    sodium: 100,
    added_sugars: 0,
  };

  it("re-rates the US box from the %DV with the person's cut-offs", () => {
    const levels = usaNutrientLevels(variant) as NutrientLevels;
    const satFat = (l: NutrientLevels) =>
      l.entries.find((e) => e.nutrient === 'saturated_fat')?.level;
    expect(satFat(levels)).toBe('medium');
    const strict = applyNutrientLevelThresholds(
      'usa',
      levels,
      resolveNutrientLevelThresholds({ usa: { high_min_percent: 15 } })
    );
    expect(satFat(strict)).toBe('high');
  });

  it('leaves unknown entries unknown', () => {
    const levels = usaNutrientLevels({
      serving_size: 1,
      serving_unit: 'serving',
    }) as NutrientLevels;
    const out = applyNutrientLevelThresholds(
      'usa',
      levels,
      resolveNutrientLevelThresholds({ usa: { low_max_percent: 0 } })
    );
    expect(out.entries.every((e) => e.level === null)).toBe(true);
  });

  it('re-rates the UK light, portion rule included', () => {
    const levels = ukNutrientLevels(soda, 'beverage') as NutrientLevels;
    expect(levels.table).toBe('drink');
    const sugars = (l: NutrientLevels) =>
      l.entries.find((e) => e.nutrient === 'sugars')?.level;
    expect(sugars(levels)).toBe('high');
    // Lift both the per-100 and the portion limit: medium.
    const lax = applyNutrientLevelThresholds(
      'uk',
      levels,
      resolveNutrientLevelThresholds({
        uk: { drink: { sugars: { high_above: 20, portion_high_above: 50 } } },
      })
    );
    expect(sugars(lax)).toBe('medium');
    // Same result as computing with them directly.
    const direct = ukNutrientLevels(
      soda,
      'beverage',
      resolveNutrientLevelThresholds({
        uk: { drink: { sugars: { high_above: 20, portion_high_above: 50 } } },
      }).uk
    ) as NutrientLevels;
    expect(lax).toEqual(direct);
  });

  it('returns a UK answer from an older server unchanged', () => {
    const old: NutrientLevels = {
      basis: 'per_100g',
      entries: [
        {
          nutrient: 'sugars',
          level: 'high',
          amount: 30,
          unit: 'g',
          daily_value_percent: null,
        },
      ],
    };
    expect(
      applyNutrientLevelThresholds(
        'uk',
        old,
        resolveNutrientLevelThresholds({})
      )
    ).toBe(old);
  });
});
