import {
  RUN_PROGRAM_NAMES,
  STEP_METERS_PER_MILE,
  type IntervalPlan,
  type IntervalStep,
  type ProgramWorkout,
  type RunProgramResponse,
  type ProgramActivity,
} from '@workspace/shared';
import type { AssignmentExercise } from '../models/calendarFeedRepository.js';

/**
 * The words of the calendar feed. They are English for everyone: a calendar
 * service reads the file, so there is no app to translate it.
 */

const MAX_NOTE_LINES = 40;

const EFFORT_NAMES: Record<NonNullable<IntervalStep['effort']>, string> = {
  easy: 'Easy run',
  stride: 'Stride',
  tempo: 'Tempo',
  marathon: 'Marathon pace',
  hill: 'Hill',
  zone2: 'Zone 2',
};

const WORK_NAMES: Record<IntervalPlan['style'], string> = {
  runWalk: 'Run',
  fastEasy: 'Fast',
  briskWalk: 'Brisk walk',
};

function stepName(step: IntervalStep, style: IntervalPlan['style']): string {
  if (step.kind === 'warmup') return 'Warm up';
  if (step.kind === 'cooldown') return 'Cool down';
  if (step.effort) return EFFORT_NAMES[step.effort];
  if (step.kind === 'work') return WORK_NAMES[style];
  return style === 'runWalk' ? 'Walk' : 'Easy';
}

function stepLength(step: IntervalStep): string {
  if (step.meters !== undefined) {
    return step.unit === 'mi'
      ? `${Number((step.meters / STEP_METERS_PER_MILE).toFixed(2))} mi`
      : `${Math.round(step.meters)} m`;
  }
  const minutes = Math.floor(step.seconds / 60);
  const seconds = Math.round(step.seconds % 60);
  return [
    ...(minutes > 0 ? [`${minutes} min`] : []),
    ...(seconds > 0 || minutes === 0 ? [`${seconds} s`] : []),
  ].join(' ');
}

/** The steps of a run, one per line, with repeats folded: "6 x Fast 1 min, Easy 2 min". */
export function stepLines(plan: IntervalPlan): string[] {
  const steps = plan.steps.map(
    (step) => `${stepName(step, plan.style)} ${stepLength(step)}`
  );
  const lines: string[] = [];
  let at = 0;
  while (at < steps.length) {
    let best = { size: 1, times: 1 };
    for (const size of [1, 2, 3]) {
      const block = steps.slice(at, at + size);
      let times = 1;
      while (
        block.length === size &&
        block.every((step, i) => steps[at + times * size + i] === step)
      ) {
        times += 1;
      }
      if (times > 1 && size * times > best.size * best.times) {
        best = { size, times };
      }
    }
    const block = steps.slice(at, at + best.size).join(', ');
    lines.push(best.times > 1 ? `${best.times} x ${block}` : block);
    at += best.size * best.times;
  }
  return lines;
}

const FALLBACK_PROGRAM_NAMES: Record<ProgramActivity, string> = {
  run: 'Run program',
  walk: 'Walking program',
  ride: 'Ride program',
};

/** "Beginner 5K: week 3, run 2", or the person's own names. Never an id. */
export function programWorkoutTitle(
  program: Pick<RunProgramResponse, 'program_id' | 'name' | 'activity'>,
  workout: ProgramWorkout | undefined,
  workoutNumber: number,
  activity: ProgramActivity
): string {
  const builtIn = RUN_PROGRAM_NAMES[program.program_id];
  const name = program.name ?? builtIn ?? FALLBACK_PROGRAM_NAMES[activity];
  if (workout?.title) return `${name}: ${workout.title}`;
  if (!builtIn || !workout) return `${name}: workout ${workoutNumber}`;
  return `${name}: week ${workout.week + 1}, ${activity} ${workout.day + 1}`;
}

/** "Squat, 3 x 5", "Plank, 3 sets" or just the name. */
export function exerciseLine(exercise: AssignmentExercise): string {
  if (exercise.set_count === 0) return exercise.name;
  if (exercise.reps) {
    return `${exercise.name}, ${exercise.set_count} x ${exercise.reps}`;
  }
  return `${exercise.name}, ${exercise.set_count} ${exercise.set_count === 1 ? 'set' : 'sets'}`;
}

/** The title with its length: "Long run, 90 min". */
export function withMinutes(title: string, minutes: number | null): string {
  const whole = Math.round(minutes ?? 0);
  return whole > 0 ? `${title}, ${whole} min` : title;
}

export function noteText(lines: readonly string[], link: string): string {
  const shown = lines.slice(0, MAX_NOTE_LINES);
  const rest = lines.length - shown.length;
  return [
    ...shown,
    ...(rest > 0 ? [`and ${rest} more`] : []),
    ...(lines.length > 0 ? [''] : []),
    `Open in SparkyFitness: ${link}`,
  ].join('\n');
}
