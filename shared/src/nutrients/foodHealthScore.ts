import {
  getConversionFactor,
  getUnitCategory,
} from '../utils/servingSizeConversions.ts';

export const NUTRI_SCORE_GRADES = ['a', 'b', 'c', 'd', 'e'] as const;
export type NutriScoreGrade = (typeof NUTRI_SCORE_GRADES)[number];

/** Official Nutri-Score palette (Santé publique France graphic charter). */
export const NUTRI_SCORE_GRADE_COLORS: Record<NutriScoreGrade, string> = {
  a: '#038141',
  b: '#85BB2F',
  c: '#FECB02',
  d: '#EE8100',
  e: '#E63E11',
};

/** Grades whose official colour needs dark text: white on them falls under 3:1. */
export const NUTRI_SCORE_DARK_TEXT_GRADES: ReadonlySet<NutriScoreGrade> =
  new Set(['b', 'c', 'd']);

export const FRONT_OF_PACK_REGIONS = [
  'none',
  'brazil',
  'chile',
  'mexico',
  'usa',
  'uk',
] as const;
export type FrontOfPackRegion = (typeof FRONT_OF_PACK_REGIONS)[number];
/**
 * Every region keeps a warnings list. The United States and the United Kingdom
 * rate nutrients as low, medium or high instead, so their lists stay empty;
 * they are still sent so an older app that indexes warnings by region never
 * reads undefined.
 */
export type FrontOfPackWarningRegion = Exclude<FrontOfPackRegion, 'none'>;

/** Regions whose label rates each nutrient low, medium or high. */
export const NUTRIENT_LEVEL_REGIONS = ['usa', 'uk'] as const;
export type NutrientLevelRegion = (typeof NUTRIENT_LEVEL_REGIONS)[number];

export function isNutrientLevelRegion(
  region: FrontOfPackRegion
): region is NutrientLevelRegion {
  return NUTRIENT_LEVEL_REGIONS.some((known) => known === region);
}

export const NUTRIENT_LEVELS = ['low', 'medium', 'high'] as const;
export type NutrientLevel = (typeof NUTRIENT_LEVELS)[number];

export const NUTRIENT_LEVEL_NUTRIENTS = [
  'fat',
  'saturated_fat',
  'sugars',
  'added_sugars',
  'sodium',
  'salt',
] as const;
export type NutrientLevelNutrient = (typeof NUTRIENT_LEVEL_NUTRIENTS)[number];

export interface NutrientLevelEntry {
  nutrient: NutrientLevelNutrient;
  /** Null when the food has no value for the nutrient: unknown, never low. */
  level: NutrientLevel | null;
  /** Amount on the label's basis (per serving or per 100 g/ml), in `unit`. */
  amount: number | null;
  unit: 'g' | 'mg';
  /** Whole-number percent of the Daily Value (United States only). */
  daily_value_percent: number | null;
}

export interface NutrientLevels {
  /** What `amount` is measured per. */
  basis: 'serving' | 'per_100g' | 'per_100ml';
  entries: NutrientLevelEntry[];
}

export const FRONT_OF_PACK_WARNINGS = [
  'calories',
  'sugars',
  'added_sugars',
  'saturated_fat',
  'trans_fat',
  'sodium',
] as const;
export type FrontOfPackWarning = (typeof FRONT_OF_PACK_WARNINGS)[number];

/**
 * Which Nutri-Score algorithm applies. Null/unset on a food means 'general'.
 * Cheese and red meat use the general table with one protein adjustment each.
 */
export const NUTRI_SCORE_CATEGORIES = [
  'general',
  'beverage',
  'fat_oil_nut',
  'cheese',
  'red_meat',
] as const;
export type NutriScoreCategory = (typeof NUTRI_SCORE_CATEGORIES)[number];

export interface NutriScoreResult {
  grade: NutriScoreGrade;
  /** Null when the grade was taken from the provider as published. */
  score: number | null;
  source: 'provider' | 'computed';
}

