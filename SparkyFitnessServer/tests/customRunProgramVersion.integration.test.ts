/**
 * A person's own run plan is not overwritten by an edit made from an older
 * copy, even when both saves fall in the same millisecond (#4575).
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createCustomRunProgram,
  CustomRunProgramStaleError,
  listCustomRunPrograms,
  updateCustomRunProgram,
} from '../models/runProgramRepository.js';
import {
  hasTestDatabase,
  useSingleClientPool,
} from './helpers/singleClientPool.js';

const plan = (name: string) => ({
  name,
  activity: 'run' as const,
  workouts: [
    {
      plan: {
        style: 'runWalk' as const,
        steps: [{ kind: 'work' as const, seconds: 600 }],
      },
    },
  ],
});

describe.runIf(hasTestDatabase())('own run plan versions', () => {
  const db = useSingleClientPool();
  const owner = randomUUID();

  beforeAll(async () => {
    await db.query(
      `INSERT INTO "user" (id, name, email, email_verified)
       VALUES ($1, 'Test', $2, true)`,
      [owner, `${owner}@example.com`]
    );
  });
  afterAll(async () => {
    await db.query('DELETE FROM "user" WHERE id = $1', [owner]);
  });

  it('accepts the version last read and refuses one from the same millisecond', async () => {
    const { id } = await createCustomRunProgram(owner, plan('First'));
    const savedAt = (time: string) =>
      db.query('UPDATE custom_run_programs SET updated_at = $2 WHERE id = $1', [
        id,
        time,
      ]);
    await savedAt('2027-01-01T10:00:00.123100Z');
    const [read] = await listCustomRunPrograms(owner);
    await savedAt('2027-01-01T10:00:00.123900Z');

    const update = (version?: string) =>
      updateCustomRunProgram(owner, id, plan('Second'), undefined, version);
    await expect(update(read?.updated_at)).rejects.toBeInstanceOf(
      CustomRunProgramStaleError
    );

    const [latest] = await listCustomRunPrograms(owner);
    const saved = await update(latest?.updated_at);
    expect(saved?.name).toBe('Second');
    expect((await update(saved?.updated_at))?.name).toBe('Second');
  });
});
