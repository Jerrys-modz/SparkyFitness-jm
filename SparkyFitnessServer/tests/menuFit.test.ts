import { describe, expect, it } from 'vitest';
import {
  findAllergenMentions,
  rankMenuDishes,
  widenGuessRange,
  type MenuRemaining,
  type RankableDish,
} from '@workspace/shared';

const dish = (calories: number, protein: number): RankableDish => ({
  calories: { low: calories, high: calories },
  protein: { low: protein, high: protein },
});

const remaining: MenuRemaining = {
  calories: 800,
  protein: 60,
  mainMealsLeft: 2,
};

describe('widenGuessRange', () => {
  it('widens a narrow guess to 25% either side, rounded outward', () => {
    expect(widenGuessRange(600, 600, 50)).toEqual({ low: 450, high: 750 });
    expect(widenGuessRange(610, 620, 50)).toEqual({ low: 450, high: 800 });
  });

  it('keeps a range that is already wider, and sorts a reversed one', () => {
    expect(widenGuessRange(900, 300, 50)).toEqual({ low: 300, high: 900 });
  });
});

describe('rankMenuDishes', () => {
  it('puts a dish within budget with enough protein first', () => {
    const result = rankMenuDishes(
      [dish(1400, 40), dish(600, 5), dish(700, 35)],
      remaining
    );
    expect(result.ranking).toBe('fit');
    expect(result.bestFit).toEqual([2, 1, 0]);
    expect(result.reasons).toEqual([
      { code: 'over', kcal: 600 },
      { code: 'low_protein', kcal: 200 },
      { code: 'leaves', kcal: 100 },
    ]);
  });

  it('keeps the menu order for equal scores and picks three', () => {
    const same = dish(500, 40);
    expect(rankMenuDishes([same, same, same, same], remaining).bestFit).toEqual(
      [0, 1, 2]
    );
  });

  it('asks the whole remaining protein of the last meal of the day', () => {
    const dishes = [dish(500, 30), dish(500, 60)];
    expect(rankMenuDishes(dishes, remaining).bestFit).toEqual([0, 1]);
    expect(
      rankMenuDishes(dishes, { ...remaining, mainMealsLeft: 1 }).bestFit
    ).toEqual([1, 0]);
  });

  it('sorts by fewest calories when none are left', () => {
    const result = rankMenuDishes(
      [dish(900, 60), dish(300, 1), dish(600, 30)],
      { ...remaining, calories: -100 }
    );
    expect(result.ranking).toBe('no_calories_left');
    expect(result.bestFit).toEqual([1, 2, 0]);
    expect(result.reasons[1]).toEqual({ code: 'over', kcal: 300 });
  });

  it('does not rank without goals', () => {
    expect(rankMenuDishes([dish(500, 20)], null)).toEqual({
      ranking: 'no_goals',
      bestFit: [],
      reasons: [null],
    });
  });
});

describe('findAllergenMentions', () => {
  it('matches whole words and plurals', () => {
    const tracked = ['peanuts', 'eggs', 'tree nuts'];
    expect(findAllergenMentions('Peanut sauce, two eggs', tracked)).toEqual([
      'peanuts',
      'eggs',
    ]);
    expect(findAllergenMentions('Grilled eggplant', tracked)).toEqual([]);
    expect(findAllergenMentions('With tree nut crumble', tracked)).toEqual([
      'tree nuts',
    ]);
  });
});
