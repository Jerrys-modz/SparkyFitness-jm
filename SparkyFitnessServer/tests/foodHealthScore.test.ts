import { describe, expect, it } from 'vitest';
import {
  computeFoodHealthScore,
  computeNutriScore,
  nutrientsPer100,
  ukNutrientLevels,
  usaNutrientLevels,
  type NutrientLevels,
  type HealthScoreFoodInput,
  type NutrientsPer100,
} from '@workspace/shared';

const ZERO: NutrientsPer100 = {
  category: 'general',
  isLiquid: false,
  hasScoreInputs: true,
  energyKcal: 0,
  sugars: 0,
  addedSugars: null,
  fat: 0,
  saturatedFat: 0,
  transFat: 0,
  sodiumMg: 0,
  fiber: 0,
  protein: 0,
  servingAmount: 100,
};

const BEVERAGE: Partial<NutrientsPer100> = {
  category: 'beverage',
  isLiquid: true,
};

function per100(overrides: Partial<NutrientsPer100>): NutrientsPer100 {
  return { ...ZERO, ...overrides };
}

/** Sodium (mg) whose salt equivalent earns exactly `points` on the 0.2 g scale. */
function sodiumForSaltPoints(points: number): number {
  return ((points * 0.2 + 0.1) * 1000) / 2.5;
}

describe('computeNutriScore (2023 algorithm)', () => {
  it('scores semi-skimmed milk as a beverage (Open Food Facts fixture)', () => {
    // 195 kJ -> 3, sugars 4.8 g -> 3, sat fat 1 g -> 0, salt 0.1 g -> 0:
    // N = 6. Protein 3.3 g -> 7, always counted for beverages. 6 - 7 = -1 -> B.
    expect(
      computeNutriScore(
        per100({
          ...BEVERAGE,
          energyKcal: 195 / 4.184,
          sugars: 4.8,
          saturatedFat: 1,
          sodiumMg: 40,
          protein: 3.3,
        }),
        null
      )
    ).toEqual({ score: -1, grade: 'b' });
  });

  it('uses strict greater-than on the general sugar scale', () => {
    expect(computeNutriScore(per100({ sugars: 3.4 }), null)).toEqual({
      score: 0,
      grade: 'a',
    });
    expect(computeNutriScore(per100({ sugars: 3.5 }), null)).toEqual({
      score: 1,
      grade: 'b',
    });
  });

  it('applies the general grade boundaries 0 / 2 / 10 / 18', () => {
    const gradeForSaltPoints = (points: number) =>
      computeNutriScore(per100({ sodiumMg: sodiumForSaltPoints(points) }), null)
        .grade;
    expect(gradeForSaltPoints(2)).toBe('b');
    expect(gradeForSaltPoints(3)).toBe('c');
    expect(gradeForSaltPoints(10)).toBe('c');
    expect(gradeForSaltPoints(11)).toBe('d');
    expect(gradeForSaltPoints(18)).toBe('d');
    expect(gradeForSaltPoints(19)).toBe('e');
  });

  it('drops protein once negative points reach 11 for general foods', () => {
    const withSaltPoints = (points: number) =>
      computeNutriScore(
        per100({ sodiumMg: sodiumForSaltPoints(points), protein: 20 }),
        null
      ).score;
    expect(withSaltPoints(11)).toBe(11);
    expect(withSaltPoints(10)).toBe(10 - 7);
  });

  it('scores fruit, vegetables and legumes on the general and beverage scales', () => {
    expect(computeNutriScore(per100({}), 100).score).toBe(-5);
    expect(computeNutriScore(per100(BEVERAGE), 100).score).toBe(-6);
    expect(computeNutriScore(per100({}), 50).score).toBe(-1);
  });

  it('never grades a beverage A without knowing it is water', () => {
    expect(computeNutriScore(per100(BEVERAGE), null).grade).toBe('b');
  });

  it('keeps the protein points of a cheese past the 11-point cap', () => {
    // 1673.6 kJ -> 4, sat fat 21 g -> 10, salt 1.5 g -> 7: N = 21. Protein
    // 25 g -> 7, counted for cheese. 21 - 7 = 14 -> D.
    const cheese = {
      energyKcal: 400,
      saturatedFat: 21,
      sodiumMg: 600,
      protein: 25,
    };
    expect(computeNutriScore(per100(cheese), null)).toEqual({
      score: 21,
      grade: 'e',
    });
    expect(
      computeNutriScore(per100({ ...cheese, category: 'cheese' }), null)
    ).toEqual({ score: 14, grade: 'd' });
  });

  it('caps the protein points of red meat at 2', () => {
    // 836.8 kJ -> 2, sat fat 2 g -> 1, salt 0.125 g -> 0: N = 3. Protein
    // 25 g -> 7, capped at 2 for red meat. 3 - 2 = 1 -> B.
    const beef = {
      energyKcal: 200,
      saturatedFat: 2,
      sodiumMg: 50,
      protein: 25,
    };
    expect(computeNutriScore(per100(beef), null)).toEqual({
      score: -4,
      grade: 'a',
    });
    expect(
      computeNutriScore(per100({ ...beef, category: 'red_meat' }), null)
    ).toEqual({ score: 1, grade: 'b' });
  });
});