export interface FoodHealthScore {
  nutri_score: NutriScoreResult | null;
  /**
   * Every region is computed so clients can switch regions without a refetch.
   * The rating regions' (always empty) lists are optional: older servers do not
   * send them.
   */
  warnings: Record<
    Exclude<FrontOfPackWarningRegion, NutrientLevelRegion>,
    FrontOfPackWarning[]
  > &
    Partial<Record<NutrientLevelRegion, FrontOfPackWarning[]>>;
  /**
   * Low, medium or high per nutrient for the regions whose label works that
   * way. Null for a region when the food has no basis it can be rated on.
   * Optional: older servers do not send it.
   */
  nutrient_levels?: Record<NutrientLevelRegion, NutrientLevels | null>;
}

type NumericLike = number | string | null | undefined;

export interface HealthScoreVariantInput {
  serving_size?: NumericLike;
  serving_unit?: string | null;
  calories?: NumericLike;
  protein?: NumericLike;
  fat?: NumericLike;
  saturated_fat?: NumericLike;
  trans_fat?: NumericLike;
  sodium?: NumericLike;
  dietary_fiber?: NumericLike;
  sugars?: NumericLike;
  /** Null/undefined = unknown, which is not the same as 0. */
  added_sugars?: NumericLike;
}

export interface HealthScoreFoodInput {
  /** Server-set only; the provider grade is trusted for 'openfoodfacts' foods. */
  provider_type?: string | null;
  provider_nutriscore_grade?: string | null;
  nutri_score_category?: NutriScoreCategory | null;
  fruit_veg_legume_percent?: NumericLike;
  default_variant?: HealthScoreVariantInput | null;
}

/** Nutrient values normalised to 100 g (solids) or 100 ml (beverages). */
export interface NutrientsPer100 {
  category: NutriScoreCategory;
  isLiquid: boolean;
  /** False when a nutrient the score needs is unknown, or every input is 0. */
  hasScoreInputs: boolean;
  energyKcal: number;
  sugars: number;
  addedSugars: number | null;
  fat: number;
  saturatedFat: number;
  transFat: number;
  sodiumMg: number;
  fiber: number;
  protein: number;
  /** The serving in g (or ml for a volume unit), the basis the values were scaled from. */
  servingAmount: number;
}

const KJ_PER_KCAL = 4.184;
const SALT_PER_SODIUM = 2.5;
const KCAL_PER_G_SUGAR = 4;
const KCAL_PER_G_FAT = 9;

