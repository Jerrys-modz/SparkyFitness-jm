import reportRepository, {
  type CalendarEntryRow,
} from '../models/reportRepository.js';
import workoutPlanTemplateRepository from '../models/workoutPlanTemplateRepository.js';
import preferenceRepository from '../models/preferenceRepository.js';
import { getRunProgram } from '../models/runProgramRepository.js';
import heartRateZoneService from './heartRateZoneService.js';
import { getDailyWalkingLoads } from './walkingLoadService.js';
import { loadUserTimezone } from '../utils/timezoneLoader.js';
import { log } from '../config/logging.js';
import {
  addDays,
  classifyActivitySport,
  compareDays,
  computeFitnessFatigue,
  conflictRange,
  detectTrainingConflicts,
  isHardRunPlan,
  plannedLegSets,
  calendarEntryLinks,
  CURVE_DAYS,
  WARMUP_DAYS,
  groupPresetEntries,
  loadSportGroup,
  MATCH_WINDOW_DAYS,
  MAX_CALENDAR_PLANS,
  MAX_PLAN_ASSIGNMENTS,
  matchPlan,
  planMinutes,
  planSessionSlot,
  programActivity,
  programSlots,
  sequentialPlanSlots,
  sportLoadOf,
  todayInZone,
  weeklyPlanSlots,
  weeklyTotals,
  type CalendarEntry,
  type GroupableEntry,
  type LoadSportGroup,
  type PlanAssignmentInput,
  type PlanSlot,
  type PlanTemplateInput,
  type ProgramPlanInput,
  type TrainingCalendarResponse,
} from '@workspace/shared';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A plan assignment's sport: a preset is strength work, an exercise by its name. */
function assignmentSport(
  name: string | null,
  isPreset: boolean
): LoadSportGroup {
  if (isPreset || !name) return 'strength';
  const group = loadSportGroup(
    classifyActivitySport({ exerciseName: name }).sport
  );
  return group === 'other' ? 'strength' : group;
}