const banana: HealthScoreFoodInput = {
  fruit_veg_legume_percent: 100,
  default_variant: {
    serving_size: 100,
    serving_unit: 'g',
    calories: 89,
    protein: 1.1,
    saturated_fat: 0.1,
    sodium: 1,
    dietary_fiber: 2.6,
    sugars: 12.2,
  },
};

// A 350 ml can, so the per-100 ml normalisation is exercised too. Added sugars
// are per serving like every other variant nutrient: 37.1 g = 10.6 g / 100 ml.
const soda: HealthScoreFoodInput = {
  nutri_score_category: 'beverage',
  default_variant: {
    serving_size: 350,
    serving_unit: 'ml',
    calories: 147,
    saturated_fat: 0,
    sugars: 37.1,
    added_sugars: 37.1,
    sodium: 35,
  },
};

const salty: HealthScoreFoodInput = {
  default_variant: {
    serving_size: 30,
    serving_unit: 'g',
    calories: 160,
    saturated_fat: 2.1,
    trans_fat: 0.2,
    sodium: 240,
    sugars: 0.5,
    added_sugars: 0.3,
    protein: 2,
  },
};

function withAddedSugars(
  food: HealthScoreFoodInput,
  addedSugars: number | null
): HealthScoreFoodInput {
  return {
    ...food,
    default_variant: { ...food.default_variant, added_sugars: addedSugars },
  };
}

// Per 100 g. Thresholds: ProductOpener::Nutriscore %points_thresholds_2023
// (energy from saturates and saturates/lipids ratio for fats, oils, nuts, seeds).
const oliveOil: HealthScoreFoodInput = {
  nutri_score_category: 'fat_oil_nut',
  default_variant: {
    serving_size: 100,
    serving_unit: 'g',
    calories: 884,
    fat: 100,
    saturated_fat: 14,
    sugars: 0,
    sodium: 2,
  },
};

const butter: HealthScoreFoodInput = {
  nutri_score_category: 'fat_oil_nut',
  default_variant: {
    serving_size: 100,
    serving_unit: 'g',
    calories: 717,
    fat: 81,
    saturated_fat: 51,
    sugars: 0.1,
    sodium: 11,
  },
};

