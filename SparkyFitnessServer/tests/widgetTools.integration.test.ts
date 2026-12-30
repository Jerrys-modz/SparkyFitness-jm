/**
 * The widget tool and a phone's sync working on the same saved widgets, against a
 * migrated PostgreSQL. Skipped when no database is reachable.
 */
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import {
  MAX_WIDGET_LAYOUTS,
  normalizeWidgetLayout,
  type WidgetLayout,
} from '@workspace/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildWidgetTools } from '../ai/tools/widgetTools.js';
import { endPool } from '../db/poolManager.js';
import {
  listWidgetLayouts,
  syncWidgetLayouts,
} from '../models/widgetLayoutRepository.js';
import { toolOpts } from './helpers/toolExecutionOptions.js';

const userId = randomUUID();
const otherId = randomUUID();

function client() {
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
  const required = process.env.REQUIRE_TEST_DB === '1';
  if (!process.env.SPARKY_FITNESS_DB_HOST) {
    if (required) {
      throw new Error('REQUIRE_TEST_DB=1 needs SPARKY_FITNESS_DB_HOST.');
    }
    return false;
  }
  const probe = client();
  try {
    await probe.connect();
    await probe.query('SELECT 1 FROM public.widget_layouts LIMIT 0');
    return true;
  } catch (error) {
    if (required) throw error;
    return false;
  } finally {
    await probe.end().catch(() => {});
  }
}

const reachable = await isDbReachable();

const run = async (args: unknown, user = userId): Promise<string> => {
  const { execute } = buildWidgetTools(user, 'UTC').sparky_manage_widgets;
  return (await execute!(args as never, toolOpts)) as string;
};
const stored = async (user = userId) => (await listWidgetLayouts(user)).layouts;
const phoneWidget = (
  over: Partial<WidgetLayout> & { id: string; updatedAt: number }
) =>
  normalizeWidgetLayout({
    name: 'From phone',
    family: 'small',
    style: 'ring',
    metrics: [{ metric: 'protein' }],
    ...over,
  });