// Nutri-Score 2023 point tables: a value strictly above a threshold earns that
// point. General foods: Scientific Committee update report (June 2022), tables
// for N and C components. Beverages: second update report (V2-2023), which also
// moved milk and plant drinks into the beverage algorithm. Cross-checked
// against Open Food Facts' ProductOpener::Nutriscore (%points_thresholds_2023).
const GENERAL_POINTS = {
  energyKj: [335, 670, 1005, 1340, 1675, 2010, 2345, 2680, 3015, 3350],
  sugars: [3.4, 6.8, 10, 14, 17, 20, 24, 27, 31, 34, 37, 41, 44, 48, 51],
  saturatedFat: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  salt: [
    0.2, 0.4, 0.6, 0.8, 1, 1.2, 1.4, 1.6, 1.8, 2, 2.2, 2.4, 2.6, 2.8, 3, 3.2,
    3.4, 3.6, 3.8, 4,
  ],
  fvlPercent: [40, 60, 80, 80, 80],
  fiber: [3.0, 4.1, 5.2, 6.3, 7.4],
  protein: [2.4, 4.8, 7.2, 9.6, 12, 14, 17],
};
const BEVERAGE_POINTS = {
  ...GENERAL_POINTS,
  energyKj: [30, 90, 150, 210, 240, 270, 300, 330, 360, 390],
  sugars: [0.5, 2, 3.5, 5, 6, 7, 8, 9, 10, 11],
  fvlPercent: [40, 40, 60, 60, 80, 80],
  protein: [1.2, 1.5, 1.8, 2.1, 2.4, 2.7, 3.0],
};
// Fats, oils, nuts and seeds: energy points count the energy of the saturates
// only (37 kJ/g) and the saturated fat points use the saturates/lipids ratio
// (>= instead of >), %points_thresholds_2023 in ProductOpener::Nutriscore.
const FAT_OIL_NUT_POINTS = {
  ...GENERAL_POINTS,
  energyFromSaturatesKj: [120, 240, 360, 480, 600, 720, 840, 960, 1080, 1200],
  saturatedFatRatio: [10, 16, 22, 28, 34, 40, 46, 52, 58, 64],
};
const KJ_PER_G_SATURATED_FAT = 37;
// Upper score bound of grades A..D; anything above the last bound is E.
const GENERAL_GRADE_BOUNDS = [0, 2, 10, 18];
const GRADE_BOUNDS: Record<NutriScoreCategory, number[]> = {
  general: GENERAL_GRADE_BOUNDS,
  cheese: GENERAL_GRADE_BOUNDS,
  red_meat: GENERAL_GRADE_BOUNDS,
  // Beverages never reach A: in the 2023 algorithm A is reserved for plain
  // water, which this data cannot tell apart from a zero-calorie sweetened drink.
  beverage: [Number.NEGATIVE_INFINITY, 2, 6, 9],
  fat_oil_nut: [-6, 2, 10, 18],
};
const PROTEIN_CAP_NEGATIVE_POINTS = 11;
const FAT_OIL_NUT_PROTEIN_CAP_NEGATIVE_POINTS = 7;
const RED_MEAT_MAX_PROTEIN_POINTS = 2;

function toNumber(value: NumericLike): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** The default-serving fields an Open Food Facts grade describes. */
export const GRADED_VARIANT_FIELDS = [
  'serving_size',
  'serving_unit',
  'calories',
  'fat',
  'saturated_fat',
  'sugars',
  'sodium',
  'protein',
  'dietary_fiber',
] as const satisfies readonly (keyof HealthScoreVariantInput)[];

/** True when a stored provider grade no longer describes the default serving. */
export function gradedServingChanged(
  before: HealthScoreVariantInput | null | undefined,
  after: HealthScoreVariantInput | null | undefined
): boolean {
  if (!before || !after) return before !== after;
  return GRADED_VARIANT_FIELDS.some((field) =>
    field === 'serving_unit'
      ? (before.serving_unit ?? null) !== (after.serving_unit ?? null)
      : toNumber(before[field]) !== toNumber(after[field])
  );
}

// Per-100 values come from serving maths in floating point (0.034 g x 100 is
// 3.4000000000000004), so every threshold comparison rounds first: a value
// exactly on a limit must stay on it.
const COMPARE_DECIMALS = 6;
function fixed(value: number): number {
  return Number(value.toFixed(COMPARE_DECIMALS));
}
function above(value: number, limit: number): boolean {
  return fixed(value) > limit;
}
function atLeast(value: number, limit: number): boolean {
  return fixed(value) >= limit;
}

function pointsAbove(value: number, thresholds: readonly number[]): number {
  return thresholds.filter((threshold) => above(value, threshold)).length;
}

function gradeFromScore(score: number, bounds: number[]): NutriScoreGrade {
  const index = bounds.findIndex((bound) => score <= bound);
  return NUTRI_SCORE_GRADES[index === -1 ? bounds.length : index]!;
}

function hasScoreInputs(
  variant: HealthScoreVariantInput,
  category: NutriScoreCategory,
  per100: Pick<
    NutrientsPer100,
    'energyKcal' | 'sugars' | 'saturatedFat' | 'sodiumMg' | 'protein' | 'fiber'
  >
): boolean {
  const required = [
    variant.calories,
    variant.sugars,
    variant.saturated_fat,
    variant.sodium,
    ...(category === 'fat_oil_nut' ? [variant.fat] : []),
  ];
  if (required.some((value) => toNumber(value) === null)) return false;
  return Object.values(per100).some((value) => value !== 0);
}

