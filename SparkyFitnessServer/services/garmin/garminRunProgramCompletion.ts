import {
  addDays,
  todayInZone,
  type RunProgramResponse,
} from '@workspace/shared';
import { log } from '../../config/logging.js';
import {
  completeRunProgramWorkout,
  getRunProgram,
  rateRunProgramWorkout,
} from '../../models/runProgramRepository.js';
import { signedInUserIdOr } from '../../db/poolManager.js';
import {
  addWaitingRuns,
  listWaitingRuns,
  removeWaitingRuns,
  type NewGarminActivity,
} from '../../models/garminWaitingRunRepository.js';
import { loadUserTimezone } from '../../utils/timezoneLoader.js';
import { describeError } from '../../utils/errors.js';
import { garminWorkoutName, isActivityOfWorkout } from './garminWorkoutName.js';

export type { NewGarminActivity };

/** Older runs belong to an earlier go at the program, such as a history import. */
const MAX_AGE_DAYS = 7;

/** A run ends a workout once it covers this share of it before the cool-down. */
const MIN_DONE_SHARE = 0.8;

/** Every sent workout name carries its week and day, so other runs cost no read. */
const PROGRAM_NAME = /W\d+D\d+/;

/** Whether `run` was the program's workout due now, and long enough to be it. */
function finishesDueWorkout(
  program: RunProgramResponse,
  run: NewGarminActivity
): boolean {
  const due = program.workouts[program.next_index];
  if (!program.enabled || !due) return false;
  const name = garminWorkoutName(
    program.name,
    due.week,
    due.day,
    due.title ?? null,
    program.program_id
  );
  if (!isActivityOfWorkout(run.name, name)) return false;
  const neededSeconds = due.plan.steps
    .filter((step) => step.kind !== 'cooldown')
    .reduce((sum, step) => sum + step.seconds, 0);
  return run.minutes * 60 >= neededSeconds * MIN_DONE_SHARE;
}

/**
 * Ticks off the run program's workouts that were run from the watch: a synced
 * activity named after the workout that is due, and long enough to be it.
 * Only activities new to the diary are taken, so a re-sync never completes a
 * week the person went back to repeat. Runs after the sync has committed and
 * never throws: the activity itself is already saved.
 */
export async function completeRunProgramFromGarmin(
  userId: string,
  activities: readonly NewGarminActivity[],
  today: string
): Promise<number> {
  const oldest = addDays(today, -MAX_AGE_DAYS);
  try {
    await addWaitingRuns(
      userId,
      activities.filter(
        (run) => PROGRAM_NAME.test(run.name) && run.day >= oldest
      )
    );
  } catch (error) {
    log(
      'warn',
      `[garminRunProgramCompletion] Could not keep runs for the run program of user ${userId}: ${describeError(error)}`
    );
  }
  return completeWaitingProgramRuns(userId);
}

/**
 * Checks the runs kept by completeRunProgramFromGarmin against the program,
 * each one once. The program is owner-only, so nothing happens while someone
 * else is signed in: their sync leaves the runs for the owner's next sync or
 * look at the program. Runs left by a lock, an error or a change made at the
 * same moment wait for the next time too. Never throws.
 */
export async function completeWaitingProgramRuns(
  userId: string
): Promise<number> {
  if (signedInUserIdOr(userId) !== userId) return 0;
  const checked: string[] = [];
  const rated: RatedGarminActivity[] = [];
  let completed = 0;
  try {
    const runs = await listWaitingRuns(userId);
    if (runs.length === 0) return 0;
    const today = todayInZone(await loadUserTimezone(userId));
    const oldest = addDays(today, -MAX_AGE_DAYS);
    let program = await getRunProgram(userId);
    for (const run of runs) {
      if (program && run.day >= oldest && finishesDueWorkout(program, run)) {
        const { next_index: index, program_id: programId } = program;
        const moved = await completeWhenFree(() =>
          completeRunProgramWorkout(userId, index, undefined, {
            programId,
            day: run.day,
            entryId: run.entryId,
            requireEntry: true,
            stillDue: (current) => finishesDueWorkout(current, run),
          })
        );
        // Changed since it was read: the rest is checked against the program
        // as it is the next time.
        if (!moved) break;
        completed++;
        program = moved;
        if (run.effort)
          rated.push({ entryId: run.entryId, effort: run.effort });
      }
      checked.push(run.entryId);
    }
  } catch (error) {
    log(
      'warn',
      `[garminRunProgramCompletion] Could not complete run program workouts for user ${userId}: ${describeError(error)}`
    );
  }
  try {
    await removeWaitingRuns(userId, checked);
  } catch (error) {
    log(
      'warn',
      `[garminRunProgramCompletion] Could not clear checked runs for user ${userId}: ${describeError(error)}`
    );
  }
  await rateRunProgramFromGarmin(userId, rated);
  return completed;
}

/**
 * The write waits briefly for the training lock (a better week being applied).
 * A lock that timed out (55P03) is tried again a few times before the run is
 * left for the next time.
 */
async function completeWhenFree<T>(write: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await write();
    } catch (error) {
      const code = (error as { code?: string } | null)?.code;
      if (code !== '55P03' || attempt >= 3) throw error;
    }
  }
}

/** A synced activity with a rating, given on the watch or in SparkyFitness. */
export interface RatedGarminActivity {
  entryId: string;
  effort: number;
}

/**
 * Answers "How hard was that?" for program workouts done as one of these
 * activities, so the program can suggest a repeat or a skip without asking.
 * An answer given since the workout was done is kept. Works from the
 * program's own record of which entry finished which workout, so a rating
 * added in Garmin Connect after the first sync counts too. Never throws.
 */
export async function rateRunProgramFromGarmin(
  userId: string,
  activities: readonly RatedGarminActivity[]
): Promise<number> {
  if (activities.length === 0) return 0;
  const efforts = new Map(activities.map((a) => [a.entryId, a.effort]));
  let rated = 0;
  try {
    const program = await getRunProgram(userId);
    if (!program?.enabled) return 0;
    // The newest entry of a workout that was repeated.
    const latest = new Map(program.completion_log.map((c) => [c.index, c]));
    for (const [index, completion] of latest) {
      const effort = efforts.get(completion.entry_id);
      if (effort === undefined || index >= program.next_index) continue;
      const answered = program.effort_log.some(
        (entry) =>
          entry.index === index &&
          Date.parse(entry.at) >= Date.parse(completion.at)
      );
      if (answered) continue;
      const saved = await rateRunProgramWorkout(
        userId,
        index,
        effort,
        undefined,
        program.program_id,
        completion.at
      );
      if (saved) rated++;
    }
  } catch (error) {
    log(
      'warn',
      `[garminRunProgramCompletion] Could not rate run program workouts for user ${userId}: ${describeError(error)}`
    );
  }
  return rated;
}