describe('computeFoodHealthScore', () => {
  it('grades a raw banana A with no warnings', () => {
    const result = computeFoodHealthScore(banana);
    expect(result.nutri_score).toEqual({
      grade: 'a',
      score: -1,
      source: 'computed',
    });
    expect(result.warnings).toEqual({
      brazil: [],
      chile: [],
      mexico: [],
      usa: [],
      uk: [],
    });
  });

  it('grades a sugary soda E and flags its sugar per region', () => {
    const result = computeFoodHealthScore(soda);
    expect(result.nutri_score?.grade).toBe('e');
    expect(result.warnings.brazil).toEqual(['added_sugars']);
    expect(result.warnings.chile).toEqual(['sugars']);
    // 10.6 g added sugar = 42 kcal of free sugar, over the 8 kcal liquid limit.
    expect(result.warnings.mexico).toEqual(['calories', 'sugars']);
  });

  it('flags sodium on a salty snack in every region', () => {
    // Per 100 g: 533 kcal, 7 g sat fat (11.8 % of energy), 0.67 g trans fat
    // (1.1 %), 800 mg sodium.
    const { warnings } = computeFoodHealthScore(salty);
    expect(warnings.brazil).toEqual(['saturated_fat', 'sodium']);
    expect(warnings.chile).toEqual(['calories', 'saturated_fat', 'sodium']);
    expect(warnings.mexico).toEqual([
      'calories',
      'saturated_fat',
      'trans_fat',
      'sodium',
    ]);
  });

  it('skips every added-sugar rule when added_sugars is unknown', () => {
    const { warnings } = computeFoodHealthScore(withAddedSugars(soda, null));
    expect(warnings.brazil).toEqual([]);
    expect(warnings.chile).toEqual([]);
    // Without free sugars Mexico's liquid calorie seal falls back to total
    // energy alone: 42 kcal < 70.
    expect(warnings.mexico).toEqual([]);
  });

  it('treats a known zero added sugar as "sugar not added" in Chile', () => {
    const { warnings } = computeFoodHealthScore(withAddedSugars(soda, 0));
    expect(warnings.chile).not.toContain('sugars');
  });

  it('uses the stricter liquid thresholds for beverages', () => {
    // 3 g sat fat / 100 ml meets Brazil's liquid limit but not the solid one.
    const drink = (unit: string, category?: 'beverage') =>
      computeFoodHealthScore({
        nutri_score_category: category,
        default_variant: {
          serving_size: 100,
          serving_unit: unit,
          saturated_fat: 3,
        },
      }).warnings.brazil;
    expect(drink('ml', 'beverage')).toEqual(['saturated_fat']);
    expect(drink('g')).toEqual([]);
  });

  it('keeps regional warnings for a non-beverage measured in ml', () => {
    const soup = computeFoodHealthScore({
      default_variant: {
        serving_size: 100,
        serving_unit: 'ml',
        calories: 60,
        sugars: 1,
        saturated_fat: 3,
        sodium: 100,
      },
    });
    expect(soup.nutri_score).toBeNull();
    expect(soup.warnings.brazil).toEqual(['saturated_fat']);
  });

  it('prefers the grade Open Food Facts publishes', () => {
    const result = computeFoodHealthScore({
      ...soda,
      provider_type: 'openfoodfacts',
      provider_nutriscore_grade: 'D',
    });
    expect(result.nutri_score).toEqual({
      grade: 'd',
      score: null,
      source: 'provider',
    });
  });

  it('ignores a provider grade that is not A-E, or not from Open Food Facts', () => {
    expect(
      computeFoodHealthScore({
        ...soda,
        provider_type: 'openfoodfacts',
        provider_nutriscore_grade: 'unknown',
      }).nutri_score?.source
    ).toBe('computed');
    expect(
      computeFoodHealthScore({
        ...soda,
        provider_type: 'usda',
        provider_nutriscore_grade: 'a',
      }).nutri_score?.grade
    ).toBe('e');
  });

  it('returns no score for a serving without a weight or volume basis', () => {
    const result = computeFoodHealthScore({
      default_variant: { serving_size: 1, serving_unit: 'piece', calories: 90 },
    });
    expect(result.nutri_score).toBeNull();
    expect(result.warnings).toEqual({
      brazil: [],
      chile: [],
      mexico: [],
      usa: [],
      uk: [],
    });
  });
});

