import {
  MAX_DELETED_WIDGET_LAYOUTS,
  MAX_WIDGET_LAYOUTS,
  normalizeWidgetLayout,
  widgetLayoutSchema,
  type DeletedWidgetLayout,
  type WidgetLayout,
  type WidgetLayoutsResponse,
} from '@workspace/shared';

/** A widget deleted on this phone that its account may still hold. */
export interface DeletedLocalWidget {
  deletedAt: number;
  /** The account that held it; absent when it was never sent. */
  accountId?: string;
}

/** The widgets on this phone and which account each one is saved on. */
export interface LocalWidgets {
  layouts: WidgetLayout[];
  /** Account id by widget id. A widget that was never sent is not listed. */
  owners: Record<string, string>;
  /** By widget id, until the account no longer holds it. */
  deleted: Record<string, DeletedLocalWidget>;
}

/** When the account last changed each widget, by id. */
function serverTimes(server: WidgetLayoutsResponse) {
  const live = new Map<string, { updatedAt: number; raw: unknown }>();
  for (const raw of server.layouts) {
    if (typeof raw !== 'object' || raw === null) continue;
    const { id, updatedAt } = raw as { id?: unknown; updatedAt?: unknown };
    if (typeof id !== 'string') continue;
    live.set(id, {
      updatedAt: typeof updatedAt === 'number' ? updatedAt : 0,
      raw,
    });
  }
  const deleted = new Map(server.deleted.map((d) => [d.id, d.deletedAt]));
  return { live, deleted };
}

/** A widget of another account stays on this phone and is never sent to this one. */
const belongsTo = (owner: string | undefined, accountId: string): boolean =>
  owner === undefined || owner === accountId;

/** What this phone changed that the account does not have yet. */
export function widgetChangesToSend(
  local: LocalWidgets,
  server: WidgetLayoutsResponse
): { layouts: WidgetLayout[]; deleted: DeletedWidgetLayout[] } {
  const { live, deleted } = serverTimes(server);
  return {
    layouts: local.layouts.filter(({ id, updatedAt }) => {
      if (!belongsTo(local.owners[id], server.accountId)) return false;
      const known = live.get(id)?.updatedAt ?? deleted.get(id);
      return known === undefined || updatedAt > known;
    }),
    deleted: Object.entries(local.deleted)
      .flatMap(([id, { deletedAt, accountId }]) => {
        const held = live.get(id);
        return belongsTo(accountId, server.accountId) &&
          held &&
          held.updatedAt <= deletedAt
          ? [{ id, deletedAt }]
          : [];
      })
      .slice(0, MAX_DELETED_WIDGET_LAYOUTS),
  };
}

/**
 * This phone's widgets with the account's newer changes in: the newest version of
 * each wins. A widget the account does not mention stays, because only a recorded
 * deletion removes one. `layouts` is the same array when nothing in it changed, so
 * the widgets are not rewritten for nothing. `prepare` finishes a widget made
 * elsewhere.
 */
export function mergeServerWidgets(
  local: LocalWidgets,
  server: WidgetLayoutsResponse,
  prepare: (layout: WidgetLayout) => WidgetLayout = (layout) => layout
): LocalWidgets {
  const { live, deleted } = serverTimes(server);
  const { accountId } = server;

  // Null for one a newer app wrote, which this build cannot draw.
  const read = (raw: unknown): WidgetLayout | null => {
    const parsed = widgetLayoutSchema.safeParse(raw);
    return parsed.success ? prepare(normalizeWidgetLayout(parsed.data)) : null;
  };

  let changed = false;
  const layouts: WidgetLayout[] = [];
  for (const layout of local.layouts) {
    const mine = belongsTo(local.owners[layout.id], accountId);
    const deletedAt = deleted.get(layout.id);
    if (mine && deletedAt !== undefined && deletedAt >= layout.updatedAt) {
      changed = true;
      continue;
    }
    const held = mine ? live.get(layout.id) : undefined;
    const newer =
      held && held.updatedAt > layout.updatedAt ? read(held.raw) : null;
    if (newer) changed = true;
    layouts.push(newer ?? layout);
  }

  const here = new Set(local.layouts.map((layout) => layout.id));
  for (const [id, { updatedAt, raw }] of live) {
    if (here.has(id) || layouts.length >= MAX_WIDGET_LAYOUTS) continue;
    const removed = local.deleted[id];
    if (removed && removed.deletedAt >= updatedAt) continue;
    const added = read(raw);
    if (!added) continue;
    changed = true;
    layouts.push(added);
  }

  const owners: Record<string, string> = {};
  for (const { id } of layouts) {
    const owner = local.owners[id];
    if (owner !== undefined) owners[id] = owner;
    else if (live.has(id)) owners[id] = accountId;
  }

  // Done once the account no longer holds the widget. Another account's wait.
  const stillDeleted = Object.fromEntries(
    Object.entries(local.deleted).filter(([id, entry]) => {
      if (!belongsTo(entry.accountId, accountId)) return true;
      const held = live.get(id);
      return held !== undefined && held.updatedAt <= entry.deletedAt;
    })
  );

  return {
    layouts: changed ? layouts : local.layouts,
    owners,
    deleted: stillDeleted,
  };
}