/**
 * Normalises a variant to 100 g/ml. Returns null when the serving unit has no
 * weight or volume basis ("piece", "serving"). A volume unit on a food that is
 * not a beverage (soup) is measured per 100 ml and judged against the liquid
 * warning limits, but never scored: the Nutri-Score beverage algorithm is for
 * beverages only and converting ml to g needs a density the model does not
 * carry. A volume unit never makes a food a beverage by itself. For the same
 * reason a beverage served in a mass unit gets no Nutri-Score: its table is per
 * 100 ml. Its warnings use the liquid limits on the per-100 g values, taking a
 * drink as about 1 g/ml, since those are screening thresholds, not a label claim.
 */
export function nutrientsPer100(
  variant: HealthScoreVariantInput | null | undefined,
  category: NutriScoreCategory = 'general'
): NutrientsPer100 | null {
  const unit = variant?.serving_unit?.trim() ?? '';
  const size = toNumber(variant?.serving_size);
  const unitCategory = getUnitCategory(unit);
  if (!variant || !unitCategory || size === null || size <= 0) return null;
  const unscoredLiquid = unitCategory === 'volume' && category !== 'beverage';
  const basisMismatch =
    (unitCategory === 'volume') !== (category === 'beverage');

  const baseUnit = unitCategory === 'volume' ? 'ml' : 'g';
  const scale = 100 / (size * getConversionFactor(baseUnit, unit)!);
  const scaled = (value: NumericLike) => {
    const parsed = toNumber(value);
    return parsed === null ? null : parsed * scale;
  };
  const per100 = (value: NumericLike) => scaled(value) ?? 0;

  const amounts = {
    energyKcal: per100(variant.calories),
    sugars: per100(variant.sugars),
    saturatedFat: per100(variant.saturated_fat),
    sodiumMg: per100(variant.sodium),
    protein: per100(variant.protein),
    fiber: per100(variant.dietary_fiber),
  };
  return {
    ...amounts,
    category,
    isLiquid: category === 'beverage' || unscoredLiquid,
    hasScoreInputs:
      !basisMismatch && hasScoreInputs(variant, category, amounts),
    addedSugars: scaled(variant.added_sugars),
    fat: per100(variant.fat),
    transFat: per100(variant.trans_fat),
    servingAmount: 100 / scale,
  };
}

function negativePoints(n: NutrientsPer100, fatTable: boolean): number {
  const salt = pointsAbove(
    (n.sodiumMg / 1000) * SALT_PER_SODIUM,
    GENERAL_POINTS.salt
  );
  if (fatTable) {
    const ratio = n.fat > 0 ? (n.saturatedFat / n.fat) * 100 : 0;
    return (
      pointsAbove(
        n.saturatedFat * KJ_PER_G_SATURATED_FAT,
        FAT_OIL_NUT_POINTS.energyFromSaturatesKj
      ) +
      pointsAbove(n.sugars, FAT_OIL_NUT_POINTS.sugars) +
      FAT_OIL_NUT_POINTS.saturatedFatRatio.filter((t) => atLeast(ratio, t))
        .length +
      salt
    );
  }
  const table = n.isLiquid ? BEVERAGE_POINTS : GENERAL_POINTS;
  return (
    pointsAbove(n.energyKcal * KJ_PER_KCAL, table.energyKj) +
    pointsAbove(n.sugars, table.sugars) +
    pointsAbove(n.saturatedFat, table.saturatedFat) +
    salt
  );
}

/**
 * Nutri-Score 2023 for the general, beverage and fats/oils/nuts/seeds
 * algorithms (ProductOpener::Nutriscore, Santé publique France 2022-2023
 * update reports). Cheese always counts its protein; red meat caps protein at
 * 2 points. The beverage sweetener penalty needs an ingredient list, so it is
 * scored 0 (Open Food Facts does the same when ingredients are unknown).
 */