describe('computeFoodHealthScore edge cases', () => {
  it('flags Mexico sodium on a 0 kcal solid that contains sodium', () => {
    const { warnings } = computeFoodHealthScore({
      default_variant: {
        serving_size: 100,
        serving_unit: 'g',
        calories: 0,
        sodium: 50,
      },
    });
    expect(warnings.mexico).toContain('sodium');
  });

  it('applies only the absolute Mexico sodium limit when energy is unknown', () => {
    const score = (sodium: number) =>
      computeFoodHealthScore({
        default_variant: {
          serving_size: 100,
          serving_unit: 'g',
          calories: null,
          sodium,
        },
      }).warnings.mexico;
    expect(score(10)).not.toContain('sodium');
    expect(score(300)).toContain('sodium');
  });

  it('leaves Mexico sodium off a 0 kcal solid with no sodium', () => {
    const { warnings } = computeFoodHealthScore({
      default_variant: {
        serving_size: 100,
        serving_unit: 'g',
        calories: 0,
        sodium: 0,
      },
    });
    expect(warnings.mexico).not.toContain('sodium');
  });

  it('returns no grade when a required nutrient is unknown', () => {
    const base = banana.default_variant!;
    for (const missing of [
      'calories',
      'sugars',
      'saturated_fat',
      'sodium',
    ] as const) {
      const result = computeFoodHealthScore({
        default_variant: { ...base, [missing]: null },
      });
      expect(result.nutri_score, missing).toBeNull();
    }
  });

  it('returns no grade when every input is zero', () => {
    const result = computeFoodHealthScore({
      default_variant: {
        serving_size: 100,
        serving_unit: 'g',
        calories: 0,
        sugars: 0,
        saturated_fat: 0,
        sodium: 0,
      },
    });
    expect(result.nutri_score).toBeNull();
  });

  it('does not treat a volume serving unit as a beverage', () => {
    const variant = {
      serving_size: 250,
      serving_unit: 'ml',
      calories: 300,
      sugars: 2,
      saturated_fat: 5,
      sodium: 400,
    };
    expect(
      computeFoodHealthScore({ default_variant: variant }).nutri_score
    ).toBeNull();
    expect(
      computeFoodHealthScore({
        nutri_score_category: 'general',
        default_variant: variant,
      }).nutri_score
    ).toBeNull();
    expect(
      computeFoodHealthScore({
        nutri_score_category: 'beverage',
        default_variant: variant,
      }).nutri_score?.source
    ).toBe('computed');
  });

  it('needs total fat to score the fats, oils and nuts table', () => {
    const { fat: _fat, ...noFat } = oliveOil.default_variant!;
    expect(
      computeFoodHealthScore({ ...oliveOil, default_variant: noFat })
        .nutri_score
    ).toBeNull();
  });

  it('ignores protein in the fats table once negative points reach 7', () => {
    const sweetenedNuts: HealthScoreFoodInput = {
      nutri_score_category: 'fat_oil_nut',
      default_variant: {
        serving_size: 100,
        serving_unit: 'g',
        calories: 550,
        fat: 50,
        saturated_fat: 10,
        sugars: 10,
        sodium: 0,
        protein: 26,
      },
    };

    expect(computeFoodHealthScore(sweetenedNuts).nutri_score).toEqual({
      grade: 'c',
      score: 7,
      source: 'computed',
    });
  });

  it('grades olive oil C, not E, with the fats table', () => {
    // 14 g sat fat = 518 kJ -> 4, ratio 14 % -> 1: N = 5 -> C (<= 10).
    expect(computeFoodHealthScore(oliveOil).nutri_score).toEqual({
      grade: 'c',
      score: 5,
      source: 'computed',
    });
    // The general table would give 20 points for the same oil.
    expect(
      computeFoodHealthScore({ ...oliveOil, nutri_score_category: null })
        .nutri_score?.grade
    ).toBe('e');
  });

  it('still grades a saturated-fat-heavy fat E', () => {
    // 51 g sat fat -> 10 energy points, ratio 63 % -> 9: N = 19 -> E (> 18).
    expect(computeFoodHealthScore(butter).nutri_score).toEqual({
      grade: 'e',
      score: 19,
      source: 'computed',
    });
  });

  it('lets a trusted provider grade win over the category table', () => {
    expect(
      computeFoodHealthScore({
        ...oliveOil,
        provider_type: 'openfoodfacts',
        provider_nutriscore_grade: 'b',
      }).nutri_score
    ).toEqual({ grade: 'b', score: null, source: 'provider' });
  });
});

