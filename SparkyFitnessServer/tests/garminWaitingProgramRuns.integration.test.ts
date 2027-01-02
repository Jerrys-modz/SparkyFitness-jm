/**
 * Synced Garmin runs that finish a run program workout, against a real
 * database under row-level security: a helper's sync keeps the run, and the
 * owner's next look at the program ticks the workout off (#4575).
 */
import { randomUUID } from 'node:crypto';
import { todayInZone } from '@workspace/shared';
import { beforeAll, afterAll, beforeEach, describe, expect, it } from 'vitest';
import { dbContextStorage } from '../db/poolManager.js';
import {
  completeRunProgramWorkout,
  getRunProgram,
  upsertRunProgram,
} from '../models/runProgramRepository.js';
import { completeRunProgramFromGarmin } from '../services/garmin/garminRunProgramCompletion.js';
import { garminWorkoutName } from '../services/garmin/garminWorkoutName.js';
import { getRunProgramWithTimeOff } from '../services/trainingBreakService.js';
import {
  hasTestDatabase,
  useSingleClientPool,
} from './helpers/singleClientPool.js';

describe.runIf(hasTestDatabase())('Garmin runs waiting for the program', () => {
  const db = useSingleClientPool();
  const owner = randomUUID();
  const helper = randomUUID();
  const stranger = randomUUID();
  const today = todayInZone('UTC');

  beforeAll(async () => {
    for (const id of [owner, helper, stranger]) {
      await db.query(
        `INSERT INTO "user" (id, name, email, email_verified)
         VALUES ($1, 'Test', $2, true)`,
        [id, `${id}@example.com`]
      );
    }
    await db.query(
      `INSERT INTO user_preferences (user_id, timezone) VALUES ($1, 'UTC')
       ON CONFLICT (user_id) DO UPDATE SET timezone = 'UTC'`,
      [owner]
    );
    await db.query(
      `INSERT INTO family_access (owner_user_id, family_user_id, family_email, access_permissions, is_active, status)
       VALUES ($1, $2, $3, '{"can_manage_diary": true}', true, 'active')`,
      [owner, helper, `${helper}@example.com`]
    );
  });
  afterAll(async () => {
    await db.query('DELETE FROM "user" WHERE id = ANY($1)', [
      [owner, helper, stranger],
    ]);
  });
  beforeEach(async () => {
    await db.query('DELETE FROM exercise_entries WHERE user_id = $1', [owner]);
    await db.query('DELETE FROM run_programs WHERE user_id = $1', [owner]);
    await upsertRunProgram(owner, { program_id: 'beginner5k', enabled: true });
  });

  /** A diary entry recorded from the program's first workout. */
  const addRun = async () => {
    const program = (await getRunProgram(owner))!;
    const due = program.workouts[0]!;
    const name = garminWorkoutName(
      program.name,
      due.week,
      due.day,
      due.title ?? null,
      program.program_id
    );
    const { rows } = await db.query(
      `INSERT INTO exercise_entries
         (user_id, exercise_name, entry_date, duration_minutes, calories_burned, source, workout_effort)
       VALUES ($1, $2, $3, 90, 0, 'garmin', 6) RETURNING id::text`,
      [owner, name, today]
    );
    const entryId = rows[0].id as string;
    const run = {
      entryId,
      name,
      day: today,
      startedAt: `${today} 07:00:00`,
      minutes: 90,
    };
    return { entryId, run };
  };
  const syncAs = (
    actor: string,
    run: Awaited<ReturnType<typeof addRun>>['run']
  ) =>
    dbContextStorage.run({ authenticatedUserId: actor }, () =>
      completeRunProgramFromGarmin(owner, [run], today)
    );
  const waiting = async () =>
    (
      await db.query(
        'SELECT 1 FROM garmin_waiting_program_runs WHERE user_id = $1',
        [owner]
      )
    ).rows.length;

  it("completes and rates the workout at the owner's sync", async () => {
    const { entryId, run } = await addRun();
    expect(await syncAs(owner, run)).toBe(1);
    expect(await waiting()).toBe(0);
    expect(await getRunProgram(owner)).toMatchObject({
      next_index: 1,
      last_done_date: today,
      completion_log: [{ index: 0, entry_id: entryId }],
      effort_log: [{ index: 0, rating: 6 }],
    });
  });

  it("keeps a helper's run until the owner opens the program", async () => {
    const { entryId, run } = await addRun();
    expect(await syncAs(helper, run)).toBe(0);
    expect(await waiting()).toBe(1);
    expect((await getRunProgram(owner))!.next_index).toBe(0);

    expect(await getRunProgramWithTimeOff(owner, owner)).toMatchObject({
      next_index: 1,
      completion_log: [{ index: 0, entry_id: entryId }],
      effort_log: [{ index: 0, rating: 6 }],
    });
    expect(await waiting()).toBe(0);
  });

  it('lets no one without diary access leave a run', async () => {
    const { run } = await addRun();
    expect(await syncAs(stranger, run)).toBe(0);
    expect(await waiting()).toBe(0);
  });

  it('goes with the diary entry', async () => {
    const { entryId, run } = await addRun();
    await syncAs(helper, run);
    await db.query('DELETE FROM exercise_entries WHERE id = $1', [entryId]);
    expect(await waiting()).toBe(0);
    expect((await getRunProgramWithTimeOff(owner))!.next_index).toBe(0);
  });

  it('sees a change made in the same millisecond it was read', async () => {
    await db.query(
      "UPDATE run_programs SET updated_at = '2027-01-01T10:00:00.123100Z' WHERE user_id = $1",
      [owner]
    );
    const read = (await getRunProgram(owner))!;
    await db.query(
      `UPDATE run_programs SET enabled = false,
         updated_at = '2027-01-01T10:00:00.123900Z' WHERE user_id = $1`,
      [owner]
    );
    expect((await getRunProgram(owner))!.updated_at).toBe(read.updated_at);
    const moved = await completeRunProgramWorkout(owner, 0, undefined, {
      programId: read.program_id,
      stillDue: (program) => program.enabled,
    });
    expect(moved).toBeNull();
    expect((await getRunProgram(owner))!.next_index).toBe(0);
  });
});
