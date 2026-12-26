import type {
  MedicationDoseMark,
  MedicationDoseMarkChange,
} from '../medications/doseMarks.ts';
import { addDays } from '../utils/timezone.ts';
import { SINCE_START_MAX_DAYS_AGO, type CompareSinceResult } from './since.ts';

/** A day one medication started, changed dose or stopped, as a since question can start on it. */
export type CompareMedicationMark = Pick<
  MedicationDoseMarkChange,
  'kind' | 'dose'
> & { date: string };

/** One medication's marks a since question can start on (the last 730 days, before today), oldest first. */
export function medicationSinceMarks(
  marks: readonly MedicationDoseMark[],
  medicationId: string,
  today: string
): CompareMedicationMark[] {
  const oldest = addDays(today, -SINCE_START_MAX_DAYS_AGO);
  return marks
    .filter((mark) => mark.date >= oldest && mark.date < today)
    .flatMap((mark) =>
      mark.changes
        .filter((change) => change.medicationId === medicationId)
        .map(({ kind, dose }) => ({ date: mark.date, kind, dose }))
    );
}

/** The day offered first: when the medication started, else its latest change, else when it stopped. */
export function suggestedMedicationStart(
  marks: readonly CompareMedicationMark[]
): string | null {
  const latest = (kind: CompareMedicationMark['kind']) =>
    marks.filter((mark) => mark.kind === kind).at(-1)?.date;
  return latest('start') ?? latest('change') ?? latest('stop') ?? null;
}

/**
 * The medication's other changes on the days compared. They matter to the reader: with a second
 * dose change among those days, the averages mix more than one dose.
 */
export function otherMarksCompared(
  marks: readonly CompareMedicationMark[],
  result: CompareSinceResult
): CompareMedicationMark[] {
  const { before, since, start } = result;
  const within = (date: string) =>
    [before, since].some(
      (s) => s !== undefined && s.days > 0 && date >= s.from && date <= s.to
    );
  return marks.filter((mark) => mark.date !== start && within(mark.date));
}