describe('nutrientsPer100', () => {
  it('converts imperial servings to grams and millilitres', () => {
    expect(
      nutrientsPer100({ serving_size: 1, serving_unit: 'oz', sodium: 283.495 })
        ?.sodiumMg
    ).toBeCloseTo(1000);
    expect(
      nutrientsPer100(
        { serving_size: 1, serving_unit: 'cup', sugars: 23.6588 },
        'beverage'
      )
    ).toMatchObject({ isLiquid: true, sugars: expect.closeTo(10) });
  });

  it('measures a non-beverage volume serving per 100 ml without scoring it', () => {
    expect(
      nutrientsPer100({ serving_size: 1, serving_unit: 'cup', sugars: 23.6588 })
    ).toMatchObject({
      isLiquid: true,
      hasScoreInputs: false,
      sugars: expect.closeTo(10),
    });
  });

  it('ignores units that only match Object.prototype keys', () => {
    expect(
      nutrientsPer100({ serving_size: 100, serving_unit: 'constructor' })
    ).toBeNull();
  });

  it('keeps unknown added sugars null instead of 0', () => {
    const variant = { serving_size: 50, serving_unit: 'g' };
    expect(nutrientsPer100(variant)?.addedSugars).toBeNull();
    expect(
      nutrientsPer100({ ...variant, added_sugars: 5 })?.addedSugars
    ).toBeCloseTo(10);
  });
});

describe('values exactly on a limit', () => {
  // Each serving lands on the limit per 100 g only up to floating point noise:
  // 0.034 g in 1 g is 3.4000000000000004, 582 mg in 97 g is 599.9999999999999.
  const SUGARS_ON_FIRST_POINT = { serving_size: 1, sugars: 0.034 };
  const SAT_FAT_ON_FIRST_POINT = { serving_size: 7, saturated_fat: 0.07 };
  const SODIUM_ON_BRAZIL_LIMIT = { serving_size: 97, sodium: 582 };

  it('earns no point for a nutrient exactly on a point threshold', () => {
    expect(
      nutrientsPer100({ serving_unit: 'g', ...SUGARS_ON_FIRST_POINT })?.sugars
    ).toBeGreaterThan(3.4);
    const plain = { serving_unit: 'g', calories: 0, sodium: 0 };
    const score = (variant: object) =>
      computeFoodHealthScore({
        default_variant: {
          ...plain,
          sugars: 0,
          saturated_fat: 0,
          ...variant,
        },
      }).nutri_score?.score;

    expect(score(SUGARS_ON_FIRST_POINT)).toBe(0);
    expect(score(SAT_FAT_ON_FIRST_POINT)).toBe(0);
  });

  it('raises an at-or-above warning for a value exactly on the limit', () => {
    const { warnings } = computeFoodHealthScore({
      default_variant: { serving_unit: 'g', ...SODIUM_ON_BRAZIL_LIMIT },
    });
    expect(warnings.brazil).toContain('sodium');
  });
});

describe('beverage served by mass', () => {
  const juiceIn = (unit: 'ml' | 'g') =>
    computeFoodHealthScore({
      nutri_score_category: 'beverage',
      default_variant: {
        serving_size: 250,
        serving_unit: unit,
        calories: 200,
        sugars: 26,
        saturated_fat: 0,
        sodium: 5,
      },
    });

  it('gets no Nutri-Score, since the beverage table is per 100 ml', () => {
    expect(juiceIn('ml').nutri_score?.source).toBe('computed');
    expect(juiceIn('g').nutri_score).toBeNull();
  });

  it('keeps the liquid warning limits', () => {
    expect(juiceIn('g').warnings.chile).toEqual(juiceIn('ml').warnings.chile);
    expect(juiceIn('g').warnings.chile).toContain('calories');
  });
});