describe.skipIf(!reachable)(
  'custom widgets on the account (PostgreSQL)',
  () => {
    let db: pg.Client;
    const categoryId = randomUUID();
    const otherCategoryId = randomUUID();

    beforeAll(async () => {
      db = client();
      await db.connect();
      for (const id of [userId, otherId]) {
        await db.query(
          `INSERT INTO "user" (id, name, email, email_verified, created_at, updated_at)
         VALUES ($1, 'Widget test', $2, true, now(), now())`,
          [id, `widget-${id}@example.test`]
        );
      }
      for (const [id, owner] of [
        [categoryId, userId],
        [otherCategoryId, otherId],
      ]) {
        await db.query(
          `INSERT INTO custom_categories (id, user_id, name, measurement_type, frequency, data_type)
         VALUES ($1, $2, 'Grip strength', 'kg', 'All', 'numeric')`,
          [id, owner]
        );
      }
    });
    beforeEach(() =>
      db.query('DELETE FROM widget_layouts WHERE user_id = ANY($1::uuid[])', [
        [userId, otherId],
      ])
    );
    afterAll(async () => {
      await db.query('DELETE FROM "user" WHERE id = ANY($1::uuid[])', [
        [userId, otherId],
      ]);
      await db.end();
      await endPool();
    });

    it('creates, reads, changes and deletes a widget', async () => {
      const created = await run({
        action: 'create_widget',
        name: 'My day',
        family: 'medium',
        style: 'bars',
        metrics: [
          { metric: 'protein' },
          { metric: `report:category:${categoryId}`, accent: '#ff8800' },
        ],
        buttons: ['add_water'],
        change: 'week',
        background: { kind: 'gradient', color: '#102030', color2: '#405060' },
      });
      expect(created).toContain('Widget **My day** created');
      expect(created).toContain('Edit Widget');

      const [layout] = await stored();
      expect(layout).toMatchObject({
        name: 'My day',
        family: 'medium',
        style: 'bars',
        actions: ['add_water'],
        change: 'week',
        background: { kind: 'gradient', color: '#102030', color2: '#405060' },
        metrics: [
          { metric: 'protein' },
          {
            metric: `report:category:${categoryId}`,
            name: 'Grip strength',
            accent: '#ff8800',
          },
        ],
      });

      const id = layout!.id;
      expect(await run({ action: 'list_widgets' })).toContain(id);
      const changed = await run({
        action: 'update_widget',
        id,
        accent: 'teal',
        buttons: [],
        change: 'none',
        background: { kind: 'none' },
      });
      expect(changed).toContain('updated');
      const [after] = await stored();
      expect(after).toMatchObject({ accent: 'teal', name: 'My day' });
      expect(after!.metrics).toHaveLength(2);
      expect(after).not.toHaveProperty('actions');
      expect(after).not.toHaveProperty('change');
      expect(after).not.toHaveProperty('background');
      expect(after!.updatedAt).toBeGreaterThan(layout!.updatedAt);

      expect(await run({ action: 'delete_widget', id })).toContain('deleted');
      expect(await listWidgetLayouts(userId)).toMatchObject({
        layouts: [],
        deleted: [{ id }],
      });
      expect(await run({ action: 'get_widget', id })).toContain('NOT_FOUND');
    });

    it('makes a mixed widget with a chart, and says what did not fit', async () => {
      const text = await run({
        action: 'create_widget',
        name: 'Mixed',
        family: 'large',
        sections: [
          { style: 'ring', metrics: [{ metric: 'calories_remaining' }] },
          {
            style: 'chart',
            metrics: [{ metric: 'report:fiber' }, { metric: 'logging_streak' }],
            chart: { days: 14, goal: true },
          },
        ],
      });
      expect(text).toContain('Left out of section 2: logging_streak');
      const [layout] = await stored();
      expect(layout).toMatchObject({
        style: 'mixed',
        sections: [
          { style: 'ring' },
          {
            style: 'chart',
            chart: { days: 14, goal: true, type: 'line' },
            metrics: [{ metric: 'report:fiber' }],
          },
        ],
      });
    });

    it.each([
      ['an unknown number', { metrics: [{ metric: 'nope' }] }, 'nope'],
      [
        "someone else's measurement",
        { metrics: [{ metric: `report:category:${otherCategoryId}` }] },
        otherCategoryId,
      ],
      [
        'an unknown report',
        { style: 'chart', chart: { reportId: randomUUID() } },
        'No saved custom report',
      ],
      [
        'a color that is not one',
        { metrics: [{ metric: 'protein' }], accent: 'sparkly' },
        'Unknown color',
      ],
      ['no numbers', {}, 'metrics'],
    ])('refuses %s', async (_what, fields, message) => {
      const text = await run({ action: 'create_widget', name: 'X', ...fields });
      expect(text).toMatch(/^Error \[VALIDATION\]/);
      expect(text).toContain(message);
      expect(await stored()).toEqual([]);
    });

    it('lists the options with only the own measurements', async () => {
      const text = await run({ action: 'get_widget_options' });
      expect(text).toContain(`Grip strength: report:category:${categoryId}`);
      expect(text).not.toContain(otherCategoryId);
      expect(text).toContain('small: ring (2)');
    });

    it("never reaches another person's widgets", async () => {
      await run({
        action: 'create_widget',
        name: 'Private',
        metrics: [{ metric: 'weight' }],
      });
      const [{ id }] = (await stored()) as [WidgetLayout];
      expect(await run({ action: 'list_widgets' }, otherId)).not.toContain(id);
      for (const args of [
        { action: 'update_widget', id, name: 'Mine now' },
        { action: 'delete_widget', id },
      ]) {
        expect(await run(args, otherId)).toContain('NOT_FOUND');
      }
      expect((await stored())[0]!.name).toBe('Private');
    });

    it('lets the newest change win, whichever side made it', async () => {
      const ahead = Date.now() + 60_000;
      const a = phoneWidget({ id: 'a', updatedAt: ahead });
      await syncWidgetLayouts(userId, { layouts: [a], deleted: [] });

      // The assistant's edit counts as newer though the phone's clock runs ahead.
      await run({ action: 'update_widget', id: 'a', name: 'By Sparky' });
      const stale = await syncWidgetLayouts(userId, {
        layouts: [a],
        deleted: [],
      });
      expect(stale.layouts[0]!.name).toBe('By Sparky');

      const edited = phoneWidget({
        id: 'a',
        name: 'By me',
        updatedAt: stale.layouts[0]!.updatedAt + 1,
      });
      const after = await syncWidgetLayouts(userId, {
        layouts: [edited, { id: 'broken' }],
        deleted: [],
      });
      expect(after.layouts.map((l) => l.name)).toEqual(['By me']);

      // A deletion older than the edit is ignored; a newer one stays deleted.
      const older = await syncWidgetLayouts(userId, {
        layouts: [],
        deleted: [{ id: 'a', deletedAt: edited.updatedAt - 1 }],
      });
      expect(older.layouts).toHaveLength(1);
      const gone = await syncWidgetLayouts(userId, {
        layouts: [],
        deleted: [{ id: 'a', deletedAt: edited.updatedAt }],
      });
      expect(gone.layouts).toEqual([]);
      const back = await syncWidgetLayouts(userId, {
        layouts: [edited],
        deleted: [],
      });
      expect(back.layouts).toEqual([]);
    });

    it('holds the limit when two changes race', async () => {
      const full = Array.from({ length: MAX_WIDGET_LAYOUTS - 1 }, (_, i) =>
        phoneWidget({ id: `w${i}`, updatedAt: 1000 + i })
      );
      await syncWidgetLayouts(userId, { layouts: full, deleted: [] });
      const make = (name: string) =>
        run({ action: 'create_widget', name, metrics: [{ metric: 'steps' }] });
      const answers = await Promise.all([make('One'), make('Two')]);
      expect(answers.filter((text) => text.includes('created'))).toHaveLength(
        1
      );
      expect(answers.filter((text) => text.includes('up to 20'))).toHaveLength(
        1
      );
      expect(await stored()).toHaveLength(MAX_WIDGET_LAYOUTS);
    });
  }
);
