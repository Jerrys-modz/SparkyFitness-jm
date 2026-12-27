import type { PoolClient } from 'pg';
import type { CalendarFeed, CalendarReader } from '@workspace/shared';
import { withClient } from '../db/clientScope.js';
import { getSystemClient } from '../db/poolManager.js';

/** The secret's hash stays in the database: no query here returns it. */
const COLUMNS = 'include, hide_details, created_at, last_read_at, last_read_by';

interface FeedRow extends Omit<CalendarFeed, 'created_at' | 'last_read_at'> {
  created_at: Date;
  last_read_at: Date | null;
}

const toFeed = (row: FeedRow): CalendarFeed => ({
  include: row.include,
  hide_details: row.hide_details,
  created_at: row.created_at.toISOString(),
  last_read_at: row.last_read_at?.toISOString() ?? null,
  last_read_by: row.last_read_by,
});

type FeedChoices = Partial<Pick<CalendarFeed, 'include' | 'hide_details'>>;

export async function getFeed(userId: string): Promise<CalendarFeed | null> {
  return withClient({ targetUserId: userId }, async (client) => {
    const { rows } = await client.query<FeedRow>(
      `SELECT ${COLUMNS} FROM calendar_feeds WHERE user_id = $1`,
      [userId]
    );
    return rows[0] ? toFeed(rows[0]) : null;
  });
}

/** Makes the link or replaces its secret, keeping the choices not given. */
export async function saveFeedSecret(
  userId: string,
  secretHash: string,
  choices: FeedChoices
): Promise<CalendarFeed> {
  return withClient({ targetUserId: userId }, async (client) => {
    const { rows } = await client.query<FeedRow>(
      `INSERT INTO calendar_feeds AS f (user_id, secret_hash, include, hide_details)
       VALUES ($1, $2, COALESCE($3, 'both'), COALESCE($4, FALSE))
       ON CONFLICT (user_id) DO UPDATE SET
         secret_hash = EXCLUDED.secret_hash,
         include = COALESCE($3, f.include),
         hide_details = COALESCE($4, f.hide_details),
         created_at = NOW(),
         updated_at = NOW(),
         last_read_at = NULL,
         last_read_by = NULL
       RETURNING ${COLUMNS}`,
      [
        userId,
        secretHash,
        choices.include ?? null,
        choices.hide_details ?? null,
      ]
    );
    return toFeed(rows[0]!);
  });
}

export async function updateFeed(
  userId: string,
  choices: FeedChoices
): Promise<CalendarFeed | null> {
  return withClient({ targetUserId: userId }, async (client) => {
    const { rows } = await client.query<FeedRow>(
      `UPDATE calendar_feeds
          SET include = COALESCE($2, include),
              hide_details = COALESCE($3, hide_details),
              updated_at = NOW()
        WHERE user_id = $1
        RETURNING ${COLUMNS}`,
      [userId, choices.include ?? null, choices.hide_details ?? null]
    );
    return rows[0] ? toFeed(rows[0]) : null;
  });
}

export async function deleteFeed(userId: string): Promise<void> {
  await withClient({ targetUserId: userId }, async (client) => {
    await client.query('DELETE FROM calendar_feeds WHERE user_id = $1', [
      userId,
    ]);
  });
}

export interface FeedOwner extends Pick<
  CalendarFeed,
  'include' | 'hide_details'
> {
  user_id: string;
  banned: boolean | null;
  ban_expires: Date | null;
}

/**
 * Whose link this is. Nobody is signed in when a calendar reads the feed, so
 * this and `markFeedRead` are the only queries that skip row security.
 */
export async function findFeedOwner(
  secretHash: string
): Promise<FeedOwner | null> {
  const client: PoolClient = await getSystemClient();
  try {
    const { rows } = await client.query<FeedOwner>(
      `SELECT f.user_id, f.include, f.hide_details, u.banned, u.ban_expires
         FROM calendar_feeds f
         JOIN "user" u ON u.id = f.user_id
        WHERE f.secret_hash = $1`,
      [secretHash]
    );
    return rows[0] ?? null;
  } finally {
    client.release();
  }
}

export async function markFeedRead(
  secretHash: string,
  reader: CalendarReader
): Promise<void> {
  const client: PoolClient = await getSystemClient();
  try {
    await client.query(
      `UPDATE calendar_feeds SET last_read_at = NOW(), last_read_by = $2
        WHERE secret_hash = $1`,
      [secretHash, reader]
    );
  } finally {
    client.release();
  }
}

export interface AssignmentExercise {
  assignment_id: number;
  name: string;
  set_count: number;
  /** The reps of every set when they are all the same, else null. */
  reps: number | null;
}

/** Most exercises read for one feed. */
const MAX_FEED_EXERCISES = 5000;

/**
 * The exercises behind plan items: the exercise itself, or each one of the
 * preset it names, in the order they are done.
 */
export async function getAssignmentExercises(
  userId: string,
  assignmentIds: readonly number[]
): Promise<AssignmentExercise[]> {
  if (assignmentIds.length === 0) return [];
  return withClient({ targetUserId: userId }, async (client) => {
    const { rows } = await client.query<AssignmentExercise>(
      `SELECT * FROM (
         SELECT a.id AS assignment_id, e.name, 0 AS position, 0 AS item_id,
                s.set_count, s.reps
           FROM workout_plan_template_assignments a
           JOIN workout_plan_templates t ON t.id = a.template_id
           JOIN exercises e ON e.id = a.exercise_id
           CROSS JOIN LATERAL (
             SELECT COUNT(*)::int AS set_count,
                    CASE WHEN COUNT(reps) = COUNT(*) AND MIN(reps) = MAX(reps)
                         THEN MIN(reps) END AS reps
               FROM workout_plan_assignment_sets WHERE assignment_id = a.id
           ) s
          WHERE a.id = ANY($2::int[]) AND t.user_id = $1
         UNION ALL
         SELECT a.id, e.name, COALESCE(pe.sort_order, 0), pe.id,
                s.set_count, s.reps
           FROM workout_plan_template_assignments a
           JOIN workout_plan_templates t ON t.id = a.template_id
           JOIN workout_preset_exercises pe
             ON pe.workout_preset_id = a.workout_preset_id
           JOIN exercises e ON e.id = pe.exercise_id
           CROSS JOIN LATERAL (
             SELECT COUNT(*)::int AS set_count,
                    CASE WHEN COUNT(reps) = COUNT(*) AND MIN(reps) = MAX(reps)
                         THEN MIN(reps) END AS reps
               FROM workout_preset_exercise_sets
              WHERE workout_preset_exercise_id = pe.id
           ) s
          WHERE a.id = ANY($2::int[]) AND t.user_id = $1
       ) x
       ORDER BY assignment_id, position, item_id
       LIMIT $3`,
      [userId, assignmentIds, MAX_FEED_EXERCISES]
    );
    return rows;
  });
}