const levelOf = (levels: NutrientLevels | null, nutrient: string) =>
  levels?.entries.find((entry) => entry.nutrient === nutrient);

describe('usaNutrientLevels (FDA proposed Nutrition Info box)', () => {
  it('rates each nutrient by its whole % Daily Value per serving', () => {
    const levels = usaNutrientLevels({
      serving_size: 1,
      serving_unit: 'cup',
      saturated_fat: 5, // 25% of 20 g
      sodium: 230, // 10% of 2300 mg
      added_sugars: 2, // 4% of 50 g
    });
    expect(levels?.basis).toBe('serving');
    expect(levelOf(levels, 'saturated_fat')).toMatchObject({
      level: 'high',
      daily_value_percent: 25,
      amount: 5,
      unit: 'g',
    });
    expect(levelOf(levels, 'sodium')).toMatchObject({
      level: 'medium',
      daily_value_percent: 10,
      unit: 'mg',
    });
    expect(levelOf(levels, 'added_sugars')).toMatchObject({
      level: 'low',
      daily_value_percent: 4,
    });
  });

  it('rounds to the whole percent the label declares', () => {
    // 1.1 g is 5.5%, declared as 6%: medium. 1.09 g is 5.45%, declared 5%: low.
    expect(
      levelOf(usaNutrientLevels({ saturated_fat: 1.1 }), 'saturated_fat')
    ).toMatchObject({ daily_value_percent: 6, level: 'medium' });
    expect(
      levelOf(usaNutrientLevels({ saturated_fat: 1.09 }), 'saturated_fat')
    ).toMatchObject({ daily_value_percent: 5, level: 'low' });
  });

  it('puts the edges where the rule does: 5% low, 6% and 19% medium, 20% high', () => {
    const at = (percent: number) =>
      levelOf(usaNutrientLevels({ sodium: (2300 * percent) / 100 }), 'sodium')
        ?.level;
    expect(at(5)).toBe('low');
    expect(at(6)).toBe('medium');
    expect(at(19)).toBe('medium');
    expect(at(20)).toBe('high');
  });

  it('reports a nutrient with no value as unknown, never low', () => {
    const levels = usaNutrientLevels({ saturated_fat: 0, sodium: null });
    expect(levelOf(levels, 'saturated_fat')?.level).toBe('low');
    expect(levelOf(levels, 'sodium')).toMatchObject({
      level: null,
      amount: null,
      daily_value_percent: null,
    });
    expect(levelOf(levels, 'added_sugars')?.level).toBeNull();
  });

  it('works for any serving unit, since the label is per serving', () => {
    expect(
      levelOf(
        usaNutrientLevels({
          serving_size: 1,
          serving_unit: 'piece',
          added_sugars: 12,
        }),
        'added_sugars'
      )?.level
    ).toBe('high');
  });
});

