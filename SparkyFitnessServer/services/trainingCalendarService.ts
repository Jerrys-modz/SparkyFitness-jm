import reportRepository from '../models/reportRepository.js';
import { getDailyWalkingLoads } from './walkingLoadService.js';
import {
  loadFirstDayOfWeek,
  loadPlannedTraining,
} from './plannedTrainingService.js';
import { loadUserTimezone } from '../utils/timezoneLoader.js';
import { getRecordedTimeOffDays } from './trainingBreakService.js';
import { log } from '../config/logging.js';
import {
  addDays,
  compareDays,
  computeFitnessFatigue,
  detectTrainingConflicts,
  CURVE_DAYS,
  WARMUP_DAYS,
  sportLoadOf,
  todayInZone,
  weeklyTotals,
  type CompletedItem,
  type PlannedItem,
  type PlanSlot,
  type PlanTemplateInput,
  type RunProgramResponse,
  type TrainingCalendarResponse,
} from '@workspace/shared';

/** What a range of days was planned as and done as, before any curve or total. */
export interface PlannedWork {
  /** The person's local today. */
  today: string;
  program: RunProgramResponse | null;
  plans: PlanTemplateInput[];
  /** The planned slots, by id: which plan items each planned item stands for. */
  slots: ReadonlyMap<string, PlanSlot>;
  planned: PlannedItem[];
  completed: CompletedItem[];
}

/**
 * The planning half of the training calendar: the run program's workouts and
 * the scheduled workout plans for a range of local days, matched with the
 * diary. The calendar feed uses it on its own, without the fitness curves.
 */
export async function getPlannedWork(
  authenticatedUserId: string,
  targetUserId: string,
  start: string,
  end: string,
  today: string
): Promise<PlannedWork> {
  const inRange = (day: string) =>
    compareDays(day, start) >= 0 && compareDays(day, end) <= 0;
  const { program, plans, slots, matched } = await loadPlannedTraining(
    authenticatedUserId,
    targetUserId,
    // The first day of the week only widens the window clashes are judged over.
    { start, end, today, firstDayOfWeek: 0, withZones: false }
  );
  return {
    today,
    program,
    plans,
    slots: new Map(slots.map((slot) => [slot.id, slot])),
    planned: matched.planned.filter((item) => inRange(item.day)),
    completed: matched.completed.filter((item) => inRange(item.day)),
  };
}

/**
 * Planned against completed for a range of local days: the run program's
 * workouts and the scheduled workout plans (planned), the diary's exercise
 * entries (completed), weekly totals, and training load per sport. Load is the
 * training-load report's own model (`sessionLoad`), and the fitness / fatigue /
 * form figure is the same curve the readiness score uses.
 */
async function getTrainingCalendar(
  authenticatedUserId: string,
  targetUserId: string,
  start: string,
  end: string
): Promise<TrainingCalendarResponse> {
  try {
    const inRange = (day: string) =>
      compareDays(day, start) >= 0 && compareDays(day, end) <= 0;
    const timezone = await loadUserTimezone(targetUserId);
    const today = todayInZone(timezone);
    const firstDayOfWeek = await loadFirstDayOfWeek(targetUserId);
    const [training, curveSessions, walking] = await Promise.all([
      loadPlannedTraining(authenticatedUserId, targetUserId, {
        start,
        end,
        today,
        firstDayOfWeek,
      }),
      reportRepository.getTrainingLoadSessions(
        targetUserId,
        addDays(today, -(CURVE_DAYS + WARMUP_DAYS - 1)),
        today
      ),
      // The same walking the Reports form counts, so both show one form.
      getDailyWalkingLoads(
        targetUserId,
        addDays(today, -(CURVE_DAYS + WARMUP_DAYS - 1)),
        today,
        timezone
      ),
    ]);
    const { matched, floors, pauses } = training;
    // Someone viewing for the owner gets the dates as recorded, not the
    // extension of a sick break that would show its reason.
    const shownPauses =
      authenticatedUserId === targetUserId
        ? pauses
        : await getRecordedTimeOffDays(targetUserId, today);
    const conflicts = detectTrainingConflicts(training.slots, {
      today,
      firstDayOfWeek,
      planned: matched.planned,
    }).filter((conflict) => conflict.days.some(inRange));
    // The margin only served matching: what is shown and totalled is the range.
    const planned = matched.planned.filter((item) => inRange(item.day));
    const completed = matched.completed.filter((item) => inRange(item.day));
    const curve = computeFitnessFatigue(
      curveSessions,
      today,
      floors,
      CURVE_DAYS,
      walking
    );

    return {
      start,
      end,
      today,
      timeOff: shownPauses.filter(
        (pause) =>
          compareDays(pause.start, end) <= 0 &&
          (pause.end === null || compareDays(pause.end, start) >= 0)
      ),
      planned,
      completed,
      conflicts,
      weeks: weeklyTotals(planned, completed, start, end, firstDayOfWeek),
      sportLoad: sportLoadOf(completed, start, end, firstDayOfWeek),
      fitnessFatigue: { today: curve.today, status: curve.status },
    };
  } catch (error) {
    log(
      'error',
      `Error building training calendar for user ${targetUserId} by ${authenticatedUserId}:`,
      error
    );
    throw error;
  }
}

export { getTrainingCalendar };
export default { getTrainingCalendar, getPlannedWork };