export function computeNutriScore(
  nutrients: NutrientsPer100,
  fruitVegLegumePercent: number | null
): { score: number; grade: NutriScoreGrade } {
  const fatTable = nutrients.category === 'fat_oil_nut';
  const table = nutrients.isLiquid ? BEVERAGE_POINTS : GENERAL_POINTS;
  const negative = negativePoints(nutrients, fatTable);

  const countProtein =
    nutrients.isLiquid ||
    nutrients.category === 'cheese' ||
    negative <
      (fatTable
        ? FAT_OIL_NUT_PROTEIN_CAP_NEGATIVE_POINTS
        : PROTEIN_CAP_NEGATIVE_POINTS);
  const proteinPoints = pointsAbove(nutrients.protein, table.protein);
  const cappedProteinPoints =
    nutrients.category === 'red_meat'
      ? Math.min(proteinPoints, RED_MEAT_MAX_PROTEIN_POINTS)
      : proteinPoints;
  const positive =
    pointsAbove(nutrients.fiber, table.fiber) +
    pointsAbove(fruitVegLegumePercent ?? 0, table.fvlPercent) +
    (countProtein ? cappedProteinPoints : 0);

  const score = negative - positive;
  return {
    score,
    grade: gradeFromScore(score, GRADE_BOUNDS[nutrients.category]),
  };
}

function providerGrade(food: HealthScoreFoodInput): NutriScoreGrade | null {
  if (food.provider_type !== 'openfoodfacts') return null;
  const grade = food.provider_nutriscore_grade?.toLowerCase();
  return NUTRI_SCORE_GRADES.find((g) => g === grade) ?? null;
}

/*
 * Front-of-pack "high in" warnings, evaluated per 100 g/ml. Each regulation
 * also limits WHICH foods must carry the seal (packaged, with the nutrient
 * added, minus exempt categories); the model cannot see ingredients or
 * packaging, so these report whether a food crosses the numeric threshold.
 * A warning whose rule needs a value the food does not have is skipped.
 */

// Brazil, ANVISA RDC 429/2020 + IN 75/2020 Annex XV ("alto em", >= limits).
const BRAZIL_LIMITS = {
  solid: { addedSugars: 15, saturatedFat: 6, sodiumMg: 600 },
  liquid: { addedSugars: 7.5, saturatedFat: 3, sodiumMg: 300 },
};

function brazilWarnings(
  n: NutrientsPer100,
  addedSugars: number | null
): FrontOfPackWarning[] {
  const limits = n.isLiquid ? BRAZIL_LIMITS.liquid : BRAZIL_LIMITS.solid;
  const warnings: FrontOfPackWarning[] = [];
  if (addedSugars !== null && atLeast(addedSugars, limits.addedSugars)) {
    warnings.push('added_sugars');
  }
  if (atLeast(n.saturatedFat, limits.saturatedFat)) {
    warnings.push('saturated_fat');
  }
  if (atLeast(n.sodiumMg, limits.sodiumMg)) warnings.push('sodium');
  return warnings;
}

// Chile, Reglamento Sanitario de los Alimentos (DS 977/96) art. 120 bis as
// amended by Decreto 13/2015 (Ley 20.606), final limits in force since
// 2019-06-27 ("valores mayores a", so strictly above). The sugar limit is on
// TOTAL sugars but only applies when sugars were added, so it needs a known,
// non-zero added_sugars.
// https://www.minsal.cl/wp-content/uploads/2015/08/decreto_etiquetado_alimentos_2015.pdf
const CHILE_LIMITS = {
  solid: { energyKcal: 275, sodiumMg: 400, sugars: 10, saturatedFat: 4 },
  liquid: { energyKcal: 70, sodiumMg: 100, sugars: 5, saturatedFat: 3 },
};

function chileWarnings(
  n: NutrientsPer100,
  addedSugars: number | null
): FrontOfPackWarning[] {
  const limits = n.isLiquid ? CHILE_LIMITS.liquid : CHILE_LIMITS.solid;
  const warnings: FrontOfPackWarning[] = [];
  if (above(n.energyKcal, limits.energyKcal)) warnings.push('calories');
  if (
    addedSugars !== null &&
    above(addedSugars, 0) &&
    above(n.sugars, limits.sugars)
  ) {
    warnings.push('sugars');
  }
  if (above(n.saturatedFat, limits.saturatedFat)) {
    warnings.push('saturated_fat');
  }
  if (above(n.sodiumMg, limits.sodiumMg)) warnings.push('sodium');
  return warnings;
}

