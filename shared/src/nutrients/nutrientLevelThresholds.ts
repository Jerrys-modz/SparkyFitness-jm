import { z } from 'zod/v4';
import type {
  NutrientLevel,
  NutrientLevelRegion,
  NutrientLevels,
} from './foodHealthScore.ts';

/*
 * The cut-offs behind the United States and United Kingdom nutrient ratings.
 * The defaults are the published ones; a person may move any of them
 * (`user_preferences.nutrient_level_thresholds`, a partial override stored as
 * given), and both apps re-rate the server's amounts with the result, so a
 * value they never changed keeps following the official one.
 */

// United States, FDA proposed rule "Food Labeling: Front-of-Package Nutrition
// Information" (90 FR 5426, 2025-01-16), proposed 21 CFR 101.6(a)(2)(iv):
// Low "5% DV or less", Med "6% to 19% DV", High "20% DV or more", on the
// whole-number %DV the Nutrition Facts label declares.
// United Kingdom, "Guide to creating a front of pack (FoP) nutrition label"
// (DHSC/FSA, updated November 2016), tables 2 and 3: low is "<=", high is ">",
// per 100 g (food, whether or not sold by volume) or 100 ml (drinks), and a
// portion over 100 g or 150 ml is also high above the per-portion limit.
// https://assets.publishing.service.gov.uk/media/69b3f02a9d8b52961a62b3c7/fop-guidance_0.pdf

export const UK_LEVEL_NUTRIENTS = [
  'fat',
  'saturated_fat',
  'sugars',
  'salt',
] as const;
export type UkLevelNutrient = (typeof UK_LEVEL_NUTRIENTS)[number];
export const UK_LEVEL_TABLES = ['food', 'drink'] as const;
export type UkLevelTable = (typeof UK_LEVEL_TABLES)[number];

export interface UkNutrientLimit {
  /** Low at or below this many grams per 100 g/ml. */
  low_max: number;
  /** High above this many grams per 100 g/ml. */
  high_above: number;
  /** High above this many grams in one large portion. */
  portion_high_above: number;
}

export interface NutrientLevelThresholds {
  usa: {
    /** Low at or below this whole percent of the Daily Value. */
    low_max_percent: number;
    /** High at or above this whole percent of the Daily Value. */
    high_min_percent: number;
  };
  uk: Record<UkLevelTable, Record<UkLevelNutrient, UkNutrientLimit>>;
}

export const NUTRIENT_LEVEL_DEFAULTS: NutrientLevelThresholds = {
  usa: { low_max_percent: 5, high_min_percent: 20 },
  uk: {
    food: {
      fat: { low_max: 3, high_above: 17.5, portion_high_above: 21 },
      saturated_fat: { low_max: 1.5, high_above: 5, portion_high_above: 6 },
      sugars: { low_max: 5, high_above: 22.5, portion_high_above: 27 },
      salt: { low_max: 0.3, high_above: 1.5, portion_high_above: 1.8 },
    },
    drink: {
      fat: { low_max: 1.5, high_above: 8.75, portion_high_above: 10.5 },
      saturated_fat: { low_max: 0.75, high_above: 2.5, portion_high_above: 3 },
      sugars: { low_max: 2.5, high_above: 11.25, portion_high_above: 13.5 },
      salt: { low_max: 0.3, high_above: 0.75, portion_high_above: 0.9 },
    },
  },
};

/** A UK portion above this (g for food, ml for drinks) also gets the per-portion check. Not configurable. */
export const UK_PORTION_RULE_ABOVE: Record<UkLevelTable, number> = {
  food: 100,
  drink: 150,
};

/** Grams per 100 g/ml or per portion; nothing a food can hold is more. */
const UK_GRAMS_MAX = 100;

const percentSchema = z.number().int().min(0).max(100);
const gramsSchema = z.number().min(0).max(UK_GRAMS_MAX);
const ukLimitOverrideSchema = z
  .object({
    low_max: gramsSchema,
    high_above: gramsSchema,
    portion_high_above: gramsSchema,
  })
  .partial()
  .strict();
const ukTableOverrideSchema = z
  .object({
    fat: ukLimitOverrideSchema,
    saturated_fat: ukLimitOverrideSchema,
    sugars: ukLimitOverrideSchema,
    salt: ukLimitOverrideSchema,
  })
  .partial()
  .strict();

