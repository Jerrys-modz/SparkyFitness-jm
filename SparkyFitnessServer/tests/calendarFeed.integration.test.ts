/**
 * The calendar link against real rows: replacing and removing it, a disabled
 * account, whose row a person can see, and the exercises read for the notes.
 *
 * Skipped unless a test database is reachable.
 */

import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { endPool } from '../db/poolManager.js';
import {
  getAssignmentExercises,
  getFeed,
  updateFeed,
} from '../models/calendarFeedRepository.js';
import {
  changeFeed,
  createFeed,
  getFeedSettings,
  readFeed,
  removeFeed,
} from '../services/calendarFeedService.js';

function ownerClient() {
  return new pg.Client({
    host: process.env.SPARKY_FITNESS_DB_HOST,
    port: Number(process.env.SPARKY_FITNESS_DB_PORT) || 5432,
    database: process.env.SPARKY_FITNESS_DB_NAME,
    user: process.env.SPARKY_FITNESS_DB_USER,
    password: process.env.SPARKY_FITNESS_DB_PASSWORD,
    connectionTimeoutMillis: 2000,
  });
}

async function isDbReachable(): Promise<boolean> {
  if (process.env.SKIP_RLS_MATRIX === '1') return false;
  if (!process.env.SPARKY_FITNESS_DB_HOST) return false;
  if (!/(^|[_-])test([_-]|$)/i.test(process.env.SPARKY_FITNESS_DB_NAME ?? ''))
    return false;
  const probe = ownerClient();
  try {
    await probe.connect();
    return true;
  } catch {
    return false;
  } finally {
    await probe.end().catch(() => {});
  }
}

const RUN = await isDbReachable();
const secretOf = (url: string) =>
  /calendar-feed\/(.+)\.ics$/.exec(url)?.[1] ?? '';

describe.runIf(RUN)('calendar link', () => {
  const db = ownerClient();
  const userId = randomUUID();
  const otherId = randomUUID();
  const one = async (sql: string, values: unknown[]) =>
    (await db.query<{ id: number }>(sql, values)).rows[0]!.id;

  beforeAll(async () => {
    await db.connect();
    for (const id of [userId, otherId]) {
      await db.query(
        'INSERT INTO public."user" (id, email, email_verified) VALUES ($1, $2, true)',
        [id, `calendar-feed-${id}@example.test`]
      );
    }
  });
  afterAll(async () => {
    await db.query('DELETE FROM public."user" WHERE id = ANY($1)', [
      [userId, otherId],
    ]);
    await db.end();
    await endPool();
  });

  it('is off until made, and an old link stops when replaced or removed', async () => {
    expect((await getFeedSettings(userId)).feed).toBeNull();
    expect(await changeFeed(userId, { include: 'runs' })).toBeNull();

    const first = await createFeed(userId, { hide_details: true });
    expect(first.feed).toMatchObject({
      include: 'both',
      hide_details: true,
      last_read_at: null,
    });
    expect(await readFeed(secretOf(first.url), 'iOS/18 dataaccessd')).toContain(
      'BEGIN:VCALENDAR'
    );
    expect((await getFeed(userId))?.last_read_by).toBe('apple');
    expect((await getFeed(userId))?.last_read_at).not.toBeNull();

    const second = await createFeed(userId, {});
    expect(second.feed).toMatchObject({
      hide_details: true,
      last_read_at: null,
    });
    expect(await readFeed(secretOf(first.url), undefined)).toBeNull();
    expect(await readFeed(secretOf(second.url), undefined)).not.toBeNull();

    await removeFeed(userId);
    expect(await readFeed(secretOf(second.url), undefined)).toBeNull();
  });

  it('stops while the account is disabled', async () => {
    const { url } = await createFeed(userId, {});
    await db.query('UPDATE public."user" SET banned = true WHERE id = $1', [
      userId,
    ]);
    expect(await readFeed(secretOf(url), undefined)).toBeNull();
    await db.query('UPDATE public."user" SET banned = false WHERE id = $1', [
      userId,
    ]);
    expect(await readFeed(secretOf(url), undefined)).not.toBeNull();
  });

  it("keeps one person's settings from another", async () => {
    await createFeed(userId, { include: 'runs' });
    expect(await getFeed(otherId)).toBeNull();
    expect(await updateFeed(otherId, { include: 'lifts' })).toBeNull();
    expect((await getFeed(userId))?.include).toBe('runs');
  });

  it('reads the exercises of an item and of a preset, in order', async () => {
    const exercise = (name: string) =>
      one(
        "INSERT INTO exercises (name, category, source, user_id) VALUES ($1, 'Strength', 'manual', $2) RETURNING id",
        [name, userId]
      );
    const squat = await exercise('Squat');
    const plank = await exercise('Plank');
    const preset = await one(
      "INSERT INTO workout_presets (user_id, name) VALUES ($1, 'Legs') RETURNING id",
      [userId]
    );
    for (const [position, id] of [plank, squat].entries()) {
      const item = await one(
        'INSERT INTO workout_preset_exercises (workout_preset_id, exercise_id, sort_order) VALUES ($1, $2, $3) RETURNING id',
        [preset, id, position]
      );
      await db.query(
        'INSERT INTO workout_preset_exercise_sets (workout_preset_exercise_id, set_number, reps) VALUES ($1, 1, $2), ($1, 2, $3)',
        [item, 8, id === squat ? 8 : null]
      );
    }
    const plan = await one(
      "INSERT INTO workout_plan_templates (user_id, plan_name, start_date) VALUES ($1, 'Plan', CURRENT_DATE) RETURNING id",
      [userId]
    );
    const single = await one(
      'INSERT INTO workout_plan_template_assignments (template_id, day_of_week, exercise_id) VALUES ($1, 1, $2) RETURNING id',
      [plan, squat]
    );
    const viaPreset = await one(
      'INSERT INTO workout_plan_template_assignments (template_id, day_of_week, workout_preset_id) VALUES ($1, 2, $2) RETURNING id',
      [plan, preset]
    );
    const rows = await getAssignmentExercises(userId, [single, viaPreset]);
    expect(
      rows.map((r) => [r.assignment_id, r.name, r.set_count, r.reps])
    ).toEqual([
      [single, 'Squat', 0, null],
      [viaPreset, 'Plank', 2, null],
      [viaPreset, 'Squat', 2, 8],
    ]);
    expect(await getAssignmentExercises(otherId, [single, viaPreset])).toEqual(
      []
    );
  });
});