function toEntry(
  row: CalendarEntryRow,
  programIndexByEntry: Map<string, number>
): GroupableEntry {
  const programIndex = programIndexByEntry.get(row.id);
  const links = [
    ...(programIndex !== undefined ? [`runProgram:${programIndex}`] : []),
    ...(row.workoutPlanAssignmentId !== null
      ? [`plan:${row.workoutPlanAssignmentId}`]
      : []),
  ];
  return {
    id: row.id,
    day: row.day,
    name: row.exerciseName,
    sport: loadSportGroup(
      classifyActivitySport({
        exerciseName: row.exerciseName,
        category: row.category,
        notes: row.notes,
        providerName: row.providerName,
        detailData: row.detailData,
        exerciseSourceId: row.exerciseSourceId,
      }).sport
    ),
    durationMinutes: row.durationMinutes,
    distanceKm: row.distanceKm,
    avgHeartRate: row.avgHeartRate,
    presetEntryId: row.presetEntryId,
    presetName: row.presetName,
    // An entry can be both a program workout and a plan item; it keeps both
    // links so each planned item can find it.
    linkKey: links[0] ?? null,
    alsoLinked: links.slice(1),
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
    // A planned item matches an entry up to MATCH_WINDOW_DAYS from its day, and
    // a past program day is rebuilt from the completions around it. So slots and
    // entries are both read and matched over the range widened by that margin,
    // and only the result is trimmed back: a day then has the same status
    // whatever range it was asked for.
    const matchStart = addDays(start, -MATCH_WINDOW_DAYS);
    const matchEnd = addDays(end, MATCH_WINDOW_DAYS);
    const timezone = await loadUserTimezone(targetUserId);
    const today = todayInZone(timezone);
    const preferences =
      await preferenceRepository.getUserPreferences(targetUserId);
    const rawFirstDay = preferences?.first_day_of_week;
    const firstDayOfWeek =
      rawFirstDay !== null && rawFirstDay !== undefined
        ? Number(rawFirstDay)
        : 0;
    // Clashes are judged over whole weeks around the range, so they too are the
    // same whatever range is asked for.
    const around = conflictRange(start, end, firstDayOfWeek);
    const planStart =
      compareDays(around.start, matchStart) < 0 ? around.start : matchStart;
    const planEnd =
      compareDays(around.end, matchEnd) > 0 ? around.end : matchEnd;

    const [rows, templates, program, zones, curveSessions, walking] =
      await Promise.all([
        reportRepository.getCalendarEntries(targetUserId, matchStart, matchEnd),
        workoutPlanTemplateRepository.getPlanTemplatesForCalendar(
          targetUserId,
          planStart,
          planEnd
        ),
        getRunProgram(targetUserId, authenticatedUserId),
        heartRateZoneService.resolveZonesForUser(targetUserId),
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

    // Which diary entry each finished program workout was done as, and on
    // which local day.
    const completionLog = (program?.completion_log ?? []).filter((c) =>
      UUID.test(c.entry_id)
    );
    const completionDays = await reportRepository.getEntryDays(
      targetUserId,
      completionLog.map((c) => c.entry_id)
    );
    const programIndexByEntry = new Map(
      completionLog.map((c) => [c.entry_id, c.index])
    );
    const completions = completionLog.flatMap((c) => {
      const day = completionDays.get(c.entry_id);
      return day ? [{ index: c.index, entryId: c.entry_id, day }] : [];
    });

    const entries = groupPresetEntries(
      rows.map((row) => toEntry(row, programIndexByEntry)),
      zones.floors
    );

    const programInput: ProgramPlanInput | null = program && {
      programId: program.program_id,
      activity: programActivity(program.program_id),
      enabled: program.enabled,
      total: program.workouts.length,
      next: program.next_index,
      minutes: program.workouts.map((w) => planMinutes(w.plan)),
      hard: program.workouts.map((w) => isHardRunPlan(w.plan)),
      schedule: {
        runDays: program.run_days,
        startDay: program.start_date,
        endDay: program.end_date,
      },
      doneDay: program.last_done_date,
      completions,
    };

    // Plans are user-owned and uncapped, so only a bounded part of them is read.
    const plans: PlanTemplateInput[] = templates
      .slice(0, MAX_CALENDAR_PLANS)
      .map((t) => ({
        id: t.id,
        name: t.plan_name,
        scheduleType: t.schedule_type,
        trainingDays: t.training_days ?? [],
        start: t.start_day,
        end: t.end_day,
        assignments: t.assignments
          .slice(0, MAX_PLAN_ASSIGNMENTS)
          .map((a): PlanAssignmentInput => ({
            id: a.id,
            dayOfWeek: a.day_of_week,
            sessionIndex: a.session_index,
            sessionName: a.session_name,
            name: a.name,
            sport: assignmentSport(a.name, a.is_preset),
            minutes: a.minutes === null ? null : Number(a.minutes),
            legSets: plannedLegSets(a.exercises ?? []),
          })),
      }));
    const nextByPlan = new Map<string, number[]>();
    // A plan with training days shows its coming sessions in any later range;
    // one without only has its next session, today.
    if (
      compareDays(today, planEnd) <= 0 &&
      plans.some(
        (p) =>
          p.scheduleType === 'sequential' &&
          (compareDays(today, planStart) >= 0 ||
            (p.trainingDays?.length ?? 0) > 0)
      )
    ) {
      // The plan's own progression says which session is next.
      const active =
        await workoutPlanTemplateRepository.getActiveWorkoutPlanForDate(
          targetUserId,
          today
        );
      for (const plan of active) {
        nextByPlan.set(
          String(plan.id),
          (plan.next_assignments ?? []).map((a) => Number(a.id))
        );
      }
    }
    const slotsBetween = (from: string, to: string): PlanSlot[] => [
      ...(programInput ? programSlots(programInput, today, from, to) : []),
      ...weeklyPlanSlots(plans, from, to),
      ...sequentialSlots(plans, entries, today, from, to, nextByPlan),
    ];

    const matched = matchPlan(
      slotsBetween(matchStart, matchEnd),
      entries,
      today,
      zones.floors
    );
    const conflicts = detectTrainingConflicts(
      slotsBetween(planStart, planEnd),
      { today, firstDayOfWeek, planned: matched.planned }
    ).filter((conflict) => conflict.days.some(inRange));
    // The margin only served matching: what is shown and totalled is the range.
    const planned = matched.planned.filter((item) => inRange(item.day));
    const completed = matched.completed.filter((item) => inRange(item.day));
    const curve = computeFitnessFatigue(
      curveSessions,
      today,
      zones.floors,
      CURVE_DAYS,
      walking
    );

    return {
      start,
      end,
      today,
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

/**
 * A sequential plan runs its sessions in order. Sessions already logged show on
 * the day they were done. With training days set, the coming ones fall on those
 * days; without them only the next one (per the plan's own progression) shows,
 * today. Neither puts another session on a day one was already logged.
 */
function sequentialSlots(
  plans: readonly PlanTemplateInput[],
  entries: readonly CalendarEntry[],
  today: string,
  start: string,
  end: string,
  nextByPlan: ReadonlyMap<string, readonly (number | string)[]>
): PlanSlot[] {
  const todayInRange =
    compareDays(today, start) >= 0 && compareDays(today, end) <= 0;
  const slots = new Map<string, PlanSlot>();
  const loggedToday = new Set<string>();
  for (const plan of plans) {
    if (plan.scheduleType !== 'sequential') continue;
    const sessions = new Map<number, PlanAssignmentInput[]>();
    for (const a of plan.assignments) {
      const key = a.sessionIndex ?? 1;
      sessions.set(key, [...(sessions.get(key) ?? []), a]);
    }
    // Which session each assignment link belongs to, built once.
    const sessionOfLink = new Map<string, [number, PlanAssignmentInput[]]>();
    for (const [index, group] of sessions) {
      for (const a of group) sessionOfLink.set(`plan:${a.id}`, [index, group]);
    }
    for (const entry of entries) {
      const match = calendarEntryLinks(entry)
        .map((link) => sessionOfLink.get(link))
        .find((found) => found !== undefined);
      if (!match) continue;
      const slot = planSessionSlot(plan, entry.day, match[0], match[1]);
      slots.set(slot.id, slot);
      if (entry.day === today) loggedToday.add(String(plan.id));
    }
    const nextIds = new Set(
      (nextByPlan.get(String(plan.id)) ?? []).map(String)
    );
    const next = plan.assignments.filter((a) => nextIds.has(String(a.id)));
    const doneToday = loggedToday.has(String(plan.id));
    if (plan.trainingDays && plan.trainingDays.length > 0) {
      const from = doneToday ? addDays(today, 1) : today;
      for (const slot of sequentialPlanSlots(plan, next, from, start, end)) {
        slots.set(slot.id, slot);
      }
      continue;
    }
    if (doneToday || !todayInRange) continue;
    if (next.length > 0) {
      const slot = planSessionSlot(
        plan,
        today,
        next[0]?.sessionIndex ?? null,
        next
      );
      slots.set(slot.id, slot);
    }
  }
  return [...slots.values()];
}

export { getTrainingCalendar };
export default { getTrainingCalendar };