// Mexico, NOM-051-SCFI/SSA1-2010 as modified 2020-03-27, Table 6 (final
// phase). "Free sugars" are approximated by added_sugars, the closest value the
// model has; without it the sugar seal and the liquid free-sugar calorie clause
// are skipped.
// https://www.dof.gob.mx/2020/SEECO/NOM_051.pdf
const MEXICO_LIMITS = {
  solidEnergyKcal: 275,
  liquidEnergyKcal: 70,
  liquidFreeSugarKcal: 8,
  sugarEnergyShare: 0.1,
  saturatedFatEnergyShare: 0.1,
  transFatEnergyShare: 0.01,
  sodiumMg: 300,
  sodiumMgPerKcal: 1,
  zeroCalorieBeverageSodiumMg: 45,
};

function mexicoExcessCalories(
  n: NutrientsPer100,
  addedSugars: number | null
): boolean {
  if (!n.isLiquid) return atLeast(n.energyKcal, MEXICO_LIMITS.solidEnergyKcal);
  const freeSugarKcal = (addedSugars ?? 0) * KCAL_PER_G_SUGAR;
  return (
    atLeast(n.energyKcal, MEXICO_LIMITS.liquidEnergyKcal) ||
    atLeast(freeSugarKcal, MEXICO_LIMITS.liquidFreeSugarKcal)
  );
}

function mexicoExcessSodium(n: NutrientsPer100, energyKnown: boolean): boolean {
  // Unknown energy is not 0 kcal: only the absolute sodium limit applies.
  if (!energyKnown) return atLeast(n.sodiumMg, MEXICO_LIMITS.sodiumMg);
  if (n.isLiquid && n.energyKcal <= 0) {
    return atLeast(n.sodiumMg, MEXICO_LIMITS.zeroCalorieBeverageSodiumMg);
  }
  // A 0 kcal solid with any sodium has an unbounded mg/kcal ratio.
  const perKcal =
    n.energyKcal > 0
      ? n.sodiumMg / n.energyKcal
      : n.sodiumMg > 0
        ? Infinity
        : 0;
  return (
    atLeast(n.sodiumMg, MEXICO_LIMITS.sodiumMg) ||
    atLeast(perKcal, MEXICO_LIMITS.sodiumMgPerKcal)
  );
}

function mexicoWarnings(
  n: NutrientsPer100,
  addedSugars: number | null,
  energyKnown: boolean
): FrontOfPackWarning[] {
  const warnings: FrontOfPackWarning[] = [];
  const energyShare = (kcal: number) =>
    n.energyKcal > 0 ? kcal / n.energyKcal : 0;
  if (mexicoExcessCalories(n, addedSugars)) warnings.push('calories');
  if (
    addedSugars !== null &&
    atLeast(
      energyShare(addedSugars * KCAL_PER_G_SUGAR),
      MEXICO_LIMITS.sugarEnergyShare
    )
  ) {
    warnings.push('sugars');
  }
  if (
    atLeast(
      energyShare(n.saturatedFat * KCAL_PER_G_FAT),
      MEXICO_LIMITS.saturatedFatEnergyShare
    )
  ) {
    warnings.push('saturated_fat');
  }
  if (
    atLeast(
      energyShare(n.transFat * KCAL_PER_G_FAT),
      MEXICO_LIMITS.transFatEnergyShare
    )
  ) {
    warnings.push('trans_fat');
  }
  if (mexicoExcessSodium(n, energyKnown)) warnings.push('sodium');
  return warnings;
}

/*
 * Low / medium / high per nutrient. Unlike the warnings above, every nutrient
 * the label covers is rated, and a nutrient the food has no value for is
 * reported as unknown (level null), never as low.
 */

