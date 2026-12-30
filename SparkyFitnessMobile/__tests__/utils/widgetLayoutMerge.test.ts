import {
  MAX_WIDGET_LAYOUTS,
  normalizeWidgetLayout,
  type WidgetLayout,
  type WidgetLayoutsResponse,
} from '@workspace/shared';

import {
  mergeServerWidgets,
  widgetChangesToSend,
  type LocalWidgets,
} from '../../src/utils/widgetLayoutMerge';

const widget = (id: string, updatedAt: number, name = id): WidgetLayout =>
  normalizeWidgetLayout({
    id,
    name,
    family: 'small',
    style: 'ring',
    metrics: [{ metric: 'protein' }],
    updatedAt,
  });
const local = (over: Partial<LocalWidgets> = {}): LocalWidgets => ({
  layouts: [],
  owners: {},
  deleted: {},
  ...over,
});
const server = (
  over: Partial<WidgetLayoutsResponse> = {}
): WidgetLayoutsResponse => ({
  accountId: 'me',
  layouts: [],
  deleted: [],
  ...over,
});
const names = (state: LocalWidgets) => state.layouts.map((l) => l.name);

describe('widgetChangesToSend', () => {
  it('sends new and newer widgets, not ones the account already has', () => {
    const state = local({
      layouts: [widget('new', 5), widget('edited', 9), widget('same', 3)],
    });
    const changes = widgetChangesToSend(
      state,
      server({ layouts: [widget('edited', 4), widget('same', 3)] })
    );
    expect(changes.layouts.map((l) => l.id)).toEqual(['new', 'edited']);
  });

  it("never sends another account's widgets or deletions", () => {
    const state = local({
      layouts: [widget('theirs', 5)],
      owners: { theirs: 'them' },
      deleted: { gone: { deletedAt: 9, accountId: 'them' } },
    });
    expect(
      widgetChangesToSend(state, server({ layouts: [widget('gone', 1)] }))
    ).toEqual({ layouts: [], deleted: [] });
  });

  it('sends a deletion only while the account still holds that version', () => {
    const state = local({
      deleted: {
        held: { deletedAt: 9 },
        changedSince: { deletedAt: 9 },
        unknown: { deletedAt: 9 },
      },
    });
    const changes = widgetChangesToSend(
      state,
      server({ layouts: [widget('held', 4), widget('changedSince', 10)] })
    );
    expect(changes.deleted).toEqual([{ id: 'held', deletedAt: 9 }]);
  });
});

describe('mergeServerWidgets', () => {
  it('adds a widget made elsewhere, finished by the app', () => {
    const merged = mergeServerWidgets(
      local(),
      server({ layouts: [widget('ai', 5, 'By Sparky')] }),
      (layout) => ({ ...layout, name: `${layout.name}!` })
    );
    expect(names(merged)).toEqual(['By Sparky!']);
    expect(merged.owners).toEqual({ ai: 'me' });
  });

  it('keeps the newest version of each', () => {
    const merged = mergeServerWidgets(
      local({ layouts: [widget('a', 5, 'mine'), widget('b', 5, 'mine')] }),
      server({ layouts: [widget('a', 6, 'theirs'), widget('b', 4, 'theirs')] })
    );
    expect(names(merged)).toEqual(['theirs', 'mine']);
  });

  it('removes one deleted elsewhere, unless it was edited here since', () => {
    const merged = mergeServerWidgets(
      local({ layouts: [widget('old', 5), widget('edited', 9)] }),
      server({
        deleted: [
          { id: 'old', deletedAt: 7 },
          { id: 'edited', deletedAt: 7 },
        ],
      })
    );
    expect(names(merged)).toEqual(['edited']);
  });

  it('never removes a widget the account does not mention', () => {
    const state = local({
      layouts: [widget('a', 5)],
      owners: { a: 'me' },
    });
    expect(mergeServerWidgets(state, server()).layouts).toBe(state.layouts);
  });

  it('does not bring back a widget deleted here', () => {
    const state = local({ deleted: { a: { deletedAt: 9 } } });
    const held = mergeServerWidgets(
      state,
      server({ layouts: [widget('a', 5)] })
    );
    expect(held.layouts).toEqual([]);
    expect(held.deleted).toEqual(state.deleted);
    // Once the account confirms it, there is nothing left to remember.
    expect(
      mergeServerWidgets(
        state,
        server({ deleted: [{ id: 'a', deletedAt: 9 }] })
      ).deleted
    ).toEqual({});
  });

  it("leaves another account's widgets alone", () => {
    const state = local({
      layouts: [widget('a', 5, 'theirs')],
      owners: { a: 'them' },
      deleted: { b: { deletedAt: 1, accountId: 'them' } },
    });
    const merged = mergeServerWidgets(
      state,
      server({ deleted: [{ id: 'a', deletedAt: 9 }] })
    );
    expect(merged).toEqual(state);
    expect(merged.layouts).toBe(state.layouts);
  });

  it('skips one a newer app wrote and keeps the version here', () => {
    const state = local({ layouts: [widget('a', 5)] });
    const merged = mergeServerWidgets(
      state,
      server({
        layouts: [
          { ...widget('a', 9), style: 'hologram' },
          { id: 'b', style: 'hologram', updatedAt: 9 },
          null,
        ],
      })
    );
    expect(merged.layouts).toBe(state.layouts);
  });

  it('stops at the limit without dropping anything saved here', () => {
    const layouts = Array.from({ length: MAX_WIDGET_LAYOUTS }, (_, i) =>
      widget(`w${i}`, 1)
    );
    const merged = mergeServerWidgets(
      local({ layouts }),
      server({ layouts: [widget('extra', 5)] })
    );
    expect(merged.layouts).toBe(layouts);
  });
});
