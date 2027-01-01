import { daysBetween, type SeasonBlockState } from '@workspace/shared';

/** Which week of a block `today` falls in, kept inside the block. */
export function seasonBlockWeek(
  block: Pick<SeasonBlockState, 'start_date' | 'end_date'>,
  today: string
): { week: number; total: number } {
  const weekOf = (day: string) =>
    Math.max(1, Math.floor(daysBetween(block.start_date, day) / 7) + 1);
  const total = weekOf(block.end_date);
  return { week: Math.min(weekOf(today), total), total };
}