// United States, FDA proposed rule "Food Labeling: Front-of-Package Nutrition
// Information" (90 FR 5426, 2025-01-16, docket FDA-2024-N-2910), not final.
// Each nutrient is rated by its % Daily Value per serving as the Nutrition
// Facts label declares it (a whole percent): Low at 5% or less, High at 20% or
// more, Med in between. Daily Values for adults and children 4 years and older,
// 21 CFR 101.9(c)(8)(iv) and (9).
// https://www.federalregister.gov/documents/2025/01/16/2025-00778/food-labeling-front-of-package-nutrition-information
const USA_DAILY_VALUES = {
  saturated_fat: 20,
  sodium: 2300,
  added_sugars: 50,
} as const;
const USA_LOW_MAX_PERCENT = 5;
const USA_HIGH_MIN_PERCENT = 20;

function usaLevel(dailyValuePercent: number): NutrientLevel {
  if (dailyValuePercent <= USA_LOW_MAX_PERCENT) return 'low';
  if (dailyValuePercent >= USA_HIGH_MIN_PERCENT) return 'high';
  return 'medium';
}

/** The FDA box, per the default serving as entered (any unit). */
export function usaNutrientLevels(
  variant: HealthScoreVariantInput | null | undefined
): NutrientLevels | null {
  if (!variant) return null;
  const entry = (
    nutrient: keyof typeof USA_DAILY_VALUES,
    unit: 'g' | 'mg'
  ): NutrientLevelEntry => {
    const amount = toNumber(variant[nutrient]);
    if (amount === null || amount < 0) {
      return {
        nutrient,
        level: null,
        amount: null,
        unit,
        daily_value_percent: null,
      };
    }
    const percent = Math.round(
      fixed((amount / USA_DAILY_VALUES[nutrient]) * 100)
    );
    return {
      nutrient,
      level: usaLevel(percent),
      amount,
      unit,
      daily_value_percent: percent,
    };
  };
  return {
    basis: 'serving',
    entries: [
      entry('saturated_fat', 'g'),
      entry('sodium', 'mg'),
      entry('added_sugars', 'g'),
    ],
  };
}

// United Kingdom, "Guide to creating a front of pack (FoP) nutrition label for
// pre-packed products sold through retail outlets" (Department of Health and
// Social Care, FSA, updated November 2016), Annex 3, tables 2 (food per 100 g,
// whether or not sold by volume) and 3 (drinks per 100 ml). Low is "<=", high
// is ">". A food portion over 100 g, or a drink portion over 150 ml, is also
// high when the portion itself crosses the per-portion limit. Energy is never
// coloured.
// https://assets.publishing.service.gov.uk/media/69b3f02a9d8b52961a62b3c7/fop-guidance_0.pdf
interface UkLimits {
  lowMax: number;
  highAbove: number;
  portionHighAbove: number;
}
const UK_FOOD_LIMITS: Record<
  'fat' | 'saturated_fat' | 'sugars' | 'salt',
  UkLimits
> = {
  fat: { lowMax: 3, highAbove: 17.5, portionHighAbove: 21 },
  saturated_fat: { lowMax: 1.5, highAbove: 5, portionHighAbove: 6 },
  sugars: { lowMax: 5, highAbove: 22.5, portionHighAbove: 27 },
  salt: { lowMax: 0.3, highAbove: 1.5, portionHighAbove: 1.8 },
};
const UK_DRINK_LIMITS: typeof UK_FOOD_LIMITS = {
  fat: { lowMax: 1.5, highAbove: 8.75, portionHighAbove: 10.5 },
  saturated_fat: { lowMax: 0.75, highAbove: 2.5, portionHighAbove: 3 },
  sugars: { lowMax: 2.5, highAbove: 11.25, portionHighAbove: 13.5 },
  salt: { lowMax: 0.3, highAbove: 0.75, portionHighAbove: 0.9 },
};
const UK_FOOD_PORTION_RULE_ABOVE = 100;
const UK_DRINK_PORTION_RULE_ABOVE = 150;

