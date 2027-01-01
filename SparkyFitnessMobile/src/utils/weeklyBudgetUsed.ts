import type { WeeklyCalorieBudgetDay } from '@workspace/shared';

/** What the week has used so far, the shown day included, in kcal. */
export const weeklyBudgetUsed = (
  budget: Pick<WeeklyCalorieBudgetDay, 'eatenSoFar' | 'openEaten'>,
  eatenToday: number
): number =>
  budget.eatenSoFar + (budget.openEaten ?? 0) + Math.max(0, eatenToday);
