/**
 * Mood check-ins and medication doses logged on a phone without a connection
 * carry an id the phone made. The upload can reach the server while its answer
 * is lost, so the same request arrives again: it must find the stored row and
 * never add a second one, also when two copies arrive at once and when the dose
 * was merged into an imported one.
 */

import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SYNCED_MEDICATION_SOURCE } from '@workspace/shared';
import { endPool } from '../db/poolManager.js';
import medicationEntryRepository from '../models/medicationEntryRepository.js';
import moodRepository from '../models/moodRepository.js';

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
  const probe = ownerClient();
  try {
    await probe.connect();
    await probe.query('SELECT 1');
    return true;
  } catch {
    return false;
  } finally {
    await probe.end().catch(() => {});
  }
}

const RUN = await isDbReachable();

describe.runIf(RUN)('writes that carry an id the phone made', () => {
  let db: pg.Client;
  const userId = randomUUID();
  const otherId = randomUUID();
  const medicationId = randomUUID();

  beforeAll(async () => {
    db = ownerClient();
    await db.connect();
    for (const id of [userId, otherId]) {
      await db.query(
        'INSERT INTO public."user" (id, email, email_verified) VALUES ($1, $2, true)',
        [id, `client-id-${id}@example.test`]
      );
    }
    await db.query(
      "INSERT INTO medications (id, user_id, name) VALUES ($1, $2, 'Vitamin D')",
      [medicationId, userId]
    );
  });

  afterAll(async () => {
    await db.query('DELETE FROM public."user" WHERE id = ANY($1::uuid[])', [
      [userId, otherId],
    ]);
    await db.end();
    await endPool();
  });

  const count = async (table: 'mood_entries' | 'medication_entries') =>
    Number(
      (
        await db.query(
          `SELECT count(*) AS n FROM ${table} WHERE user_id = $1`,
          [userId]
        )
      ).rows[0].n
    );

  it('stores a mood check-in once', async () => {
    const id = randomUUID();
    const input = { moodValue: 60, entryDate: '2026-12-20' };

    const results = await Promise.all([
      moodRepository.createOrReplayCheckin(userId, id, input),
      moodRepository.createOrReplayCheckin(userId, id, input),
    ]);

    expect(results.map((result) => result?.checkin.id)).toEqual([id, id]);
    expect(results.filter((result) => result?.created)).toHaveLength(1);
    expect(await count('mood_entries')).toBe(1);
  });

  it('does not hand out a check-in of another person', async () => {
    const id = randomUUID();
    const input = { moodValue: 60, entryDate: '2026-12-20' };
    await moodRepository.createOrReplayCheckin(otherId, id, input);

    expect(
      await moodRepository.createOrReplayCheckin(userId, id, input)
    ).toBeNull();
  });

  it('stores a dose once', async () => {
    const id = randomUUID();
    const dose = {
      id,
      medication_id: medicationId,
      status: 'taken' as const,
      taken_at: '2026-12-20T08:00:00.000Z',
      entry_date: '2026-12-20',
    };
    const before = await count('medication_entries');

    const results = await Promise.all([
      medicationEntryRepository.createOrReplayEntry(userId, dose),
      medicationEntryRepository.createOrReplayEntry(userId, dose),
    ]);

    expect(results.map((result) => result.entry.id)).toEqual([id, id]);
    expect(results.filter((result) => result.created)).toHaveLength(1);
    expect(await count('medication_entries')).toBe(before + 1);
  });

  it('finds a dose again that was merged into an imported one', async () => {
    const importedId = randomUUID();
    await db.query(
      `INSERT INTO medication_entries
         (id, user_id, medication_id, status, taken_at, entry_date, source, source_id)
       VALUES ($1, $2, $3, 'taken', '2026-12-19T08:00:00Z', '2026-12-19', $4, 'sample-1')`,
      [importedId, userId, medicationId, SYNCED_MEDICATION_SOURCE]
    );
    const dose = {
      id: randomUUID(),
      medication_id: medicationId,
      status: 'taken' as const,
      taken_at: '2026-12-19T08:02:00.000Z',
      entry_date: '2026-12-19',
    };
    const before = await count('medication_entries');

    const first = await medicationEntryRepository.createOrReplayEntry(
      userId,
      dose
    );
    const repeat = await medicationEntryRepository.createOrReplayEntry(
      userId,
      dose
    );

    expect(first.entry.id).toBe(importedId);
    expect(repeat).toMatchObject({ created: false, entry: { id: importedId } });
    expect(await count('medication_entries')).toBe(before);
  });

  it('refuses a dose id that belongs to another person', async () => {
    const id = randomUUID();
    await db.query(
      "INSERT INTO medication_entries (id, user_id, status) VALUES ($1, $2, 'taken')",
      [id, otherId]
    );

    await expect(
      medicationEntryRepository.createOrReplayEntry(userId, {
        id,
        medication_id: medicationId,
        status: 'taken',
      })
    ).rejects.toMatchObject({ name: 'MedicationEntryIdTakenError' });
  });

  it('still logs a dose without an id', async () => {
    const before = await count('medication_entries');
    const entry = await medicationEntryRepository.createEntry(userId, {
      medication_id: medicationId,
      status: 'taken',
      taken_at: '2026-12-18T08:00:00.000Z',
    });
    expect(entry.id).toEqual(expect.any(String));
    expect(await count('medication_entries')).toBe(before + 1);
  });
});
