import {
  MAX_WIDGET_LAYOUTS,
  normalizeWidgetLayout,
  widgetLayoutSchema,
  type DeletedWidgetLayout,
  type WidgetLayout,
  type WidgetLayoutInput,
} from '@workspace/shared';
import {
  withClient,
  withTransaction,
  type DatabaseClient,
  type TransactionClient,
} from '../db/clientScope.js';

/** The person has as many widgets as are allowed. */
export class WidgetLayoutLimitError extends Error {
  constructor() {
    super(`You can save up to ${MAX_WIDGET_LAYOUTS} widgets`);
  }
}

export interface StoredWidgetLayouts {
  layouts: WidgetLayout[];
  deleted: DeletedWidgetLayout[];
}

interface WidgetRow {
  id: string;
  /** Null once deleted. */
  layout: unknown;
  changedAt: number;
}

async function readRows(
  client: DatabaseClient,
  userId: string
): Promise<WidgetRow[]> {
  const { rows } = await client.query(
    `SELECT id, layout, changed_at FROM widget_layouts
      WHERE user_id = $1 ORDER BY created_at, id`,
    [userId]
  );
  return rows.map((row) => ({
    id: String(row.id),
    layout: row.layout ?? null,
    changedAt: Number(row.changed_at),
  }));
}

function toStored(rows: readonly WidgetRow[]): StoredWidgetLayouts {
  const stored: StoredWidgetLayouts = { layouts: [], deleted: [] };
  for (const row of rows) {
    if (row.layout === null) {
      stored.deleted.push({ id: row.id, deletedAt: row.changedAt });
      continue;
    }
    // The columns decide the id and the time, whatever the document says.
    const parsed = widgetLayoutSchema.safeParse({
      ...(row.layout as object),
      id: row.id,
      updatedAt: row.changedAt,
    });
    if (parsed.success) stored.layouts.push(parsed.data);
  }
  return stored;
}

async function writeRow(
  client: TransactionClient,
  userId: string,
  row: WidgetRow
): Promise<void> {
  await client.query(
    `INSERT INTO widget_layouts (user_id, id, layout, changed_at)
     VALUES ($1, $2, $3::jsonb, $4)
     ON CONFLICT (user_id, id) DO UPDATE
       SET layout = EXCLUDED.layout, changed_at = EXCLUDED.changed_at`,
    [
      userId,
      row.id,
      row.layout === null ? null : JSON.stringify(row.layout),
      row.changedAt,
    ]
  );
}

/**
 * Runs one person's changes one at a time, so two phones (or a phone and an
 * assistant) can neither pass the limit together nor undo each other's newer change.
 */
function changeWidgets<T>(
  userId: string,
  actorUserId: string | undefined,
  work: (client: TransactionClient, rows: WidgetRow[]) => Promise<T>
): Promise<T> {
  return withTransaction(
    { targetUserId: userId, actorUserId },
    async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
        `widget_layouts:${userId}`,
      ]);
      return work(client, await readRows(client, userId));
    }
  );
}

const liveCount = (rows: readonly WidgetRow[]) =>
  rows.filter((row) => row.layout !== null).length;

/** Later than the row's last change, even where a phone's clock runs ahead of ours. */
const nextChange = (row?: WidgetRow) =>
  Math.max(Date.now(), row ? row.changedAt + 1 : 0);

export async function listWidgetLayouts(
  userId: string,
  actorUserId?: string
): Promise<StoredWidgetLayouts> {
  return withClient({ targetUserId: userId, actorUserId }, async (client) =>
    toStored(await readRows(client, userId))
  );
}

export async function getWidgetLayout(
  userId: string,
  id: string
): Promise<WidgetLayout | null> {
  const { layouts } = await listWidgetLayouts(userId);
  return layouts.find((layout) => layout.id === id) ?? null;
}

/**
 * Takes a phone's changes and returns what the account holds after them. A change
 * older than the stored one is ignored; so is a layout this server cannot read or
 * has no room for, which the phone keeps for itself.
 */
export async function syncWidgetLayouts(
  userId: string,
  changes: { layouts: readonly unknown[]; deleted: DeletedWidgetLayout[] },
  actorUserId?: string
): Promise<StoredWidgetLayouts> {
  return changeWidgets(userId, actorUserId, async (client, rows) => {
    const byId = new Map(rows.map((row) => [row.id, row]));
    // Deletions first: they make room.
    for (const { id, deletedAt } of changes.deleted) {
      const row = byId.get(id);
      if (!row || row.layout === null || row.changedAt > deletedAt) continue;
      const next: WidgetRow = { id, layout: null, changedAt: deletedAt };
      await writeRow(client, userId, next);
      byId.set(id, next);
    }
    for (const raw of changes.layouts) {
      const parsed = widgetLayoutSchema.safeParse(raw);
      if (!parsed.success) continue;
      const layout = normalizeWidgetLayout(parsed.data);
      const row = byId.get(layout.id);
      if (row && row.changedAt >= layout.updatedAt) continue;
      const adds = !row || row.layout === null;
      if (adds && liveCount([...byId.values()]) >= MAX_WIDGET_LAYOUTS) continue;
      const next: WidgetRow = {
        id: layout.id,
        layout,
        changedAt: layout.updatedAt,
      };
      await writeRow(client, userId, next);
      byId.set(layout.id, next);
    }
    return toStored([...byId.values()]);
  });
}

/** Saves a new widget. The caller makes the id. */
export async function createWidgetLayout(
  userId: string,
  input: WidgetLayoutInput
): Promise<WidgetLayout> {
  return changeWidgets(userId, undefined, async (client, rows) => {
    if (liveCount(rows) >= MAX_WIDGET_LAYOUTS) {
      throw new WidgetLayoutLimitError();
    }
    const layout = normalizeWidgetLayout({ ...input, updatedAt: nextChange() });
    await writeRow(client, userId, {
      id: layout.id,
      layout,
      changedAt: layout.updatedAt,
    });
    return layout;
  });
}

/** Saves what `change` makes of the stored widget; null when there is no such widget. */
export async function updateWidgetLayout(
  userId: string,
  id: string,
  change: (current: WidgetLayout) => WidgetLayoutInput
): Promise<WidgetLayout | null> {
  return changeWidgets(userId, undefined, async (client, rows) => {
    const current = toStored(rows).layouts.find((layout) => layout.id === id);
    if (!current) return null;
    const layout = normalizeWidgetLayout({
      ...change(current),
      id,
      updatedAt: nextChange(rows.find((row) => row.id === id)),
    });
    await writeRow(client, userId, {
      id,
      layout,
      changedAt: layout.updatedAt,
    });
    return layout;
  });
}

/** Deletes a widget and returns its name; null when there is no such widget. */
export async function deleteWidgetLayout(
  userId: string,
  id: string
): Promise<string | null> {
  return changeWidgets(userId, undefined, async (client, rows) => {
    const row = rows.find((r) => r.id === id && r.layout !== null);
    if (!row) return null;
    await writeRow(client, userId, {
      id,
      layout: null,
      changedAt: nextChange(row),
    });
    const { name } = row.layout as { name?: unknown };
    return typeof name === 'string' ? name : 'Widget';
  });
}