/**
 * The UK traffic light, per 100 g or 100 ml. Null when the serving has no
 * weight or volume basis. The drink table applies to foods given the Beverage
 * category, as the Nutri-Score does; a soup in ml uses the food table.
 */
export function ukNutrientLevels(
  variant: HealthScoreVariantInput | null | undefined,
  category: NutriScoreCategory = 'general'
): NutrientLevels | null {
  const n = nutrientsPer100(variant, category);
  if (!n || !variant) return null;
  const drink = category === 'beverage';
  const limits = drink ? UK_DRINK_LIMITS : UK_FOOD_LIMITS;
  const portionRule =
    n.servingAmount >
    (drink ? UK_DRINK_PORTION_RULE_ABOVE : UK_FOOD_PORTION_RULE_ABOVE);
  const volume =
    getUnitCategory(variant.serving_unit?.trim() ?? '') === 'volume';

  const entry = (
    nutrient: keyof typeof UK_FOOD_LIMITS,
    raw: NumericLike,
    per100: number | null
  ): NutrientLevelEntry => {
    if (toNumber(raw) === null || per100 === null || per100 < 0) {
      return {
        nutrient,
        level: null,
        amount: null,
        unit: 'g',
        daily_value_percent: null,
      };
    }
    const limit = limits[nutrient];
    const portion = (per100 * n.servingAmount) / 100;
    let level: NutrientLevel = 'medium';
    if (
      above(per100, limit.highAbove) ||
      (portionRule && above(portion, limit.portionHighAbove))
    ) {
      level = 'high';
    } else if (!above(per100, limit.lowMax)) {
      level = 'low';
    }
    return {
      nutrient,
      level,
      amount: per100,
      unit: 'g',
      daily_value_percent: null,
    };
  };
  return {
    basis: volume ? 'per_100ml' : 'per_100g',
    entries: [
      entry('fat', variant.fat, n.fat),
      entry('saturated_fat', variant.saturated_fat, n.saturatedFat),
      entry('sugars', variant.sugars, n.sugars),
      entry('salt', variant.sodium, (n.sodiumMg / 1000) * SALT_PER_SODIUM),
    ],
  };
}

export function computeFoodHealthScore(
  food: HealthScoreFoodInput
): FoodHealthScore {
  const nutrients = nutrientsPer100(
    food.default_variant,
    food.nutri_score_category ?? 'general'
  );
  const published = providerGrade(food);
  const computed = nutrients?.hasScoreInputs
    ? computeNutriScore(nutrients, toNumber(food.fruit_veg_legume_percent))
    : null;

  let nutriScore: NutriScoreResult | null = null;
  if (published) {
    nutriScore = { grade: published, score: null, source: 'provider' };
  } else if (computed) {
    nutriScore = { ...computed, source: 'computed' };
  }

  const nutrientLevels = {
    usa: usaNutrientLevels(food.default_variant),
    uk: ukNutrientLevels(
      food.default_variant,
      food.nutri_score_category ?? 'general'
    ),
  };
  if (!nutrients) {
    return {
      nutri_score: nutriScore,
      warnings: { brazil: [], chile: [], mexico: [], usa: [], uk: [] },
      nutrient_levels: nutrientLevels,
    };
  }
  const { addedSugars } = nutrients;
  return {
    nutri_score: nutriScore,
    nutrient_levels: nutrientLevels,
    warnings: {
      usa: [],
      uk: [],
      brazil: brazilWarnings(nutrients, addedSugars),
      chile: chileWarnings(nutrients, addedSugars),
      mexico: mexicoWarnings(
        nutrients,
        addedSugars,
        toNumber(food.default_variant?.calories) !== null
      ),
    },
  };
}

/** Adds `health_score` to a food row without touching its other fields. */
export function withFoodHealthScore<T extends HealthScoreFoodInput>(
  food: T
): T & { health_score: FoodHealthScore } {
  return { ...food, health_score: computeFoodHealthScore(food) };
}