const overrideShapeSchema = z
  .object({
    usa: z
      .object({
        low_max_percent: percentSchema,
        high_min_percent: percentSchema,
      })
      .partial()
      .strict(),
    uk: z
      .object({ food: ukTableOverrideSchema, drink: ukTableOverrideSchema })
      .partial()
      .strict(),
  })
  .partial()
  .strict();

export type NutrientLevelThresholdOverrides = z.infer<
  typeof overrideShapeSchema
>;

/** Why a set of overrides cannot be saved; ids only, the apps word them. */
export type NutrientLevelThresholdIssue =
  | { code: 'usa_order' }
  | { code: 'uk_order'; table: UkLevelTable; nutrient: UkLevelNutrient };

/**
 * The defaults with the person's overrides on top. Overrides that do not
 * parse (a stored value from a newer app, say) are ignored rather than
 * failing the rating.
 */
export function resolveNutrientLevelThresholds(
  overrides: unknown
): NutrientLevelThresholds {
  const parsed = overrideShapeSchema.safeParse(overrides ?? {});
  const o = parsed.success ? parsed.data : {};
  const uk = {} as NutrientLevelThresholds['uk'];
  for (const table of UK_LEVEL_TABLES) {
    const limits = {} as Record<UkLevelNutrient, UkNutrientLimit>;
    for (const nutrient of UK_LEVEL_NUTRIENTS) {
      limits[nutrient] = {
        ...NUTRIENT_LEVEL_DEFAULTS.uk[table][nutrient],
        ...o.uk?.[table]?.[nutrient],
      };
    }
    uk[table] = limits;
  }
  return { usa: { ...NUTRIENT_LEVEL_DEFAULTS.usa, ...o.usa }, uk };
}

/** Low must stay below High, once the overrides are merged with the defaults. */
export function nutrientLevelThresholdIssues(
  thresholds: NutrientLevelThresholds
): NutrientLevelThresholdIssue[] {
  const issues: NutrientLevelThresholdIssue[] = [];
  if (thresholds.usa.low_max_percent >= thresholds.usa.high_min_percent) {
    issues.push({ code: 'usa_order' });
  }
  for (const table of UK_LEVEL_TABLES) {
    for (const nutrient of UK_LEVEL_NUTRIENTS) {
      const limit = thresholds.uk[table][nutrient];
      if (limit.low_max >= limit.high_above) {
        issues.push({ code: 'uk_order', table, nutrient });
      }
    }
  }
  return issues;
}

/** What the server stores and the apps send: a partial override whose result keeps Low below High. */
export const nutrientLevelThresholdOverridesSchema = overrideShapeSchema.refine(
  (overrides) =>
    nutrientLevelThresholdIssues(resolveNutrientLevelThresholds(overrides))
      .length === 0,
  { message: 'Each Low threshold must be below its High threshold.' } // i18n-ignore: API validation message
);

function sameNumber(a: number, b: number): boolean {
  return Math.abs(a - b) < 1e-9;
}

/** Whether the person's thresholds for a region differ from the published ones. */
export function nutrientLevelThresholdsAreCustom(
  region: NutrientLevelRegion,
  thresholds: NutrientLevelThresholds
): boolean {
  if (region === 'usa') {
    const d = NUTRIENT_LEVEL_DEFAULTS.usa;
    return (
      thresholds.usa.low_max_percent !== d.low_max_percent ||
      thresholds.usa.high_min_percent !== d.high_min_percent
    );
  }
  return UK_LEVEL_TABLES.some((table) =>
    UK_LEVEL_NUTRIENTS.some((nutrient) => {
      const a = thresholds.uk[table][nutrient];
      const d = NUTRIENT_LEVEL_DEFAULTS.uk[table][nutrient];
      return (
        !sameNumber(a.low_max, d.low_max) ||
        !sameNumber(a.high_above, d.high_above) ||
        !sameNumber(a.portion_high_above, d.portion_high_above)
      );
    })
  );
}

/** The US level for a whole-number %DV. */
export function usaLevelFor(
  dailyValuePercent: number,
  thresholds: NutrientLevelThresholds['usa'] = NUTRIENT_LEVEL_DEFAULTS.usa
): NutrientLevel {
  if (dailyValuePercent <= thresholds.low_max_percent) return 'low';
  if (dailyValuePercent >= thresholds.high_min_percent) return 'high';
  return 'medium';
}

