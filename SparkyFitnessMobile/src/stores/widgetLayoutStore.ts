import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  MAX_WIDGET_LAYOUTS,
  defaultStyleForFamily,
  normalizeWidgetLayout,
  parseStoredWidgetLayouts,
  type WidgetFamily,
  type WidgetLayoutInput,
} from '@workspace/shared';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { newUuid } from '../utils/ids';
import type { LocalWidgets } from '../utils/widgetLayoutMerge';

interface WidgetLayoutState extends LocalWidgets {
  /** Adds a layout and returns its id, or null when the list is full. */
  addLayout: (input: Omit<WidgetLayoutInput, 'id'>) => string | null;
  /** Replaces a layout, keeping its id. A missing id is ignored. */
  updateLayout: (id: string, input: Omit<WidgetLayoutInput, 'id'>) => void;
  duplicateLayout: (id: string, name: string) => string | null;
  deleteLayout: (id: string) => void;
}

/** What "New widget" starts from: a small ring of calories left. */
export function newWidgetLayoutDraft(
  family: WidgetFamily = 'small'
): Omit<WidgetLayoutInput, 'id'> {
  return {
    name: '',
    family,
    style: defaultStyleForFamily(family),
    metrics: [{ metric: 'calories_remaining' }],
  };
}

/**
 * The custom widgets on this phone, built here or by an AI assistant. They are
 * kept the same as the account's by `services/widgetLayoutAccountSync.ts`, and
 * mirrored to the iOS app group, or drawn for Android, by `useCustomWidgetLayoutSync`, where the one
 * generic custom widget reads them.
 */
export const useWidgetLayoutStore = create<WidgetLayoutState>()(
  persist(
    (set, get) => ({
      layouts: [],
      owners: {},
      deleted: {},
      addLayout: (input) => {
        if (get().layouts.length >= MAX_WIDGET_LAYOUTS) return null;
        const id = newUuid();
        const layout = normalizeWidgetLayout({
          ...input,
          id,
          updatedAt: Date.now(),
        });
        set((state) => ({ layouts: [...state.layouts, layout] }));
        return id;
      },
      updateLayout: (id, input) =>
        set((state) => {
          const current = state.layouts.find((l) => l.id === id);
          if (!current) return state;
          const layout = normalizeWidgetLayout({
            ...input,
            id,
            // Later than the version it replaces, whichever clock wrote that.
            updatedAt: Math.max(Date.now(), current.updatedAt + 1),
          });
          return {
            layouts: state.layouts.map((l) => (l.id === id ? layout : l)),
          };
        }),
      duplicateLayout: (id, name) => {
        const source = get().layouts.find((l) => l.id === id);
        if (!source || get().layouts.length >= MAX_WIDGET_LAYOUTS) return null;
        return get().addLayout({ ...source, name });
      },
      deleteLayout: (id) =>
        set((state) => {
          const layout = state.layouts.find((l) => l.id === id);
          if (!layout) return state;
          const { [id]: accountId, ...owners } = state.owners;
          return {
            layouts: state.layouts.filter((l) => l.id !== id),
            owners,
            // Kept even for one never sent: it may be on its way up right now.
            deleted: {
              ...state.deleted,
              [id]: {
                deletedAt: Math.max(Date.now(), layout.updatedAt),
                ...(accountId === undefined ? {} : { accountId }),
              },
            },
          };
        }),
    }),
    {
      name: '@SparkyFitness/widget-layouts',
      storage: createJSONStorage(() => AsyncStorage),
      version: 1,
      partialize: ({ layouts, owners, deleted }) => ({
        layouts,
        owners,
        deleted,
      }),
      // A layout this build cannot read (written by a newer app) is dropped
      // rather than crashing hydration.
      merge: (persisted, current) => {
        const stored = persisted as Partial<LocalWidgets> | undefined;
        return {
          ...current,
          layouts: parseStoredWidgetLayouts(stored?.layouts),
          owners: stored?.owners ?? {},
          deleted: stored?.deleted ?? {},
        };
      },
    }
  )
);
