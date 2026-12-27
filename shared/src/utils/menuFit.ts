import {
  MENU_SCAN_BEST_FIT_COUNT,
  type MenuDish,
  type MenuFitReason,
  type MenuRange,
  type MenuRanking,
} from '../schemas/api/MenuScan.api.zod.ts';

/**
 * The plain rules behind a scanned menu. The AI only reads the menu and guesses
 * the nutrition; the ranges and the order are worked out here, so the same menu
 * always comes out the same way.
 */

/** A guess is never shown narrower than this far either side of its middle. */
export const MENU_GUESS_MIN_SPREAD = 0.25;
export const MENU_CALORIE_ROUNDING = 50;
const OVER_CALORIES_WEIGHT = 60;
const SHORT_PROTEIN_WEIGHT = 40;

/**
 * Widens a guessed range to at least 25% either side of its middle and rounds
 * it outward to `step`.
 */
export function widenGuessRange(
  low: number,
  high: number,
  step = 1
): MenuRange {
  const lower = Math.max(0, Math.min(low, high));
  const upper = Math.max(0, low, high);
  const middle = (lower + upper) / 2;
  return {
    low:
      Math.floor(Math.min(lower, middle * (1 - MENU_GUESS_MIN_SPREAD)) / step) *
      step,
    high:
      Math.ceil(Math.max(upper, middle * (1 + MENU_GUESS_MIN_SPREAD)) / step) *
      step,
  };
}

export const menuRangeMiddle = (range: MenuRange): number =>
  (range.low + range.high) / 2;

export interface MenuRemaining {
  /** Calories left today; zero or less means the goal is used up. */
  calories: number;
  /** Protein grams left today. */
  protein: number;
  /** Breakfast, lunch and dinner not yet logged today. */
  mainMealsLeft: number;
}

export type RankableDish = Pick<MenuDish, 'calories' | 'protein'>;

export interface MenuRankingResult {
  ranking: MenuRanking;
  bestFit: number[];
  /** One per dish, in the order given. */
  reasons: (MenuFitReason | null)[];
}

/** 0 to 100. Loses points for going over calories and for little protein. */
export function menuFitScore(
  dish: RankableDish,
  remaining: MenuRemaining
): number {
  const calories = menuRangeMiddle(dish.calories);
  const over =
    Math.max(0, calories - remaining.calories) /
    Math.max(1, remaining.calories);
  const fairShare =
    Math.max(0, remaining.protein) / Math.max(1, remaining.mainMealsLeft);
  const short =
    fairShare > 0
      ? Math.max(0, fairShare - menuRangeMiddle(dish.protein)) / fairShare
      : 0;
  return (
    100 -
    OVER_CALORIES_WEIGHT * Math.min(1, over) -
    SHORT_PROTEIN_WEIGHT * Math.min(1, short)
  );
}

function reasonFor(
  dish: RankableDish,
  remaining: MenuRemaining
): MenuFitReason {
  const left = Math.max(0, remaining.calories);
  const difference = left - menuRangeMiddle(dish.calories);
  const rounded = Math.round(Math.abs(difference) / 10) * 10;
  if (difference < 0) return { code: 'over', kcal: rounded };
  const fairShare =
    Math.max(0, remaining.protein) / Math.max(1, remaining.mainMealsLeft);
  // Under half a fair share of protein is worth saying over the calories left.
  if (menuRangeMiddle(dish.protein) < fairShare / 2) {
    return { code: 'low_protein', kcal: rounded };
  }
  return { code: 'leaves', kcal: rounded };
}

/**
 * Orders dishes against what is left of the day. Equal scores keep the menu's
 * order. Without goals there is nothing to rank against.
 */
export function rankMenuDishes(
  dishes: readonly RankableDish[],
  remaining: MenuRemaining | null
): MenuRankingResult {
  if (!remaining) {
    return {
      ranking: 'no_goals',
      bestFit: [],
      reasons: dishes.map(() => null),
    };
  }
  const usedUp = remaining.calories <= 0;
  const bestFit = dishes
    .map((dish, index) => ({
      index,
      // Higher is better.
      score: usedUp
        ? -menuRangeMiddle(dish.calories)
        : menuFitScore(dish, remaining),
    }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, MENU_SCAN_BEST_FIT_COUNT)
    .map((entry) => entry.index);
  return {
    ranking: usedUp ? 'no_calories_left' : 'fit',
    bestFit,
    reasons: dishes.map((dish) => reasonFor(dish, remaining)),
  };
}

const escapeRegExp = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Which of `tracked` allergens `text` names, as whole words and allowing for a
 * plural ("peanuts" matches "peanut sauce"). Finding none says nothing about
 * whether a dish is safe.
 */
export function findAllergenMentions(
  text: string,
  tracked: readonly string[]
): string[] {
  return tracked.filter((allergen) => {
    const stem = allergen.trim().toLowerCase().replace(/s$/, '');
    if (!stem) return false;
    return new RegExp(
      `(?<![\\p{L}\\p{N}])${escapeRegExp(stem)}(?:e?s)?(?![\\p{L}\\p{N}])`,
      'iu'
    ).test(text);
  });
}
