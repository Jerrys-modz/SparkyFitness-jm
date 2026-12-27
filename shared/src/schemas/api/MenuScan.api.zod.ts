import { z } from 'zod';

/**
 * Contract for `POST /api/foods/scan-menu`: photos of a restaurant menu in,
 * dishes ranked against what is left of the day's goals out. Nothing is saved.
 *
 * Failures use the food photo estimate's error codes
 * (`FoodPhotoEstimateErrorCode`), since the photo limits are the same.
 */

/** A long menu means a large, paid-for AI answer, so the list is capped. */
export const MENU_SCAN_MAX_DISHES = 40;
export const MENU_SCAN_BEST_FIT_COUNT = 3;

export const menuScanRequestSchema = z.object({
  images: z
    .array(z.object({ image: z.string(), mime_type: z.string() }))
    .min(1),
  /** The diary day whose remaining goals the dishes are ranked against. */
  date: z.iso.date(),
});

export const menuRangeSchema = z.object({
  low: z.number(),
  high: z.number(),
});

/**
 * Why a dish sits where it does. Ids and numbers only; each app words them.
 * `leaves` / `over` are calories against what is left of the day.
 */
export const menuFitReasonSchema = z.discriminatedUnion('code', [
  z.object({ code: z.literal('leaves'), kcal: z.number() }),
  z.object({ code: z.literal('over'), kcal: z.number() }),
  z.object({ code: z.literal('low_protein'), kcal: z.number() }),
]);

export const menuDishSchema = z.object({
  name: z.string(),
  description: z.string(),
  section: z.string(),
  /** True when the menu prints the calories: then low and high are equal. */
  caloriesFromMenu: z.boolean(),
  calories: menuRangeSchema,
  protein: menuRangeSchema,
  carbs: menuRangeSchema,
  fat: menuRangeSchema,
  /**
   * The person's tracked allergens that the dish's menu text mentions. An empty
   * list never means the dish is safe.
   */
  allergenMentions: z.array(z.string()),
  /** Null when the dishes are not ranked, as without goals. */
  reason: menuFitReasonSchema.nullable(),
});

/**
 * `fit` ranks by calories and protein; `no_calories_left` by fewest calories;
 * `no_goals` keeps the menu's order.
 */
export const menuRankingSchema = z.enum([
  'fit',
  'no_calories_left',
  'no_goals',
]);

export const menuScanResponseSchema = z.object({
  /** In the menu's own order. */
  dishes: z.array(menuDishSchema),
  /** Indexes into `dishes`, best first. Empty without goals. */
  bestFit: z.array(z.number().int().nonnegative()),
  ranking: menuRankingSchema,
  /** True when the menu had more dishes than were read. */
  dishesOmitted: z.boolean(),
});

export type MenuScanRequest = z.infer<typeof menuScanRequestSchema>;
export type MenuRange = z.infer<typeof menuRangeSchema>;
export type MenuFitReason = z.infer<typeof menuFitReasonSchema>;
export type MenuDish = z.infer<typeof menuDishSchema>;
export type MenuRanking = z.infer<typeof menuRankingSchema>;
export type MenuScanResponse = z.infer<typeof menuScanResponseSchema>;