// Rounds away float noise (0.034 g x 100 is 3.4000000000000004) before a
// strict comparison, so a value exactly on a limit stays on it.
function above(value: number, limit: number): boolean {
  return Number(value.toFixed(6)) > limit;
}

/**
 * The UK level for an amount per 100 g/ml. `portion` is the amount in one
 * portion when the portion is large enough for the per-portion check, else
 * null.
 */
export function ukLevelFor(
  per100: number,
  portion: number | null,
  limit: UkNutrientLimit
): NutrientLevel {
  if (
    above(per100, limit.high_above) ||
    (portion !== null && above(portion, limit.portion_high_above))
  ) {
    return 'high';
  }
  return above(per100, limit.low_max) ? 'medium' : 'low';
}

function isUkLevelNutrient(nutrient: string): nutrient is UkLevelNutrient {
  return UK_LEVEL_NUTRIENTS.some((known) => known === nutrient);
}

/**
 * Rates the server's amounts again with the person's thresholds. Unknown
 * entries stay unknown. A UK answer from a server without `table` and
 * `serving_amount` is returned as it came.
 */
export function applyNutrientLevelThresholds(
  region: NutrientLevelRegion,
  levels: NutrientLevels,
  thresholds: NutrientLevelThresholds
): NutrientLevels {
  if (region === 'usa') {
    return {
      ...levels,
      entries: levels.entries.map((entry) =>
        entry.level === null || entry.daily_value_percent === null
          ? entry
          : {
              ...entry,
              level: usaLevelFor(entry.daily_value_percent, thresholds.usa),
            }
      ),
    };
  }
  const table = levels.table;
  const servingAmount = levels.serving_amount;
  if (!table || servingAmount === undefined) return levels;
  const portionRule =
    servingAmount !== null && servingAmount > UK_PORTION_RULE_ABOVE[table];
  return {
    ...levels,
    entries: levels.entries.map((entry) => {
      if (
        entry.level === null ||
        entry.amount === null ||
        !isUkLevelNutrient(entry.nutrient)
      ) {
        return entry;
      }
      const portion =
        portionRule && servingAmount !== null
          ? (entry.amount * servingAmount) / 100
          : null;
      return {
        ...entry,
        level: ukLevelFor(
          entry.amount,
          portion,
          thresholds.uk[table][entry.nutrient]
        ),
      };
    }),
  };
}

export type UsaThresholdKey = keyof NutrientLevelThresholds['usa'];
export type UkThresholdKey = keyof UkNutrientLimit;

function isEmptyObject(value: object): boolean {
  return Object.keys(value).length === 0;
}

/**
 * The overrides with one US threshold set; a value equal to the published one
 * (or null) removes the override, so the stored object holds only real changes
 * and a threshold left alone keeps following the published one.
 */
export function withUsaThreshold(
  overrides: NutrientLevelThresholdOverrides,
  key: UsaThresholdKey,
  value: number | null
): NutrientLevelThresholdOverrides {
  const usa = { ...overrides.usa };
  if (value === null || value === NUTRIENT_LEVEL_DEFAULTS.usa[key]) {
    delete usa[key];
  } else {
    usa[key] = value;
  }
  const { usa: _old, ...rest } = overrides;
  return isEmptyObject(usa) ? rest : { ...rest, usa };
}

/** As `withUsaThreshold`, for one UK limit of one table and nutrient. */
export function withUkThreshold(
  overrides: NutrientLevelThresholdOverrides,
  table: UkLevelTable,
  nutrient: UkLevelNutrient,
  key: UkThresholdKey,
  value: number | null
): NutrientLevelThresholdOverrides {
  const limit = { ...overrides.uk?.[table]?.[nutrient] };
  if (
    value === null ||
    sameNumber(value, NUTRIENT_LEVEL_DEFAULTS.uk[table][nutrient][key])
  ) {
    delete limit[key];
  } else {
    limit[key] = value;
  }
  const tableOverrides = { ...overrides.uk?.[table] };
  if (isEmptyObject(limit)) delete tableOverrides[nutrient];
  else tableOverrides[nutrient] = limit;
  const uk = { ...overrides.uk };
  if (isEmptyObject(tableOverrides)) delete uk[table];
  else uk[table] = tableOverrides;
  const { uk: _old, ...rest } = overrides;
  return isEmptyObject(uk) ? rest : { ...rest, uk };
}