describe('ukNutrientLevels (traffic light)', () => {
  it('uses the food table per 100 g, low "<=" and high ">"', () => {
    const levels = ukNutrientLevels({
      serving_size: 100,
      serving_unit: 'g',
      fat: 17.5, // exactly on the high limit: still medium
      saturated_fat: 1.5, // exactly on the low limit: low
      sugars: 22.6,
      sodium: 120, // 0.3 g salt: low
    });
    expect(levels?.basis).toBe('per_100g');
    expect(levelOf(levels, 'fat')?.level).toBe('medium');
    expect(levelOf(levels, 'saturated_fat')?.level).toBe('low');
    expect(levelOf(levels, 'sugars')?.level).toBe('high');
    expect(levelOf(levels, 'salt')).toMatchObject({
      level: 'low',
      amount: 0.3,
    });
  });

  it('scales a serving to 100 g', () => {
    const levels = ukNutrientLevels({
      serving_size: 30,
      serving_unit: 'g',
      saturated_fat: 1.8, // 6 g per 100 g
    });
    expect(levelOf(levels, 'saturated_fat')).toMatchObject({
      level: 'high',
      amount: 6,
    });
  });

  it('uses the drink table for a Beverage', () => {
    const levels = ukNutrientLevels(
      { serving_size: 100, serving_unit: 'ml', sugars: 5 },
      'beverage'
    );
    expect(levels?.basis).toBe('per_100ml');
    // 5 g/100 ml is low for a food but medium for a drink.
    expect(levelOf(levels, 'sugars')?.level).toBe('medium');
  });

  it('uses the food table for a soup measured in ml', () => {
    const levels = ukNutrientLevels({
      serving_size: 100,
      serving_unit: 'ml',
      sugars: 5,
    });
    expect(levels?.basis).toBe('per_100ml');
    expect(levelOf(levels, 'sugars')?.level).toBe('low');
  });

  it('makes a portion over 100 g high when the portion crosses its limit', () => {
    // 20 g sugars per 100 g is medium, but 150 g holds 30 g (> 27 g).
    const big = ukNutrientLevels({
      serving_size: 150,
      serving_unit: 'g',
      sugars: 30,
    });
    expect(levelOf(big, 'sugars')?.level).toBe('high');
    // The same food in a 100 g portion is not subject to the portion rule.
    const small = ukNutrientLevels({
      serving_size: 100,
      serving_unit: 'g',
      sugars: 20,
    });
    expect(levelOf(small, 'sugars')?.level).toBe('medium');
  });

  it('applies the drink portion rule only above 150 ml', () => {
    // 6 g/100 ml sugars is medium; 330 ml holds 19.8 g (> 13.5 g).
    const can = ukNutrientLevels(
      { serving_size: 330, serving_unit: 'ml', sugars: 19.8 },
      'beverage'
    );
    expect(levelOf(can, 'sugars')?.level).toBe('high');
    const glass = ukNutrientLevels(
      { serving_size: 150, serving_unit: 'ml', sugars: 9 },
      'beverage'
    );
    expect(levelOf(glass, 'sugars')?.level).toBe('medium');
  });

  it('reports a missing value as unknown and needs a weight or volume', () => {
    const levels = ukNutrientLevels({
      serving_size: 100,
      serving_unit: 'g',
      fat: 2,
    });
    expect(levelOf(levels, 'fat')?.level).toBe('low');
    expect(levelOf(levels, 'salt')).toMatchObject({
      level: null,
      amount: null,
    });
    expect(
      ukNutrientLevels({ serving_size: 1, serving_unit: 'piece', fat: 2 })
    ).toBeNull();
  });
});

describe('computeFoodHealthScore nutrient levels', () => {
  it('carries both regions and empty warnings for them', () => {
    const result = computeFoodHealthScore({
      default_variant: {
        serving_size: 100,
        serving_unit: 'g',
        calories: 500,
        fat: 30,
        saturated_fat: 10,
        sugars: 40,
        sodium: 800,
        added_sugars: 30,
      },
    });
    expect(result.warnings.usa).toEqual([]);
    expect(result.warnings.uk).toEqual([]);
    expect(levelOf(result.nutrient_levels!.usa, 'added_sugars')).toMatchObject({
      level: 'high',
      daily_value_percent: 60,
    });
    expect(levelOf(result.nutrient_levels!.uk, 'salt')?.level).toBe('high');
  });

  it('still rates the US box when the serving has no weight basis', () => {
    const result = computeFoodHealthScore({
      default_variant: {
        serving_size: 1,
        serving_unit: 'piece',
        sodium: 600,
      },
    });
    expect(result.nutrient_levels!.uk).toBeNull();
    expect(levelOf(result.nutrient_levels!.usa, 'sodium')?.level).toBe('high');
  });
});
